export type UserRole = 'admin' | 'worker' | 'client';
export type UserStatus = 'active' | 'disabled';
export type CustomerType = 'retail' | 'business';
export type PaymentTerms = 'Immediate' | 'Net 15' | 'Net 30';
export type PaymentStatus = 'paid' | 'unpaid';
export type OrderStatus = 'pending_approval' | 'approved' | 'rejected' | 'returned';
export type ProductStatus = 'active' | 'archived';

export const PRIMARY_ADMIN_EMAIL = 'dhannviachaiyya@gmail.com';
export const LOW_STOCK_THRESHOLD = 5;
export const DEFAULT_APPROVAL_THRESHOLD = 50000;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const ROLE_DISPLAY_LABEL: Record<UserRole, string> = {
  admin: 'Admin',
  worker: 'Worker',
  client: 'User',
};

export const PRODUCT_CATEGORIES = [
  'Laptops',
  'Audio',
  'Cameras',
  'Wearables',
  'Mobiles',
  'Accessories',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const RETURN_REASONS = [
  'Defective hardware',
  'Damaged packaging',
  'Wrong item shipped',
  'Customer changed mind',
] as const;

export type ReturnReason = (typeof RETURN_REASONS)[number];

export interface Product {
  id: string;
  name: string;
  category: ProductCategory | string;
  price: number;
  cost: number;
  stock: number;
  imageUrl: string;
  description: string;
  status: ProductStatus;
}

export interface Customer {
  id: string;
  type: CustomerType;
  name: string;
  email: string;
  phone: string;
  businessName: string;
  gstin: string;
  address: string;
  paymentTerms: PaymentTerms;
}

export interface OrderLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export interface Order {
  id: string;
  invoiceNo: string;
  customerId: string;
  customerType: CustomerType;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerGstin: string;
  customerAddress: string;
  createdBy: string;
  createdByName?: string;
  lines: OrderLine[];
  subtotal: number;
  gstIncluded: number;
  total: number;
  paymentTerms: PaymentTerms;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  dueDate: string;
  returnedQtyByProduct?: Record<string, number>;
  createdAt: string;
}

export interface CreditNoteLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
}

export interface CreditNote {
  id: string;
  orderId?: string;
  invoiceNo: string;
  lines: CreditNoteLine[];
  reason: string;
  amount: number;
  restocked: boolean;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName?: string;
  change: number;
  reason: string;
  requestedBy: string;
  requestedByName?: string;
  approvedBy: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface Approval {
  id: string;
  type: 'order' | 'stock';
  refId: string;
  label?: string;
  subtitle?: string;
  amount: number;
  requestedBy: string;
  requestedByName?: string;
  status: 'pending' | 'approved' | 'rejected';
  decidedBy: string;
  decidedAt: string;
  note?: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  who: string;
  whoUid?: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface AppUser {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  assignedRegion: string;
  createdAt: string;
}

export interface PreAuthorizedWorker {
  email: string;
  role: 'worker';
  assignedRegion: string;
  addedBy: string;
  createdAt: string;
}

export interface ShopSettings {
  shopName: string;
  address: string;
  gstRate: number;
  ownerName: string;
  ownerEmail: string;
  ownerGstin: string;
  approvalThreshold: number;
  spreadsheetId: string;
  lastSyncedAt: string;
}

export interface CartItem {
  productId: string;
  qty: number;
}
