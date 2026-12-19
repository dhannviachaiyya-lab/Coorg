import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { LOW_STOCK_THRESHOLD } from '../types';
import { useData } from '../context/DataContext';
import { computeDashboardMetrics, DateFilterRange } from '../lib/analytics';
import { downloadCsv, formatINR } from '../lib/format';
import { InventoryHealthCard, RevenueByCategoryCard } from '../components/AnalyticsCards';

const RANGE_OPTIONS: { id: DateFilterRange; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: 'all', label: 'All' },
];

export function KpiReportsPage() {
  const { products, orders, creditNotes, settings } = useData();
  const [range, setRange] = useState<DateFilterRange>('30d');

  const metrics = useMemo(
    () => computeDashboardMetrics(products, orders, creditNotes, range, settings.gstRate ?? 18),
    [products, orders, creditNotes, range, settings.gstRate]
  );

  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products]);
  const splitTotal = metrics.businessSplit.revenue + metrics.retailSplit.revenue;
  const totalReturnAmount = metrics.returnsByReason.reduce((s, r) => s + r.amount, 0);

  const productSoldMap = useMemo(() => {
    const map = new Map<string, { qty: number; revenue: number }>();
    for (const tp of metrics.topProducts) {
      map.set(tp.productId, { qty: tp.qty, revenue: tp.revenue });
    }
    return map;
  }, [metrics.topProducts]);

  const exportSummary = () => {
    downloadCsv(
      `coorg-kpi-summary-${range}.csv`,
      ['Metric', 'Value'],
      [
        ['Net Revenue (INR)', Math.round(metrics.netRevenue)],
        ['Orders', metrics.ordersCount],
        ['AOV (INR)', Math.round(metrics.aov)],
        [
          'Gross Margin % (ex-GST)',
          metrics.grossMarginPct === null ? '—' : `${metrics.grossMarginPct.toFixed(1)}%`,
        ],
        ['Outstanding Payments (INR)', Math.round(metrics.outstandingPayments)],
        ['Low-Stock Count', metrics.lowStockCount],
      ]
    );
  };

  const exportCategories = () => {
    downloadCsv(
      `coorg-revenue-by-category-${range}.csv`,
      ['Category', 'Revenue (INR)'],
      metrics.revenueByCategory.map((r) => [r.category, Math.round(r.revenue)])
    );
  };

  const exportSplit = () => {
    downloadCsv(
      `coorg-retail-vs-business-${range}.csv`,
      ['Segment', 'Orders', 'Revenue (INR)', 'Share %'],
      [
        [
          'Business (B2B)',
          metrics.businessSplit.orders,
          Math.round(metrics.businessSplit.revenue),
          splitTotal > 0 ? ((metrics.businessSplit.revenue / splitTotal) * 100).toFixed(1) : '0.0',
        ],
        [
          'Retail',
          metrics.retailSplit.orders,
          Math.round(metrics.retailSplit.revenue),
          splitTotal > 0 ? ((metrics.retailSplit.revenue / splitTotal) * 100).toFixed(1) : '0.0',
        ],
      ]
    );
  };

  const exportReturns = () => {
    downloadCsv(
      `coorg-returns-by-reason-${range}.csv`,
      ['Reason', 'Count', 'Amount (INR)', 'Share %'],
      metrics.returnsByReason.map((r) => [
        r.reason,
        r.count,
        Math.round(r.amount),
        totalReturnAmount > 0 ? ((r.amount / totalReturnAmount) * 100).toFixed(1) : '0.0',
      ])
    );
  };

  const exportInventoryProducts = () => {
    downloadCsv(
      `coorg-inventory-and-top-products-${range}.csv`,
      ['Product', 'Category', 'Stock', 'Cost Value (INR)', 'Units Sold', 'Revenue (INR)', 'Status'],
      activeProducts.map((p) => {
        const s = productSoldMap.get(p.id) || { qty: 0, revenue: 0 };
        const status = p.stock <= 0 ? 'Out' : p.stock <= LOW_STOCK_THRESHOLD ? 'Low' : 'Healthy';
        return [p.name, p.category, p.stock, p.stock * p.cost, s.qty, Math.round(s.revenue), status];
      })
    );
  };

  const exportAllCsv = () => {
    const rows: unknown[][] = [
      ['Section', 'Label', 'Value', 'Extra'],
      ['Summary', 'Net Revenue', Math.round(metrics.netRevenue), range],
      ['Summary', 'Orders', metrics.ordersCount, range],
      ['Summary', 'AOV', Math.round(metrics.aov), range],
      [
        'Summary',
        'Gross Margin % (ex-GST)',
        metrics.grossMarginPct === null ? '—' : metrics.grossMarginPct.toFixed(1),
        range,
      ],
      ['Summary', 'Outstanding Payments', Math.round(metrics.outstandingPayments), range],
      ['Summary', 'Low-Stock Count', metrics.lowStockCount, range],
      ...metrics.revenueByCategory.map((r) => ['Revenue by Category', r.category, Math.round(r.revenue), 'INR']),
      ['Split', 'Business (B2B)', Math.round(metrics.businessSplit.revenue), `${metrics.businessSplit.orders} orders`],
      ['Split', 'Retail', Math.round(metrics.retailSplit.revenue), `${metrics.retailSplit.orders} orders`],
      ...activeProducts.map((p) => {
        const s = productSoldMap.get(p.id) || { qty: 0, revenue: 0 };
        return ['Inventory', p.name, p.stock, `Sold: ${s.qty} | Rev: ${Math.round(s.revenue)}`];
      }),
      ...metrics.returnsByReason.map((r) => ['Returns', r.reason, r.count, `Amount: ${Math.round(r.amount)}`]),
    ];
    downloadCsv(`coorg-all-kpi-report-${range}.csv`, ['Section', 'Label', 'Value', 'Extra'], rows);
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-on-surface">KPI Reports</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-surface border border-border gap-1">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap ${
                  range === opt.id
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportAllCsv}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export All CSV</span>
          </button>
        </div>
      </div>

      {/* Matching Top Visual Analytics Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <RevenueByCategoryCard rows={metrics.revenueByCategory} />
        <InventoryHealthCard health={metrics.inventoryHealth} />
      </section>

      {/* Detailed KPI Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-surface border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-surface-subtle border-b border-border flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-on-surface">1. Summary KPIs</h2>
            <button
              type="button"
              onClick={exportSummary}
              className="min-h-[36px] px-3 rounded-lg border border-border bg-surface text-on-surface hover:bg-surface-subtle text-xs font-medium whitespace-nowrap"
            >
              Export CSV
            </button>
          </div>
          <div className="divide-y divide-border text-[13px]">
            <div className="px-4 py-2.5 flex justify-between"><span className="text-on-surface-muted">Net Revenue</span><span className="font-semibold text-on-surface tabular-nums">{formatINR(metrics.netRevenue)}</span></div>
            <div className="px-4 py-2.5 flex justify-between"><span className="text-on-surface-muted">Orders</span><span className="font-semibold text-on-surface tabular-nums">{metrics.ordersCount}</span></div>
            <div className="px-4 py-2.5 flex justify-between"><span className="text-on-surface-muted">AOV</span><span className="font-semibold text-on-surface tabular-nums">{formatINR(metrics.aov)}</span></div>
            <div className="px-4 py-2.5 flex justify-between"><span className="text-on-surface-muted">Gross Margin (ex-GST)</span><span className="font-semibold text-on-surface tabular-nums">{metrics.grossMarginPct === null ? '—' : `${metrics.grossMarginPct.toFixed(1)}%`}</span></div>
            <div className="px-4 py-2.5 flex justify-between"><span className="text-on-surface-muted">Outstanding Payments</span><span className="font-semibold text-on-surface tabular-nums">{formatINR(metrics.outstandingPayments)}</span></div>
            <div className="px-4 py-2.5 flex justify-between"><span className="text-on-surface-muted">Low-Stock Count</span><span className="font-semibold text-on-surface tabular-nums">{metrics.lowStockCount}</span></div>
          </div>
        </section>

        <section className="bg-surface border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-surface-subtle border-b border-border flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-on-surface">2. Revenue by Category</h2>
            <button
              type="button"
              onClick={exportCategories}
              className="min-h-[36px] px-3 rounded-lg border border-border bg-surface text-on-surface hover:bg-surface-subtle text-xs font-medium whitespace-nowrap"
            >
              Export CSV
            </button>
          </div>
          <div className="divide-y divide-border text-[13px]">
            {metrics.revenueByCategory.map((r) => (
              <div key={r.category} className="px-4 py-2.5 flex justify-between">
                <span className="text-on-surface">{r.category}</span>
                <span className="font-semibold tabular-nums">{formatINR(r.revenue)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-surface border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-surface-subtle border-b border-border flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-on-surface">3. Retail vs Business Split</h2>
            <button
              type="button"
              onClick={exportSplit}
              className="min-h-[36px] px-3 rounded-lg border border-border bg-surface text-on-surface hover:bg-surface-subtle text-xs font-medium whitespace-nowrap"
            >
              Export CSV
            </button>
          </div>
          <div className="divide-y divide-border text-[13px]">
            <div className="px-4 py-2.5 flex justify-between gap-2">
              <span>Business (B2B) · {metrics.businessSplit.orders} orders</span>
              <span className="font-semibold tabular-nums">
                {formatINR(metrics.businessSplit.revenue)} (
                {splitTotal > 0 ? ((metrics.businessSplit.revenue / splitTotal) * 100).toFixed(1) : '0.0'}%)
              </span>
            </div>
            <div className="px-4 py-2.5 flex justify-between gap-2">
              <span>Retail · {metrics.retailSplit.orders} orders</span>
              <span className="font-semibold tabular-nums">
                {formatINR(metrics.retailSplit.revenue)} (
                {splitTotal > 0 ? ((metrics.retailSplit.revenue / splitTotal) * 100).toFixed(1) : '0.0'}%)
              </span>
            </div>
          </div>
        </section>

        <section className="bg-surface border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-surface-subtle border-b border-border flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-on-surface">6. Returns by Reason</h2>
            <button
              type="button"
              onClick={exportReturns}
              className="min-h-[36px] px-3 rounded-lg border border-border bg-surface text-on-surface hover:bg-surface-subtle text-xs font-medium whitespace-nowrap"
            >
              Export CSV
            </button>
          </div>
          <div className="divide-y divide-border text-[13px]">
            {metrics.returnsByReason.map((r) => (
              <div key={r.reason} className="px-4 py-2.5 flex justify-between gap-2">
                <span>
                  {r.reason} · {r.count}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatINR(r.amount)} (
                  {totalReturnAmount > 0 ? ((r.amount / totalReturnAmount) * 100).toFixed(1) : '0.0'}%)
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 4. Inventory Health & 5. Top Products */}
      <section className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-surface-subtle border-b border-border flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-on-surface">
            4. Inventory Health &amp; 5. Top Products
          </h2>
          <button
            type="button"
            onClick={exportInventoryProducts}
            className="min-h-[36px] px-3 rounded-lg border border-border bg-surface text-on-surface hover:bg-surface-subtle text-xs font-medium whitespace-nowrap"
          >
            Export CSV
          </button>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-subtle border-b border-border">
              <tr>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Product</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">Stock</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">Cost Value</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">Units Sold</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">Revenue</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-[13px]">
              {activeProducts.map((p) => {
                const s = productSoldMap.get(p.id) || { qty: 0, revenue: 0 };
                const status = p.stock <= 0 ? 'Out' : p.stock <= LOW_STOCK_THRESHOLD ? 'Low' : 'Healthy';
                const cls =
                  status === 'Healthy'
                    ? 'bg-status-success-bg text-status-success-text'
                    : status === 'Low'
                      ? 'bg-status-warning-bg text-status-warning-text'
                      : 'bg-status-error-bg text-status-error-text';
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold text-on-surface">{p.name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{p.stock}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(p.stock * p.cost)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{s.qty}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(s.revenue)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${cls}`}>
                        {status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="md:hidden divide-y divide-border text-[13px]">
          {activeProducts.map((p) => {
            const s = productSoldMap.get(p.id) || { qty: 0, revenue: 0 };
            const status = p.stock <= 0 ? 'Out' : p.stock <= LOW_STOCK_THRESHOLD ? 'Low' : 'Healthy';
            const cls =
              status === 'Healthy'
                ? 'bg-status-success-bg text-status-success-text'
                : status === 'Low'
                  ? 'bg-status-warning-bg text-status-warning-text'
                  : 'bg-status-error-bg text-status-error-text';
            return (
              <div key={p.id} className="p-4 flex flex-col gap-1">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-on-surface">{p.name}</span>
                  <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${cls}`}>
                    {status}
                  </span>
                </div>
                <div className="flex justify-between text-on-surface-muted tabular-nums">
                  <span>Stock: {p.stock} · Sold: {s.qty}</span>
                  <span className="font-semibold text-on-surface">{formatINR(s.revenue)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
