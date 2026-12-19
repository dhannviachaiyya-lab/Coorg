import {
  CreditNote,
  LOW_STOCK_THRESHOLD,
  Order,
  Product,
  PRODUCT_CATEGORIES,
  RETURN_REASONS,
} from '../types';
import { CategoryRevenueRow, InventoryHealthSummary } from '../components/AnalyticsCards';

export type DateFilterRange = 'today' | '7d' | '30d' | 'all';

function isWithinRange(iso: string, range: DateFilterRange): boolean {
  if (range === 'all') return true;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  if (range === 'today') {
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }
  const days = range === '7d' ? 7 : 30;
  return now.getTime() - d.getTime() <= days * 86400000;
}

export interface DashboardMetrics {
  netRevenue: number;
  ordersCount: number;
  aov: number;
  grossMarginPct: number | null;
  revenueExGst: number;
  cogs: number;
  outstandingPayments: number;
  lowStockCount: number;
  revenueByCategory: CategoryRevenueRow[];
  inventoryHealth: InventoryHealthSummary;
  retailSplit: { orders: number; revenue: number };
  businessSplit: { orders: number; revenue: number };
  topProducts: { productId: string; name: string; qty: number; revenue: number }[];
  returnsByReason: { reason: string; count: number; amount: number }[];
  filteredOrders: Order[];
  filteredCreditNotes: CreditNote[];
}

export function computeDashboardMetrics(
  products: Product[],
  orders: Order[],
  creditNotes: CreditNote[],
  range: DateFilterRange,
  gstRate = 18
): DashboardMetrics {
  const filteredOrders = orders.filter((o) => isWithinRange(o.createdAt, range));
  const filteredCreditNotes = creditNotes.filter((cn) => isWithinRange(cn.createdAt, range));

  const revenueOrders = filteredOrders.filter(
    (o) => o.status === 'approved' || o.status === 'returned'
  );
  const grossOrderTotal = revenueOrders.reduce((s, o) => s + o.total, 0);
  const creditTotal = filteredCreditNotes.reduce((s, cn) => s + cn.amount, 0);
  const netRevenue = Math.max(0, grossOrderTotal - creditTotal);
  const ordersCount = revenueOrders.length;
  const aov = ordersCount > 0 ? netRevenue / ordersCount : 0;

  const divisor = 1 + gstRate / 100;
  const revenueExGst = netRevenue / divisor;
  const cogs = revenueOrders.reduce(
    (sum, o) => sum + o.lines.reduce((ls, l) => ls + l.unitCost * l.qty, 0),
    0
  );
  const grossMarginPct =
    revenueExGst > 0 ? ((revenueExGst - cogs) / revenueExGst) * 100 : null;

  const outstandingPayments = filteredOrders
    .filter((o) => o.status === 'approved' && o.paymentStatus === 'unpaid')
    .reduce((s, o) => s + o.total, 0);

  const activeProducts = products.filter((p) => p.status === 'active');
  const out = activeProducts.filter((p) => p.stock <= 0).length;
  const low = activeProducts.filter((p) => p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD).length;
  const healthy = activeProducts.filter((p) => p.stock > LOW_STOCK_THRESHOLD).length;

  const productCategoryMap = new Map<string, string>();
  for (const p of products) productCategoryMap.set(p.id, p.category);

  const catTotals = new Map<string, number>();
  for (const c of PRODUCT_CATEGORIES) catTotals.set(c, 0);

  const prodStats = new Map<string, { name: string; qty: number; revenue: number }>();

  let retailOrders = 0;
  let retailRevenue = 0;
  let businessOrders = 0;
  let businessRevenue = 0;

  for (const o of revenueOrders) {
    if (o.customerType === 'business') {
      businessOrders += 1;
      businessRevenue += o.total;
    } else {
      retailOrders += 1;
      retailRevenue += o.total;
    }

    for (const line of o.lines) {
      const cat = productCategoryMap.get(line.productId) || 'Accessories';
      const lineRev = line.unitPrice * line.qty;
      catTotals.set(cat, (catTotals.get(cat) || 0) + lineRev);

      const prev = prodStats.get(line.productId) || { name: line.name, qty: 0, revenue: 0 };
      prev.qty += line.qty;
      prev.revenue += lineRev;
      prodStats.set(line.productId, prev);
    }
  }

  const revenueByCategory = Array.from(catTotals.entries())
    .map(([category, revenue]) => ({ category, revenue }))
    .sort((a, b) => b.revenue - a.revenue);

  const topProducts = Array.from(prodStats.entries())
    .map(([productId, v]) => ({ productId, ...v }))
    .sort((a, b) => b.revenue - a.revenue);

  const returnsByReason = RETURN_REASONS.map((reason) => {
    const matches = filteredCreditNotes.filter((cn) => cn.reason === reason);
    return {
      reason,
      count: matches.length,
      amount: matches.reduce((s, cn) => s + cn.amount, 0),
    };
  });

  return {
    netRevenue,
    ordersCount,
    aov,
    grossMarginPct,
    revenueExGst,
    cogs,
    outstandingPayments,
    lowStockCount: low + out,
    revenueByCategory,
    inventoryHealth: {
      total: activeProducts.length,
      healthy,
      low,
      out,
    },
    retailSplit: { orders: retailOrders, revenue: retailRevenue },
    businessSplit: { orders: businessOrders, revenue: businessRevenue },
    topProducts,
    returnsByReason,
    filteredOrders,
    filteredCreditNotes,
  };
}
