import { useMemo, useState } from 'react';
import { useData } from '../context/DataContext';
import { computeDashboardMetrics, DateFilterRange } from '../lib/analytics';
import { formatINR } from '../lib/format';
import { InventoryHealthCard, RevenueByCategoryCard } from '../components/AnalyticsCards';

const RANGE_OPTIONS: { id: DateFilterRange; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: 'all', label: 'All' },
];

export function AdminDashboardPage() {
  const { products, orders, creditNotes, settings } = useData();
  const [range, setRange] = useState<DateFilterRange>('30d');

  const metrics = useMemo(
    () => computeDashboardMetrics(products, orders, creditNotes, range, settings.gstRate ?? 18),
    [products, orders, creditNotes, range, settings.gstRate]
  );

  const splitTotal = metrics.businessSplit.revenue + metrics.retailSplit.revenue;
  const b2bPct = splitTotal > 0 ? (metrics.businessSplit.revenue / splitTotal) * 100 : 0;
  const retailPct = splitTotal > 0 ? 100 - b2bPct : 0;

  return (
    <div className="flex flex-col gap-6 min-w-0">
      {/* Header & Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-on-surface">Admin Dashboard</h1>
        <div className="inline-flex p-1 rounded-lg bg-surface border border-border gap-1">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                range === opt.id
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards Grid (2-col mobile, 3-col tablet, 6-col desktop; NO trend %) */}
      <section aria-label="Key Metrics" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4">
        <article className="bg-surface border border-border rounded-xl p-4 flex flex-col gap-1 min-w-0">
          <span className="text-[13px] text-on-surface-muted">Net Revenue</span>
          <span className="text-lg xl:text-xl font-bold text-on-surface tabular-nums truncate">
            {formatINR(metrics.netRevenue)}
          </span>
        </article>
        <article className="bg-surface border border-border rounded-xl p-4 flex flex-col gap-1 min-w-0">
          <span className="text-[13px] text-on-surface-muted">Orders</span>
          <span className="text-lg xl:text-xl font-bold text-on-surface tabular-nums">
            {metrics.ordersCount}
          </span>
        </article>
        <article className="bg-surface border border-border rounded-xl p-4 flex flex-col gap-1 min-w-0">
          <span className="text-[13px] text-on-surface-muted">AOV</span>
          <span className="text-lg xl:text-xl font-bold text-on-surface tabular-nums truncate">
            {formatINR(metrics.aov)}
          </span>
        </article>
        <article className="bg-surface border border-border rounded-xl p-4 flex flex-col gap-1 min-w-0">
          <span className="text-[13px] text-on-surface-muted">Gross Margin %</span>
          <span className="text-lg xl:text-xl font-bold text-on-surface tabular-nums">
            {metrics.grossMarginPct === null ? '—' : `${metrics.grossMarginPct.toFixed(1)}%`}
          </span>
          <span className="text-[11px] text-on-surface-muted">Ex-GST</span>
        </article>
        <article className="bg-surface border border-border rounded-xl p-4 flex flex-col gap-1 min-w-0">
          <span className="text-[13px] text-on-surface-muted">Outstanding</span>
          <span className="text-lg xl:text-xl font-bold text-status-warning-text tabular-nums truncate">
            {formatINR(metrics.outstandingPayments)}
          </span>
        </article>
        <article className="bg-surface border border-border rounded-xl p-4 flex flex-col gap-1 min-w-0">
          <span className="text-[13px] text-on-surface-muted">Low-Stock Items</span>
          <span className="text-lg xl:text-xl font-bold text-status-warning-text tabular-nums">
            {metrics.lowStockCount}
          </span>
        </article>
      </section>

      {/* Visual Analytics Charts (2-col desktop, 1-col mobile) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <RevenueByCategoryCard rows={metrics.revenueByCategory} />
        <InventoryHealthCard health={metrics.inventoryHealth} />
      </section>

      {/* Additional Breakdowns */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <article className="bg-surface border border-border rounded-xl p-4 md:p-5 flex flex-col gap-4 min-w-0">
          <h2 className="text-base font-semibold text-on-surface">Retail vs Business Split</h2>
          <div className="flex h-3 w-full rounded-full overflow-hidden gap-0.5 bg-surface-subtle">
            {b2bPct > 0 && (
              <div className="bg-primary h-full" style={{ width: `${b2bPct}%` }} />
            )}
            {retailPct > 0 && (
              <div className="bg-status-info-text h-full" style={{ width: `${retailPct}%` }} />
            )}
          </div>
          <div className="flex flex-col gap-2 text-[13px]">
            <div className="flex justify-between gap-2">
              <span className="text-on-surface-muted">
                Business (B2B) · {metrics.businessSplit.orders}
              </span>
              <span className="font-semibold text-on-surface tabular-nums whitespace-nowrap">
                {formatINR(metrics.businessSplit.revenue)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-on-surface-muted">
                Retail · {metrics.retailSplit.orders}
              </span>
              <span className="font-semibold text-on-surface tabular-nums whitespace-nowrap">
                {formatINR(metrics.retailSplit.revenue)}
              </span>
            </div>
          </div>
        </article>

        <article className="bg-surface border border-border rounded-xl p-4 md:p-5 flex flex-col gap-3 min-w-0">
          <h2 className="text-base font-semibold text-on-surface">Top Products</h2>
          {metrics.topProducts.length === 0 ? (
            <p className="text-[13px] text-on-surface-muted">No sales yet in this period.</p>
          ) : (
            <div className="divide-y divide-border text-[13px]">
              {metrics.topProducts.slice(0, 5).map((p, idx) => (
                <div key={p.productId} className="py-2 flex justify-between gap-2 min-w-0">
                  <span className="text-on-surface truncate">
                    {idx + 1}. {p.name} ({p.qty} sold)
                  </span>
                  <span className="font-semibold text-on-surface tabular-nums shrink-0">
                    {formatINR(p.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="bg-surface border border-border rounded-xl p-4 md:p-5 flex flex-col gap-3 min-w-0">
          <h2 className="text-base font-semibold text-on-surface">Returns by Reason</h2>
          <div className="divide-y divide-border text-[13px]">
            {metrics.returnsByReason.map((r) => (
              <div key={r.reason} className="py-2 flex justify-between gap-2">
                <span className="text-on-surface-muted truncate">{r.reason}</span>
                <span className="font-semibold text-on-surface tabular-nums shrink-0">
                  {r.count}
                </span>
              </div>
            ))}
          </div>
        </article>
      </section>
    </div>
  );
}
