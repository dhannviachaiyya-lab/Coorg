import { formatINR } from '../lib/format';

export interface CategoryRevenueRow {
  category: string;
  revenue: number;
}

export interface InventoryHealthSummary {
  total: number;
  healthy: number;
  low: number;
  out: number;
}

export function RevenueByCategoryCard({ rows }: { rows: CategoryRevenueRow[] }) {
  const maxVal = Math.max(...rows.map((r) => r.revenue), 1);

  return (
    <article className="bg-surface border border-border rounded-xl p-4 md:p-5 flex flex-col gap-4 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-on-surface">Revenue by Category</h2>
        <span className="text-xs text-on-surface-muted">INR</span>
      </div>
      {rows.length === 0 ? (
        <p className="text-[13px] text-on-surface-muted">No category revenue in this period.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((row) => {
            const pct = maxVal > 0 ? Math.max(row.revenue > 0 ? 3 : 0, (row.revenue / maxVal) * 100) : 0;
            return (
              <div key={row.category} className="flex flex-col gap-1">
                <div className="flex justify-between gap-2 text-[13px]">
                  <span className="text-on-surface truncate">{row.category}</span>
                  <span className="font-semibold text-on-surface tabular-nums whitespace-nowrap">
                    {formatINR(row.revenue)}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

export function InventoryHealthCard({ health }: { health: InventoryHealthSummary }) {
  const denom = health.total > 0 ? health.total : 1;
  const healthyPct = (health.healthy / denom) * 100;
  const lowPct = (health.low / denom) * 100;
  const outPct = (health.out / denom) * 100;

  return (
    <article className="bg-surface border border-border rounded-xl p-4 md:p-5 flex flex-col gap-4 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-on-surface">Inventory Health</h2>
        <span className="text-xs text-on-surface-muted tabular-nums">{health.total} SKUs</span>
      </div>

      <div className="flex h-4 w-full rounded-full overflow-hidden gap-0.5 bg-surface-subtle">
        {healthyPct > 0 && (
          <div
            className="h-full bg-status-success-text"
            style={{ width: `${healthyPct}%` }}
            title={`Healthy: ${health.healthy}`}
          />
        )}
        {lowPct > 0 && (
          <div
            className="h-full bg-status-warning-text"
            style={{ width: `${lowPct}%` }}
            title={`Low stock: ${health.low}`}
          />
        )}
        {outPct > 0 && (
          <div
            className="h-full bg-status-error-text"
            style={{ width: `${outPct}%` }}
            title={`Out of stock: ${health.out}`}
          />
        )}
      </div>

      <div className="grid grid-cols-3 gap-3 text-[13px]">
        <div className="bg-status-success-bg rounded-lg p-3 flex flex-col gap-0.5 min-w-0">
          <span className="text-xs text-status-success-text font-medium">Healthy</span>
          <span className="text-lg font-bold text-status-success-text tabular-nums">
            {health.healthy}
          </span>
        </div>
        <div className="bg-status-warning-bg rounded-lg p-3 flex flex-col gap-0.5 min-w-0">
          <span className="text-xs text-status-warning-text font-medium">Low</span>
          <span className="text-lg font-bold text-status-warning-text tabular-nums">
            {health.low}
          </span>
        </div>
        <div className="bg-status-error-bg rounded-lg p-3 flex flex-col gap-0.5 min-w-0">
          <span className="text-xs text-status-error-text font-medium">Out</span>
          <span className="text-lg font-bold text-status-error-text tabular-nums">
            {health.out}
          </span>
        </div>
      </div>
    </article>
  );
}
