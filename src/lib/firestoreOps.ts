import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ActivityLog,
  Approval,
  AppUser,
  CreditNote,
  Customer,
  CustomerType,
  DEFAULT_APPROVAL_THRESHOLD,
  Order,
  OrderLine,
  PaymentStatus,
  PaymentTerms,
  PRIMARY_ADMIN_EMAIL,
  Product,
  ProductCategory,
  ShopSettings,
  StockMovement,
  UserRole,
  UserStatus,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { computeDueDateISO, computeGstBreakdown, makeId, sanitizeImageUrl } from './format';

export async function logActivity(
  who: string,
  whoUid: string | undefined,
  action: string,
  details: string
): Promise<void> {
  const id = makeId('LOG');
  const entry: ActivityLog = {
    id,
    who: (who || 'system').slice(0, 160),
    whoUid: (whoUid || '').slice(0, 128),
    action: action.slice(0, 80),
    details: details.slice(0, 600),
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'ActivityLog', id), entry);
  } catch (err) {
    console.warn('ActivityLog write warning:', err);
  }
}

export async function placeOrderTransaction(input: {
  cartLines: { productId: string; qty: number }[];
  customerType: CustomerType;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  businessName: string;
  gstin: string;
  address: string;
  paymentTerms: PaymentTerms | string;
  paymentStatus: PaymentStatus;
  actor: AppUser;
  settings: ShopSettings;
}): Promise<{ order: Order; needsApproval: boolean }> {
  const cleanLines = input.cartLines.filter((l) => l.qty > 0);
  if (cleanLines.length === 0) {
    throw new Error('Your cart is empty.');
  }

  const orderId = makeId('ORD');
  const invoiceNo = `INV-${new Date().getFullYear()}-${orderId.slice(-5)}`;
  const nowIso = new Date().toISOString();
  const threshold = input.settings.approvalThreshold ?? DEFAULT_APPROVAL_THRESHOLD;
  const gstRate = input.settings.gstRate ?? 18;
  const customerId = makeId(input.customerType === 'business' ? 'BIZ' : 'RET');

  try {
    return await runTransaction(db, async (tx) => {
      const productDocs = new Map<string, Product>();
      for (const item of cleanLines) {
        const ref = doc(db, 'Products', item.productId);
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new Error(`Product ${item.productId} no longer exists.`);
        }
        const prod = snap.data() as Product;
        if (prod.status !== 'active') {
          throw new Error(`${prod.name} is archived and cannot be ordered.`);
        }
        productDocs.set(item.productId, prod);
      }

      const orderLines: OrderLine[] = [];
      let total = 0;

      for (const item of cleanLines) {
        const prod = productDocs.get(item.productId)!;
        const unitPrice = Number(prod.price) || 0;
        const unitCost = Number(prod.cost) || 0;
        const qty = Math.floor(item.qty);
        total += unitPrice * qty;
        orderLines.push({
          productId: prod.id,
          name: prod.name,
          qty,
          unitPrice,
          unitCost,
        });
      }

      // Only admin can directly deduct stock per firestore.rules; non-admin orders route to approval
      const autoApprove = input.actor.role === 'admin' && total <= threshold;
      const gst = computeGstBreakdown(total, gstRate);

      if (autoApprove) {
        for (const line of orderLines) {
          const prod = productDocs.get(line.productId)!;
          if (prod.stock < line.qty) {
            throw new Error(
              `Insufficient stock for ${prod.name}. Available: ${prod.stock}, requested: ${line.qty}.`
            );
          }
          tx.update(doc(db, 'Products', line.productId), {
            stock: prod.stock - line.qty,
          });
          const movId = makeId('MOV');
          const movement: StockMovement = {
            id: movId,
            productId: line.productId,
            productName: prod.name,
            change: -line.qty,
            reason: `Order ${invoiceNo}`,
            requestedBy: input.actor.email,
            requestedByName: input.actor.name,
            approvedBy: input.actor.email,
            status: 'approved',
            createdAt: nowIso,
          };
          tx.set(doc(db, 'StockMovements', movId), movement);
        }
      }

      const displayCustomerName =
        input.customerType === 'business'
          ? (input.businessName || input.customerName).slice(0, 160)
          : (input.customerName || input.actor.name || 'Walk-in Customer').slice(0, 160);

      const order: Order = {
        id: orderId,
        invoiceNo,
        customerId,
        customerType: input.customerType,
        customerName: displayCustomerName,
        customerEmail: input.customerEmail.slice(0, 160),
        customerPhone: input.customerPhone.slice(0, 40),
        customerGstin: input.customerType === 'business' ? input.gstin.toUpperCase().slice(0, 15) : '',
        customerAddress: input.address.slice(0, 400),
        createdBy: input.actor.uid,
        createdByName: input.actor.name.slice(0, 120),
        lines: orderLines,
        subtotal: Math.round(gst.subtotalExGst * 100) / 100,
        gstIncluded: Math.round(gst.gstIncluded * 100) / 100,
        total,
        paymentTerms: (input.paymentTerms === 'Net 30' || input.paymentTerms === 'Net 15'
          ? input.paymentTerms
          : 'Immediate') as PaymentTerms,
        paymentStatus: input.paymentStatus,
        status: autoApprove ? 'approved' : 'pending_approval',
        dueDate: computeDueDateISO(nowIso, input.paymentTerms),
        returnedQtyByProduct: {},
        createdAt: nowIso,
      };

      tx.set(doc(db, 'Orders', orderId), order);

      if (!autoApprove) {
        const aprId = makeId('APR');
        const approval: Approval = {
          id: aprId,
          type: 'order',
          refId: orderId,
          label: `${invoiceNo} — ${displayCustomerName}`,
          subtitle:
            input.actor.role === 'admin'
              ? `Order above ₹${threshold.toLocaleString('en-IN')} threshold`
              : `${input.actor.name} (${input.actor.role === 'worker' ? 'Worker' : 'User'}) order awaiting stock deduction`,
          amount: total,
          requestedBy: input.actor.uid,
          requestedByName: input.actor.name,
          status: 'pending',
          decidedBy: '',
          decidedAt: '',
          note: '',
          createdAt: nowIso,
        };
        tx.set(doc(db, 'Approvals', aprId), approval);
      }

      const logId = makeId('LOG');
      const logEntry: ActivityLog = {
        id: logId,
        who: input.actor.email,
        whoUid: input.actor.uid,
        action: autoApprove ? 'order_placed_approved' : 'order_placed_pending',
        details: `${invoiceNo} for ${displayCustomerName} (₹${total.toLocaleString('en-IN')})`,
        createdAt: nowIso,
      };
      tx.set(doc(db, 'ActivityLog', logId), logEntry);

      return { order, needsApproval: !autoApprove };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'Orders');
  }
}

