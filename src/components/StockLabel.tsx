import { LOW_STOCK_THRESHOLD, UserRole } from '../types';

export function StockLabel({
  stock,
  role,
}: {
  stock: number;
  role: UserRole;
}) {
  // CRITICAL: Client ("User") role must NEVER see exact stock counts anywhere in DOM
  if (role === 'client') {
    const inStock = stock > 0;
    return (
      <span
        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${
          inStock
            ? 'bg-status-success-bg text-status-success-text'
            : 'bg-status-error-bg text-status-error-text'
        }`}
      >
        {inStock ? 'In stock' : 'Out of stock'}
      </span>
    );
  }

  if (stock <= 0) {
    return (
      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-status-error-bg text-status-error-text tabular-nums whitespace-nowrap">
        Out of stock (0)
      </span>
    );
  }

  if (stock <= LOW_STOCK_THRESHOLD) {
    return (
      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-status-warning-bg text-status-warning-text tabular-nums whitespace-nowrap">
        Low ({stock})
      </span>
    );
  }

  return (
    <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-status-success-bg text-status-success-text tabular-nums whitespace-nowrap">
      {stock} in stock
    </span>
  );
}
