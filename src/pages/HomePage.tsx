import { FormEvent, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import { LOW_STOCK_THRESHOLD, PRODUCT_CATEGORIES, ProductCategory } from '../types';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { formatINR } from '../lib/format';
import { CategoryIcon, ProductTile } from '../components/ProductTile';
import { StockLabel } from '../components/StockLabel';
import { seedCoorgData } from '../lib/firestoreOps';

export function HomePage() {
  const { appUser } = useAuth();
  const { products, addToCart, loadingData } = useData();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ProductCategory | 'All'>('All');
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);

  const role = appUser?.role || 'client';
  const isStaff = role === 'admin' || role === 'worker';

  const activeProducts = useMemo(
    () => products.filter((p) => p.status === 'active'),
    [products]
  );

  const lowStockProducts = useMemo(
    () => activeProducts.filter((p) => p.stock <= LOW_STOCK_THRESHOLD).sort((a, b) => a.stock - b.stock),
    [activeProducts]
  );

  const displayedArrivals = useMemo(() => {
    const filtered = activeProducts.filter((p) => {
      const catOk = activeCategory === 'All' || p.category === activeCategory;
      const q = searchQuery.trim().toLowerCase();
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q);
      return catOk && qOk;
    });
    return filtered.slice(0, 8);
  }, [activeProducts, activeCategory, searchQuery]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (activeCategory !== 'All') params.set('category', activeCategory);
    navigate(`/catalog?${params.toString()}`);
  };

  const handleSeed = async () => {
    if (!appUser) return;
    setSeeding(true);
    setSeedMessage(null);
    try {
      const res = await seedCoorgData(appUser);
      setSeedMessage(res.message);
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      {/* Search Bar */}
      <form onSubmit={handleSearchSubmit} aria-label="Product Search" className="relative">
        <Search
          className="w-5 h-5 text-on-surface-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search laptops, audio, cameras, accessories..."
          className="w-full min-h-[44px] pl-11 pr-4 py-2 bg-surface border border-border rounded-xl text-sm text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:outline-none"
        />
      </form>

      {/* Category Chips (wrapped, zero horizontal overflow) */}
      <section aria-label="Categories" className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveCategory('All')}
          className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
            activeCategory === 'All'
              ? 'bg-primary text-on-primary'
              : 'bg-surface border border-border text-on-surface hover:bg-surface-subtle'
          }`}
        >
          All
        </button>
        {PRODUCT_CATEGORIES.map((category) => {
          const isSelected = activeCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                isSelected
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface border border-border text-on-surface hover:bg-surface-subtle'
              }`}
            >
              <CategoryIcon
                category={category}
                className={`w-4 h-4 ${isSelected ? 'text-on-primary' : 'text-primary'}`}
              />
              <span>{category}</span>
            </button>
          );
        })}
      </section>

      {/* Empty state with Admin seed button */}
      {!loadingData && activeProducts.length === 0 && (
        <section className="bg-surface border border-border rounded-xl p-6 flex flex-col items-start gap-3">
          <h2 className="text-base font-semibold text-on-surface">Catalog is empty</h2>
          <p className="text-sm text-on-surface-muted">
            No products have been added yet.
            {role === 'admin'
              ? ' Load the sample Coorg catalog (6 products, 4 customers, 3 orders) or add products manually.'
              : ' Please check back once an administrator adds inventory.'}
          </p>
          {role === 'admin' && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeed()}
              className="min-h-[44px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {seeding ? 'Loading sample data…' : 'Load sample data'}
            </button>
          )}
          {seedMessage && (
            <p className="text-xs text-status-success-text font-medium">{seedMessage}</p>
          )}
        </section>
      )}

      {/* Low-Stock Alerts (Admin & Worker ONLY — Hidden for User/client) */}
      {isStaff && lowStockProducts.length > 0 && (
        <section
          aria-label="Low-Stock Alerts"
          className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-status-warning-text shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-on-surface">Low-Stock Alerts</h2>
            </div>
            <span className="text-xs text-on-surface-muted tabular-nums">
              {lowStockProducts.length} item{lowStockProducts.length === 1 ? '' : 's'} at or below {LOW_STOCK_THRESHOLD} units
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {lowStockProducts.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-lg bg-surface-subtle border border-border flex items-center justify-between gap-2 min-w-0"
              >
                <div className="min-w-0 flex flex-col gap-1">
                  <p className="text-sm font-semibold text-on-surface truncate">{p.name}</p>
                  <StockLabel stock={p.stock} role={role} />
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/restock?product=${encodeURIComponent(p.id)}`)}
                  className="inline-flex items-center justify-center min-h-[40px] px-3 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-xs font-semibold shrink-0 transition-colors"
                >
                  Restock
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* New Arrivals */}
      {activeProducts.length > 0 && (
        <section aria-label="New Arrivals" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-semibold text-on-surface">New Arrivals</h2>
            <Link
              to="/catalog"
              className="inline-flex items-center gap-1 min-h-[40px] px-2 text-primary hover:text-primary-dark text-sm font-semibold whitespace-nowrap"
            >
              <span>View catalog</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {displayedArrivals.length === 0 ? (
            <p className="text-sm text-on-surface-muted bg-surface border border-border rounded-xl p-6">
              No products match your current filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
              {displayedArrivals.map((p) => (
                <article
                  key={p.id}
                  className="bg-surface border border-border rounded-xl p-4 flex flex-col justify-between gap-4 h-full min-w-0"
                >
                  <div className="flex flex-col gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/catalog?tab=detail&product=${encodeURIComponent(p.id)}`)}
                      className="text-left focus-visible:rounded-lg"
                    >
                      <ProductTile name={p.name} category={p.category} imageUrl={p.imageUrl} />
                    </button>
                    <div className="min-w-0">
                      <span className="text-xs font-medium text-primary">{p.category}</span>
                      <h3 className="text-base font-semibold text-on-surface truncate">
                        {p.name}
                      </h3>
                    </div>
                    <div>
                      <StockLabel stock={p.stock} role={role} />
                    </div>
                  </div>
                  <footer className="flex items-center justify-between gap-2 pt-3 border-t border-border">
                    <span className="text-base font-semibold text-on-surface tabular-nums whitespace-nowrap">
                      {formatINR(p.price)}
                    </span>
                    <button
                      type="button"
                      disabled={p.stock <= 0}
                      onClick={() => {
                        addToCart(p.id, 1);
                      }}
                      className="inline-flex items-center justify-center min-h-[40px] px-3 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {p.stock <= 0 ? 'Unavailable' : 'Add to cart'}
                    </button>
                  </footer>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