export async function decideOrderApproval(
  approval: Approval,
  decision: 'approved' | 'rejected',
  note: string,
  actor: AppUser
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin can approve or reject orders.');
  }
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const aprRef = doc(db, 'Approvals', approval.id);
      const aprSnap = await tx.get(aprRef);
      if (!aprSnap.exists()) {
        throw new Error('Approval record not found.');
      }
      const currentApr = aprSnap.data() as Approval;
      if (currentApr.status !== 'pending') {
        throw new Error(`This approval has already been ${currentApr.status}.`);
      }

      const orderRef = doc(db, 'Orders', approval.refId);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Associated order not found.');
      }
      const order = orderSnap.data() as Order;

      if (decision === 'approved') {
        // Read all products first before any writes
        const prods = new Map<string, Product>();
        for (const line of order.lines) {
          const pSnap = await tx.get(doc(db, 'Products', line.productId));
          if (!pSnap.exists()) {
            throw new Error(`Product ${line.name} no longer exists.`);
          }
          const prod = pSnap.data() as Product;
          if (prod.stock < line.qty) {
            throw new Error(
              `Insufficient stock for ${prod.name}. Available: ${prod.stock}, required: ${line.qty}.`
            );
          }
          prods.set(line.productId, prod);
        }

        for (const line of order.lines) {
          const prod = prods.get(line.productId)!;
          tx.update(doc(db, 'Products', line.productId), {
            stock: prod.stock - line.qty,
          });
          const movId = makeId('MOV');
          tx.set(doc(db, 'StockMovements', movId), {
            id: movId,
            productId: line.productId,
            productName: prod.name,
            change: -line.qty,
            reason: `Approved order ${order.invoiceNo}`,
            requestedBy: order.createdByName || order.createdBy,
            requestedByName: order.createdByName || order.createdBy,
            approvedBy: actor.email,
            status: 'approved',
            createdAt: nowIso,
          } satisfies StockMovement);
        }
      }

      tx.update(orderRef, { status: decision });
      tx.update(aprRef, {
        status: decision,
        decidedBy: actor.email,
        decidedAt: nowIso,
        note: note.trim().slice(0, 300),
      });

      const logId = makeId('LOG');
      tx.set(doc(db, 'ActivityLog', logId), {
        id: logId,
        who: actor.email,
        whoUid: actor.uid,
        action: `order_${decision}`,
        details: `${order.invoiceNo} marked ${decision}${note.trim() ? `: ${note.trim()}` : ''}`,
        createdAt: nowIso,
      } satisfies ActivityLog);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `Approvals/${approval.id}`);
  }
}

