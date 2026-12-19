import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  ActivityLog,
  Approval,
  AppUser,
  CartItem,
  CreditNote,
  DEFAULT_APPROVAL_THRESHOLD,
  Order,
  PreAuthorizedWorker,
  PRIMARY_ADMIN_EMAIL,
  Product,
  ShopSettings,
  StockMovement,
} from '../types';
import { db } from '../lib/firebase';
import { ensureSpreadsheet, requestSheetsAccessToken, syncAllTabs } from '../lib/sheetsSync';
import { useAuth } from './AuthContext';

const DEFAULT_SETTINGS: ShopSettings = {
  shopName: 'Coorg',
  address: '12 College Road, Madikeri, Kodagu, Karnataka 571201',
  gstRate: 18,
  ownerName: 'Dhannvi',
  ownerEmail: PRIMARY_ADMIN_EMAIL,
  ownerGstin: '29AABCC8821K1Z4',
  approvalThreshold: DEFAULT_APPROVAL_THRESHOLD,
  spreadsheetId: '',
  lastSyncedAt: '',
};

const CART_STORAGE_KEY = 'coorg_cart_v1';

interface DataContextValue {
  products: Product[];
  orders: Order[];
  creditNotes: CreditNote[];
  stockMovements: StockMovement[];
  approvals: Approval[];
  activityLog: ActivityLog[];
  users: AppUser[];
  preAuthorizedWorkers: PreAuthorizedWorker[];
  settings: ShopSettings;
  loadingData: boolean;
  cart: CartItem[];
  addToCart: (productId: string, qty?: number) => void;
  updateCartQty: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  sheetsConnected: boolean;
  sheetsSyncing: boolean;
  sheetsError: string | null;
  connectSheets: () => Promise<void>;
  disconnectSheets: () => void;
  syncSheetsNow: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

function loadCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is CartItem =>
        x && typeof x.productId === 'string' && typeof x.qty === 'number' && x.qty > 0
    );
  } catch {
    return [];
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { appUser, authReady } = useAuth();
  const isAdmin = appUser?.role === 'admin';
  const isWorkerOrAdmin = appUser?.role === 'admin' || appUser?.role === 'worker';

  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [activityLog, setActivityLog] = useState<ActivityLog[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [preAuthorizedWorkers, setPreAuthorizedWorkers] = useState<PreAuthorizedWorker[]>([]);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);
  const [loadingData, setLoadingData] = useState(true);

  const [cart, setCart] = useState<CartItem[]>(loadCart);

  // Google Sheets OAuth token kept strictly in JS memory
  const [sheetsToken, setSheetsToken] = useState<string | null>(null);
  const [sheetsSyncing, setSheetsSyncing] = useState(false);
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const syncingRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    if (!authReady || !appUser || appUser.status === 'disabled') {
      setProducts([]);
      setOrders([]);
      setCreditNotes([]);
      setStockMovements([]);
      setApprovals([]);
      setActivityLog([]);
      setUsers([]);
      setPreAuthorizedWorkers([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'Products'), limit(200)),
        (snap) => {
          setProducts(snap.docs.map((d) => d.data() as Product));
          setLoadingData(false);
        },
        (err) => {
          console.error('Products listener error:', err);
          setLoadingData(false);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'Settings', 'shop'),
        (snap) => {
          if (snap.exists()) {
            setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<ShopSettings>) });
          } else {
            setSettings(DEFAULT_SETTINGS);
          }
        },
        (err) => console.error('Settings listener error:', err)
      )
    );

    const ordersQuery = isWorkerOrAdmin
      ? query(collection(db, 'Orders'), orderBy('createdAt', 'desc'), limit(200))
      : query(
          collection(db, 'Orders'),
          where('createdBy', '==', appUser.uid),
          limit(100)
        );
    unsubs.push(
      onSnapshot(
        ordersQuery,
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as Order);
          rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setOrders(rows);
        },
        (err) => console.error('Orders listener error:', err)
      )
    );

    if (isWorkerOrAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'CreditNotes'), orderBy('createdAt', 'desc'), limit(200)),
          (snap) => setCreditNotes(snap.docs.map((d) => d.data() as CreditNote)),
          (err) => console.error('CreditNotes listener error:', err)
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'StockMovements'), orderBy('createdAt', 'desc'), limit(200)),
          (snap) => setStockMovements(snap.docs.map((d) => d.data() as StockMovement)),
          (err) => console.error('StockMovements listener error:', err)
        )
      );
    } else {
      setCreditNotes([]);
      setStockMovements([]);
    }

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'Approvals'), orderBy('createdAt', 'desc'), limit(200)),
          (snap) => setApprovals(snap.docs.map((d) => d.data() as Approval)),
          (err) => console.error('Approvals listener error:', err)
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'ActivityLog'), orderBy('createdAt', 'desc'), limit(250)),
          (snap) => setActivityLog(snap.docs.map((d) => d.data() as ActivityLog)),
          (err) => console.error('ActivityLog listener error:', err)
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'Users'), limit(200)),
          (snap) => setUsers(snap.docs.map((d) => d.data() as AppUser)),
          (err) => console.error('Users listener error:', err)
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'preAuthorizedWorkers'), limit(200)),
          (snap) => setPreAuthorizedWorkers(snap.docs.map((d) => d.data() as PreAuthorizedWorker)),
          (err) => console.error('preAuthorizedWorkers listener error:', err)
        )
      );
    } else {
      setApprovals([]);
      setActivityLog([]);
      setUsers([]);
      setPreAuthorizedWorkers([]);
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, appUser?.uid, appUser?.role, appUser?.status, isAdmin, isWorkerOrAdmin]);

  const addToCart = useCallback((productId: string, qty = 1) => {
    const safeQty = Math.max(1, Math.floor(qty));
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === productId);
      if (idx === -1) return [...prev, { productId, qty: safeQty }];
      const next = [...prev];
      next[idx] = { ...next[idx], qty: next[idx].qty + safeQty };
      return next;
    });
  }, []);

  const updateCartQty = useCallback((productId: string, qty: number) => {
    const safeQty = Math.floor(qty);
    if (safeQty <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setCart((prev) => prev.map((i) => (i.productId === productId ? { ...i, qty: safeQty } : i)));
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const performSync = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || sheetsToken;
      if (!token || !isAdmin || syncingRef.current) return;
      syncingRef.current = true;
      setSheetsSyncing(true);
      setSheetsError(null);
      try {
        const sheetId = await ensureSpreadsheet(token, settings.spreadsheetId || undefined);
        await syncAllTabs(token, sheetId, {
          users,
          products,
          orders,
          creditNotes,
          stockMovements,
          approvals,
          activityLog,
        });
        const syncedAt = new Date().toISOString();
        await setDoc(
          doc(db, 'Settings', 'shop'),
          {
            ...settings,
            spreadsheetId: sheetId,
            lastSyncedAt: syncedAt,
          },
          { merge: true }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setSheetsError(msg);
        if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('revoked')) {
          setSheetsToken(null);
        }
      } finally {
        syncingRef.current = false;
        setSheetsSyncing(false);
      }
    },
    [
      sheetsToken,
      isAdmin,
      settings,
      users,
      products,
      orders,
      creditNotes,
      stockMovements,
      approvals,
      activityLog,
    ]
  );

  const connectSheets = useCallback(async () => {
    if (!isAdmin) return;
    setSheetsError(null);
    setSheetsSyncing(true);
    try {
      const token = await requestSheetsAccessToken();
      setSheetsToken(token);
      setSheetsSyncing(false);
      await performSync(token);
    } catch (err) {
      setSheetsSyncing(false);
      setSheetsError(err instanceof Error ? err.message : String(err));
    }
  }, [isAdmin, performSync]);

  const disconnectSheets = useCallback(() => {
    setSheetsToken(null);
    setSheetsError(null);
  }, []);

  const syncSheetsNow = useCallback(async () => {
    await performSync();
  }, [performSync]);

  // Debounced auto-sync while Sheets is connected in this session
  useEffect(() => {
    if (!sheetsToken || !isAdmin) return;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      void performSync();
    }, 3500);
    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
    // Trigger on data length/change snapshots only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sheetsToken,
    isAdmin,
    products,
    orders,
    creditNotes,
    stockMovements,
    approvals,
    activityLog,
    users,
  ]);

  return (
    <DataContext.Provider
      value={{
        products,
        orders,
        creditNotes,
        stockMovements,
        approvals,
        activityLog,
        users,
        preAuthorizedWorkers,
        settings,
        loadingData,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        sheetsConnected: Boolean(sheetsToken),
        sheetsSyncing,
        sheetsError,
        connectSheets,
        disconnectSheets,
        syncSheetsNow,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