export async function processReturnTransaction(input: {
  order: Order;
  selectedLines: { productId: string; qty: number }[];
  reason: string;
  restocked: boolean;
  actor: AppUser;
}): Promise<CreditNote> {
  if (input.actor.role !== 'admin') {
    throw new Error('Only Admin can process returns and issue credit notes.');
  }
  const activeLines = input.selectedLines.filter((l) => l.qty > 0);
  if (activeLines.length === 0) {
    throw new Error('Select at least one unit to return.');
  }

  const cnId = makeId('CN');
  const nowIso = new Date().toISOString();

  try {
    return await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'Orders', input.order.id);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Order not found.');
      }
      const order = orderSnap.data() as Order;
      if (order.status !== 'approved' && order.status !== 'returned') {
        throw new Error('Only approved orders can be returned.');
      }

      const returnedMap: Record<string, number> = { ...(order.returnedQtyByProduct || {}) };
      const prodSnapshots = new Map<string, Product>();

      if (input.restocked) {
        for (const req of activeLines) {
          const pSnap = await tx.get(doc(db, 'Products', req.productId));
          if (pSnap.exists()) {
            prodSnapshots.set(req.productId, pSnap.data() as Product);
          }
        }
      }

      const cnLines: CreditNote['lines'] = [];
      let amount = 0;

      for (const req of activeLines) {
        const orderLine = order.lines.find((l) => l.productId === req.productId);
        if (!orderLine) {
          throw new Error(`Product ${req.productId} is not part of this order.`);
        }
        const alreadyReturned = returnedMap[req.productId] || 0;
        const maxReturnable = orderLine.qty - alreadyReturned;
        if (req.qty > maxReturnable) {
          throw new Error(
            `Cannot return ${req.qty} units of ${orderLine.name}. Maximum remaining: ${maxReturnable}.`
          );
        }
        returnedMap[req.productId] = alreadyReturned + req.qty;
        amount += req.qty * orderLine.unitPrice;
        cnLines.push({
          productId: orderLine.productId,
          name: orderLine.name,
          qty: req.qty,
          unitPrice: orderLine.unitPrice,
        });

        if (input.restocked && prodSnapshots.has(req.productId)) {
          const prod = prodSnapshots.get(req.productId)!;
          tx.update(doc(db, 'Products', req.productId), {
            stock: prod.stock + req.qty,
          });
          const movId = makeId('MOV');
          tx.set(doc(db, 'StockMovements', movId), {
            id: movId,
            productId: req.productId,
            productName: prod.name,
            change: req.qty,
            reason: `Return ${cnId} (${order.invoiceNo})`,
            requestedBy: input.actor.email,
            requestedByName: input.actor.name,
            approvedBy: input.actor.email,
            status: 'approved',
            createdAt: nowIso,
          } satisfies StockMovement);
        }
      }

      const allReturned = order.lines.every(
        (l) => (returnedMap[l.productId] || 0) >= l.qty
      );

      tx.update(orderRef, {
        returnedQtyByProduct: returnedMap,
        ...(allReturned ? { status: 'returned' } : {}),
      });

      const cn: CreditNote = {
        id: cnId,
        orderId: order.id,
        invoiceNo: order.invoiceNo,
        lines: cnLines,
        reason: input.reason.slice(0, 120),
        amount,
        restocked: input.restocked,
        createdAt: nowIso,
      };
      tx.set(doc(db, 'CreditNotes', cnId), cn);

      const logId = makeId('LOG');
      tx.set(doc(db, 'ActivityLog', logId), {
        id: logId,
        who: input.actor.email,
        whoUid: input.actor.uid,
        action: 'return_processed',
        details: `${cnId} for ${order.invoiceNo} (₹${amount.toLocaleString('en-IN')}, restocked: ${input.restocked ? 'yes' : 'no'})`,
        createdAt: nowIso,
      } satisfies ActivityLog);

      return cn;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'CreditNotes');
  }
}

export async function restockProductTransaction(input: {
  productId: string;
  qty: number;
  reason: string;
  actor: AppUser;
  approvalThreshold: number;
}): Promise<{ needsApproval: boolean; movement: StockMovement }> {
  const qty = Math.floor(input.qty);
  if (qty <= 0) {
    throw new Error('Quantity to add must be at least 1.');
  }
  const nowIso = new Date().toISOString();
  const movId = makeId('MOV');

  try {
    return await runTransaction(db, async (tx) => {
      const pRef = doc(db, 'Products', input.productId);
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists()) {
        throw new Error('Product not found.');
      }
      const prod = pSnap.data() as Product;
      const costImpact = qty * (Number(prod.cost) || 0);
      const immediate = input.actor.role === 'admin' && costImpact <= input.approvalThreshold;

      if (immediate) {
        tx.update(pRef, { stock: prod.stock + qty });
      }

      const movement: StockMovement = {
        id: movId,
        productId: prod.id,
        productName: prod.name,
        change: qty,
        reason: input.reason.trim().slice(0, 240) || 'Supplier delivery',
        requestedBy: input.actor.email,
        requestedByName: input.actor.name,
        approvedBy: immediate ? input.actor.email : '',
        status: immediate ? 'approved' : 'pending',
        createdAt: nowIso,
      };
      tx.set(doc(db, 'StockMovements', movId), movement);

      if (!immediate) {
        const aprId = makeId('APR');
        tx.set(doc(db, 'Approvals', aprId), {
          id: aprId,
          type: 'stock',
          refId: movId,
          label: `Restock ${prod.name} (+${qty} units)`,
          subtitle: movement.reason,
          amount: costImpact,
          requestedBy: input.actor.uid,
          requestedByName: input.actor.name,
          status: 'pending',
          decidedBy: '',
          decidedAt: '',
          note: '',
          createdAt: nowIso,
        } satisfies Approval);
      }

      const logId = makeId('LOG');
      tx.set(doc(db, 'ActivityLog', logId), {
        id: logId,
        who: input.actor.email,
        whoUid: input.actor.uid,
        action: immediate ? 'stock_added' : 'stock_requested',
        details: `+${qty} ${prod.name} (${movement.reason})`,
        createdAt: nowIso,
      } satisfies ActivityLog);

      return { needsApproval: !immediate, movement };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'StockMovements');
  }
}

export async function decideStockApproval(
  approval: Approval,
  decision: 'approved' | 'rejected',
  note: string,
  actor: AppUser
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin can approve or reject stock additions.');
  }
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const aprRef = doc(db, 'Approvals', approval.id);
      const aprSnap = await tx.get(aprRef);
      if (!aprSnap.exists()) {
        throw new Error('Approval record not found.');
      }
      const currentApr = aprSnap.data() as Approval;
      if (currentApr.status !== 'pending') {
        throw new Error(`This approval has already been ${currentApr.status}.`);
      }

      const movRef = doc(db, 'StockMovements', approval.refId);
      const movSnap = await tx.get(movRef);
      if (!movSnap.exists()) {
        throw new Error('Associated stock movement not found.');
      }
      const mov = movSnap.data() as StockMovement;

      if (decision === 'approved') {
        const pRef = doc(db, 'Products', mov.productId);
        const pSnap = await tx.get(pRef);
        if (!pSnap.exists()) {
          throw new Error('Product not found.');
        }
        const prod = pSnap.data() as Product;
        tx.update(pRef, { stock: prod.stock + mov.change });
      }

      tx.update(movRef, {
        status: decision,
        approvedBy: actor.email,
      });
      tx.update(aprRef, {
        status: decision,
        decidedBy: actor.email,
        decidedAt: nowIso,
        note: note.trim().slice(0, 300),
      });

      const logId = makeId('LOG');
      tx.set(doc(db, 'ActivityLog', logId), {
        id: logId,
        who: actor.email,
        whoUid: actor.uid,
        action: `stock_${decision}`,
        details: `${mov.productName || mov.productId} (+${mov.change} units) ${decision}`,
        createdAt: nowIso,
      } satisfies ActivityLog);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `Approvals/${approval.id}`);
  }
}

export async function createProduct(
  input: {
    name: string;
    category: ProductCategory | string;
    price: number;
    cost: number;
    stock: number;
    imageUrl: string;
    description: string;
  },
  actor: AppUser
): Promise<Product> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin can add new products.');
  }
  const id = makeId('P');
  const product: Product = {
    id,
    name: input.name.trim().slice(0, 140),
    category: input.category,
    price: Math.max(0, Number(input.price) || 0),
    cost: Math.max(0, Number(input.cost) || 0),
    stock: Math.max(0, Math.floor(Number(input.stock) || 0)),
    imageUrl: sanitizeImageUrl(input.imageUrl),
    description: input.description.trim().slice(0, 800),
    status: 'active',
  };
  try {
    await setDoc(doc(db, 'Products', id), product);
    await logActivity(actor.email, actor.uid, 'product_created', `Added product ${product.name}`);
    return product;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `Products/${id}`);
  }
}

export async function updateUserRoleOrStatus(
  target: AppUser,
  patch: { role?: UserRole; status?: UserStatus },
  actor: AppUser
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin can change roles or account status.');
  }
  if (target.uid === actor.uid && patch.role && patch.role !== target.role) {
    throw new Error('You cannot change your own role.');
  }
  if (target.email.toLowerCase() === PRIMARY_ADMIN_EMAIL) {
    if (patch.role && patch.role !== 'admin') {
      throw new Error('The primary admin cannot be demoted.');
    }
    if (patch.status && patch.status !== 'active') {
      throw new Error('The primary admin cannot be disabled.');
    }
  }
  try {
    await updateDoc(doc(db, 'Users', target.uid), patch);
    await logActivity(
      actor.email,
      actor.uid,
      'user_updated',
      `Updated ${target.email}: ${JSON.stringify(patch)}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `Users/${target.uid}`);
  }
}

export async function saveShopSettings(settings: ShopSettings, actor: AppUser): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin can update shop settings.');
  }
  const clean: ShopSettings = {
    shopName: (settings.shopName || 'Coorg').trim().slice(0, 120),
    address: (settings.address || '').trim().slice(0, 400),
    gstRate: Math.max(0, Math.min(50, Number(settings.gstRate) || 18)),
    ownerName: (settings.ownerName || 'Dhannvi').trim().slice(0, 120),
    ownerEmail: (settings.ownerEmail || PRIMARY_ADMIN_EMAIL).trim().slice(0, 160),
    ownerGstin: (settings.ownerGstin || '').trim().toUpperCase().slice(0, 15),
    approvalThreshold: Math.max(0, Number(settings.approvalThreshold) || DEFAULT_APPROVAL_THRESHOLD),
    spreadsheetId: (settings.spreadsheetId || '').trim().slice(0, 160),
    lastSyncedAt: settings.lastSyncedAt || '',
  };
  try {
    await setDoc(doc(db, 'Settings', 'shop'), clean);
    await logActivity(actor.email, actor.uid, 'settings_updated', 'Saved shop configuration');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'Settings/shop');
  }
}

export async function seedCoorgData(actor: AppUser): Promise<{ message: string; seeded: boolean }> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin can load sample data.');
  }

  try {
    const existing = await getDocs(collection(db, 'Products'));
    if (!existing.empty) {
      return {
        seeded: false,
        message: 'Catalog already has products. Sample seed skipped (idempotent).',
      };
    }

    const now = new Date();
    const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();

    const products: Product[] = [
      {
        id: 'P1',
        name: 'ProBook Aero 14"',
        category: 'Laptops',
        price: 68500,
        cost: 54000,
        stock: 9,
        imageUrl: '',
        description: 'Lightweight 14-inch business laptop with 16GB RAM, 512GB NVMe SSD, and full-day battery life.',
        status: 'active',
      },
      {
        id: 'P2',
        name: 'SonicMax ANC Headphones',
        category: 'Audio',
        price: 12990,
        cost: 8400,
        stock: 18,
        imageUrl: '',
        description: 'Over-ear wireless headphones with adaptive noise cancellation, dual-device pairing, and 40h playback.',
        status: 'active',
      },
      {
        id: 'P3',
        name: 'OptiShot Mirrorless 4K',
        category: 'Cameras',
        price: 54990,
        cost: 43000,
        stock: 4,
        imageUrl: '',
        description: 'Compact 24MP mirrorless camera kit supporting 4K 60fps video, fast hybrid autofocus, and USB-C streaming.',
        status: 'active',
      },
      {
        id: 'P4',
        name: 'PulseFit Series 5 Watch',
        category: 'Wearables',
        price: 8990,
        cost: 5800,
        stock: 14,
        imageUrl: '',
        description: 'AMOLED smartwatch with GPS tracking, heart-rate & SpO2 sensors, and 10-day standby.',
        status: 'active',
      },
      {
        id: 'P5',
        name: 'PixelNova 5G 256GB',
        category: 'Mobiles',
        price: 42990,
        cost: 34500,
        stock: 3,
        imageUrl: '',
        description: 'Flagship 5G smartphone featuring 120Hz OLED display, triple lens camera, and 65W fast charging.',
        status: 'active',
      },
      {
        id: 'P6',
        name: 'USB-C 10-in-1 Pro Dock',
        category: 'Accessories',
        price: 4490,
        cost: 2600,
        stock: 0,
        imageUrl: '',
        description: 'Aluminum docking station with dual HDMI 4K, Gigabit Ethernet, SD/microSD readers, and 100W PD.',
        status: 'active',
      },
    ];

    const customers: Customer[] = [
      {
        id: 'CUST-R1',
        type: 'retail',
        name: 'Aarav Nair',
        email: 'aarav.nair@example.com',
        phone: '+91 98450 11223',
        businessName: '',
        gstin: '',
        address: '14 MG Road, Madikeri, Karnataka 571201',
        paymentTerms: 'Immediate',
      },
      {
        id: 'CUST-R2',
        type: 'retail',
        name: 'Meera Shetty',
        email: 'meera.shetty@example.com',
        phone: '+91 98451 33445',
        businessName: '',
        gstin: '',
        address: '28 College Road, Kushalnagar, Karnataka 571234',
        paymentTerms: 'Immediate',
      },
      {
        id: 'CUST-B1',
        type: 'business',
        name: 'Kaveri Estates Pvt Ltd',
        email: 'procurement@kaveriestates.example.com',
        phone: '+91 82722 55667',
        businessName: 'Kaveri Estates Pvt Ltd',
        gstin: '29AABCK4821M1Z5',
        address: '82 Estate Lane, Gonikoppal, Karnataka 571213',
        paymentTerms: 'Net 30',
      },
      {
        id: 'CUST-B2',
        type: 'business',
        name: 'Kodagu Studio Works',
        email: 'accounts@kodagustudio.example.com',
        phone: '+91 82722 77889',
        businessName: 'Kodagu Studio Works',
        gstin: '29AADCK9012B1Z8',
        address: '9 Station Road, Virajpet, Karnataka 571218',
        paymentTerms: 'Net 15',
      },
    ];

    const o1Created = daysAgo(5);
    const o1Gst = computeGstBreakdown(12990 + 8990, 18);
    const o2Created = daysAgo(2);
    const o2Total = 68500;
    const o2Gst = computeGstBreakdown(o2Total, 18);
    const o3Created = daysAgo(12);
    const o3Total = 54990;
    const o3Gst = computeGstBreakdown(o3Total, 18);

    const orders: Order[] = [
      {
        id: 'ORD-SEED1',
        invoiceNo: 'INV-2026-1001',
        customerId: 'CUST-R1',
        customerType: 'retail',
        customerName: 'Aarav Nair',
        customerEmail: 'aarav.nair@example.com',
        customerPhone: '+91 98450 11223',
        customerGstin: '',
        customerAddress: '14 MG Road, Madikeri, Karnataka 571201',
        createdBy: actor.uid,
        createdByName: actor.name,
        lines: [
          { productId: 'P2', name: 'SonicMax ANC Headphones', qty: 1, unitPrice: 12990, unitCost: 8400 },
          { productId: 'P4', name: 'PulseFit Series 5 Watch', qty: 1, unitPrice: 8990, unitCost: 5800 },
        ],
        subtotal: Math.round(o1Gst.subtotalExGst * 100) / 100,
        gstIncluded: Math.round(o1Gst.gstIncluded * 100) / 100,
        total: 21980,
        paymentTerms: 'Immediate',
        paymentStatus: 'paid',
        status: 'approved',
        dueDate: computeDueDateISO(o1Created, 'Immediate'),
        returnedQtyByProduct: {},
        createdAt: o1Created,
      },
      {
        id: 'ORD-SEED2',
        invoiceNo: 'INV-2026-1002',
        customerId: 'CUST-B1',
        customerType: 'business',
        customerName: 'Kaveri Estates Pvt Ltd',
        customerEmail: 'procurement@kaveriestates.example.com',
        customerPhone: '+91 82722 55667',
        customerGstin: '29AABCK4821M1Z5',
        customerAddress: '82 Estate Lane, Gonikoppal, Karnataka 571213',
        createdBy: actor.uid,
        createdByName: actor.name,
        lines: [
          { productId: 'P1', name: 'ProBook Aero 14"', qty: 1, unitPrice: 68500, unitCost: 54000 },
        ],
        subtotal: Math.round(o2Gst.subtotalExGst * 100) / 100,
        gstIncluded: Math.round(o2Gst.gstIncluded * 100) / 100,
        total: o2Total,
        paymentTerms: 'Net 30',
        paymentStatus: 'unpaid',
        status: 'pending_approval',
        dueDate: computeDueDateISO(o2Created, 'Net 30'),
        returnedQtyByProduct: {},
        createdAt: o2Created,
      },
      {
        id: 'ORD-SEED3',
        invoiceNo: 'INV-2026-1003',
        customerId: 'CUST-B2',
        customerType: 'business',
        customerName: 'Kodagu Studio Works',
        customerEmail: 'accounts@kodagustudio.example.com',
        customerPhone: '+91 82722 77889',
        customerGstin: '29AADCK9012B1Z8',
        customerAddress: '9 Station Road, Virajpet, Karnataka 571218',
        createdBy: actor.uid,
        createdByName: actor.name,
        lines: [
          { productId: 'P3', name: 'OptiShot Mirrorless 4K', qty: 1, unitPrice: 54990, unitCost: 43000 },
        ],
        subtotal: Math.round(o3Gst.subtotalExGst * 100) / 100,
        gstIncluded: Math.round(o3Gst.gstIncluded * 100) / 100,
        total: o3Total,
        paymentTerms: 'Net 15',
        paymentStatus: 'paid',
        status: 'returned',
        dueDate: computeDueDateISO(o3Created, 'Net 15'),
        returnedQtyByProduct: { P3: 1 },
        createdAt: o3Created,
      },
    ];

    const batch = writeBatch(db);
    for (const p of products) {
      batch.set(doc(db, 'Products', p.id), p);
    }
    for (const c of customers) {
      batch.set(doc(db, 'Customers', c.id), c);
    }
    for (const o of orders) {
      batch.set(doc(db, 'Orders', o.id), o);
    }

    batch.set(doc(db, 'Approvals', 'APR-SEED2'), {
      id: 'APR-SEED2',
      type: 'order',
      refId: 'ORD-SEED2',
      label: 'INV-2026-1002 — Kaveri Estates Pvt Ltd',
      subtitle: 'Sample order exceeding ₹50,000 threshold',
      amount: o2Total,
      requestedBy: actor.uid,
      requestedByName: actor.name,
      status: 'pending',
      decidedBy: '',
      decidedAt: '',
      note: '',
      createdAt: o2Created,
    } satisfies Approval);

    batch.set(doc(db, 'CreditNotes', 'CN-SEED3'), {
      id: 'CN-SEED3',
      orderId: 'ORD-SEED3',
      invoiceNo: 'INV-2026-1003',
      lines: [{ productId: 'P3', name: 'OptiShot Mirrorless 4K', qty: 1, unitPrice: 54990 }],
      reason: 'Defective hardware',
      amount: 54990,
      restocked: false,
      createdAt: daysAgo(9),
    } satisfies CreditNote);

    const shopSnap = await getDoc(doc(db, 'Settings', 'shop'));
    if (!shopSnap.exists()) {
      batch.set(doc(db, 'Settings', 'shop'), {
        shopName: 'Coorg',
        address: '12 College Road, Madikeri, Kodagu, Karnataka 571201',
        gstRate: 18,
        ownerName: 'Dhannvi',
        ownerEmail: PRIMARY_ADMIN_EMAIL,
        ownerGstin: '29AABCC8821K1Z4',
        approvalThreshold: DEFAULT_APPROVAL_THRESHOLD,
        spreadsheetId: '',
        lastSyncedAt: '',
      } satisfies ShopSettings);
    }

    const logId = makeId('LOG');
    batch.set(doc(db, 'ActivityLog', logId), {
      id: logId,
      who: actor.email,
      whoUid: actor.uid,
      action: 'seed_loaded',
      details: 'Loaded 6 products, 4 customers, 3 sample orders, 1 approval, and 1 credit note',
      createdAt: now.toISOString(),
    } satisfies ActivityLog);

    await batch.commit();
    return {
      seeded: true,
      message: 'Sample Coorg data loaded (6 products, 4 customers, 3 orders).',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seed');
  }
}
