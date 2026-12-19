import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { PRODUCT_CATEGORIES, ProductCategory } from '../types';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { formatINR, formatShortDate } from '../lib/format';
import { createProduct, restockProductTransaction } from '../lib/firestoreOps';
import { ProductTile } from '../components/ProductTile';

export function RestockPage() {
  const { appUser } = useAuth();
  const { products, stockMovements, settings } = useData();
  const [searchParams] = useSearchParams();

  const isAdmin = appUser?.role === 'admin';
  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products]);
  const [activeTab, setActiveTab] = useState<'restock' | 'new'>('restock');

  const [selectedId, setSelectedId] = useState(searchParams.get('product') || '');
  const [qtyToAdd, setQtyToAdd] = useState(10);
  const [reason, setReason] = useState('Supplier delivery');
  const [restockMsg, setRestockMsg] = useState<string | null>(null);
  const [restockErr, setRestockErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Add New Product (Admin only)
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ProductCategory>('Audio');
  const [newPrice, setNewPrice] = useState('');
  const [newCost, setNewCost] = useState('');
  const [newStock, setNewStock] = useState('10');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newMsg, setNewMsg] = useState<string | null>(null);
  const [newErr, setNewErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const qp = searchParams.get('product');
    if (qp) setSelectedId(qp);
  }, [searchParams]);

  const selectedProduct = useMemo(
    () => activeProducts.find((p) => p.id === selectedId) || activeProducts[0] || null,
    [activeProducts, selectedId]
  );

  const threshold = settings.approvalThreshold ?? 50000;
  const costImpact = selectedProduct ? Math.max(0, qtyToAdd) * selectedProduct.cost : 0;
  const willNeedApproval = !isAdmin || costImpact > threshold;

  const handleRestock = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !appUser) return;
    setRestockErr(null);
    setRestockMsg(null);
    setSubmitting(true);
    try {
      const res = await restockProductTransaction({
        productId: selectedProduct.id,
        qty: qtyToAdd,
        reason,
        actor: appUser,
        approvalThreshold: threshold,
      });
      setRestockMsg(
        res.needsApproval
          ? `Restock request for +${qtyToAdd} ${selectedProduct.name} submitted for Admin approval.`
          : `Updated stock for ${selectedProduct.name} (+${qtyToAdd} units).`
      );
    } catch (err) {
      setRestockErr(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!appUser || !isAdmin) return;
    setNewErr(null);
    setNewMsg(null);
    if (!newName.trim()) {
      setNewErr('Product name is required.');
      return;
    }
    setCreating(true);
    try {
      const created = await createProduct(
        {
          name: newName,
          category: newCategory,
          price: Number(newPrice) || 0,
          cost: Number(newCost) || 0,
          stock: Number(newStock) || 0,
          imageUrl: newImageUrl,
          description: newDesc,
        },
        appUser
      );
      setNewMsg(`Created product "${created.name}".`);
      setNewName('');
      setNewPrice('');
      setNewCost('');
      setNewStock('10');
      setNewImageUrl('');
      setNewDesc('');
    } catch (err) {
      setNewErr(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-on-surface">Restock &amp; Products</h1>
        <div className="inline-flex p-1 rounded-lg bg-surface border border-border gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('restock')}
            className={`min-h-[38px] px-4 rounded-md text-xs font-medium whitespace-nowrap ${
              activeTab === 'restock'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Restock / Add Stock
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('new')}
              className={`min-h-[38px] px-4 rounded-md text-xs font-medium whitespace-nowrap ${
                activeTab === 'new'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              Add New Product
            </button>
          )}
        </div>
      </div>

      {activeTab === 'restock' ? (
        <section className="flex flex-col gap-6">
          <form
            onSubmit={(e) => void handleRestock(e)}
            className="bg-surface border border-border rounded-xl p-4 md:p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Select Product</span>
              <select
                value={selectedProduct?.id || ''}
                onChange={(e) => setSelectedId(e.target.value)}
                className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
              >
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.stock} in stock)
                  </option>
                ))}
              </select>
            </label>

            <div className="bg-surface-subtle border border-border rounded-lg px-4 py-2 flex items-center justify-between">
              <span className="text-[13px] text-on-surface-muted">Current stock</span>
              <span className="text-xl font-bold text-on-surface tabular-nums">
                {selectedProduct ? `${selectedProduct.stock} units` : '—'}
              </span>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Quantity to add</span>
              <input
                type="number"
                min={1}
                value={qtyToAdd}
                onChange={(e) => setQtyToAdd(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Reason</span>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
              >
                <option value="Supplier delivery">Supplier delivery</option>
                <option value="Inventory recount">Inventory recount</option>
                <option value="Return adjustment">Return adjustment</option>
              </select>
            </label>

            {selectedProduct && (
              <div className="md:col-span-2 p-4 rounded-lg bg-primary-soft flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-on-primary-soft">Live Preview:</span>
                  <span className="inline-flex px-3 py-1 rounded-full bg-primary text-on-primary text-sm font-semibold tabular-nums">
                    {selectedProduct.stock} → {selectedProduct.stock + Math.max(0, qtyToAdd)}
                  </span>
                </div>
                <span className="text-sm font-semibold text-on-primary-soft tabular-nums">
                  Cost value: {formatINR(costImpact)} ({qtyToAdd} × {formatINR(selectedProduct.cost)})
                </span>
              </div>
            )}

            {willNeedApproval && selectedProduct && (
              <div className="md:col-span-2 rounded-lg bg-status-warning-bg border border-status-warning-text/20 px-4 py-3 flex items-start gap-2 text-status-warning-text">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-[13px]">
                  {!isAdmin
                    ? 'Worker stock requests require Admin approval before stock is added.'
                    : `Exceeds ${formatINR(threshold)} threshold — requires Admin approval before stock is added.`}
                </p>
              </div>
            )}

            {restockErr && (
              <div role="alert" className="md:col-span-2 rounded-lg bg-status-error-bg px-4 py-3 text-[13px] text-status-error-text">
                {restockErr}
              </div>
            )}
            {restockMsg && (
              <div className="md:col-span-2 rounded-lg bg-status-success-bg px-4 py-3 text-[13px] text-status-success-text font-medium">
                {restockMsg}
              </div>
            )}

            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting || !selectedProduct}
                className="min-h-[44px] px-6 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold disabled:opacity-50"
              >
                {submitting
                  ? 'Submitting…'
                  : willNeedApproval
                    ? 'Submit request'
                    : 'Update stock'}
              </button>
            </div>
          </form>

          {/* Recent Stock Movements */}
          <div className="bg-surface border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-surface-subtle border-b border-border">
              <h2 className="text-base font-semibold text-on-surface">Recent Stock Movements</h2>
            </div>
            {stockMovements.length === 0 ? (
              <p className="p-6 text-sm text-on-surface-muted">No stock movements recorded yet.</p>
            ) : (
              <div className="divide-y divide-border text-[13px]">
                {stockMovements.slice(0, 20).map((mov) => (
                  <div key={mov.id} className="px-4 py-3 flex flex-wrap justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-on-surface">
                        {mov.productName || mov.productId} · {mov.change > 0 ? `+${mov.change}` : mov.change} units
                      </p>
                      <p className="text-on-surface-muted">
                        {mov.reason} · By {mov.requestedByName || mov.requestedBy}
                        {mov.approvedBy ? ` · Approved by ${mov.approvedBy}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {mov.status === 'pending' && (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-status-warning-bg text-status-warning-text text-xs font-medium">
                          Pending
                        </span>
                      )}
                      {mov.status === 'rejected' && (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-status-error-bg text-status-error-text text-xs font-medium">
                          Rejected
                        </span>
                      )}
                      <span className="text-on-surface-muted tabular-nums">
                        {formatShortDate(mov.createdAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        /* TAB 2: ADD NEW PRODUCT (Admin Only) */
        <form
          onSubmit={(e) => void handleCreateProduct(e)}
          className="bg-surface border border-border rounded-xl p-4 md:p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Product Name</span>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., StudioMic USB-C Pro"
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Category</span>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as ProductCategory)}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
            >
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Selling Price (₹)</span>
            <input
              type="number"
              required
              min={0}
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="12990"
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Cost Price (₹)</span>
            <input
              type="number"
              required
              min={0}
              value={newCost}
              onChange={(e) => setNewCost(e.target.value)}
              placeholder="8500"
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Opening Stock</span>
            <input
              type="number"
              required
              min={0}
              value={newStock}
              onChange={(e) => setNewStock(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Image URL (optional)</span>
            <input
              type="url"
              value={newImageUrl}
              onChange={(e) => setNewImageUrl(e.target.value)}
              placeholder="https://..."
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
            />
          </label>

          <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-[180px_minmax(0,1fr)] gap-4 items-start">
            <ProductTile
              name={newName || 'Preview'}
              category={newCategory}
              imageUrl={newImageUrl}
              heightClass="h-28"
              iconClass="w-8 h-8"
            />
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Description</span>
              <textarea
                rows={4}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Key specifications and warranty details..."
                className="px-3 py-2 rounded-lg border border-border bg-surface text-sm"
              />
            </label>
          </div>

          {newErr && (
            <div role="alert" className="md:col-span-2 rounded-lg bg-status-error-bg px-4 py-3 text-[13px] text-status-error-text">
              {newErr}
            </div>
          )}
          {newMsg && (
            <div className="md:col-span-2 rounded-lg bg-status-success-bg px-4 py-3 text-[13px] text-status-success-text font-medium">
              {newMsg}
            </div>
          )}

          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
            <span className="inline-flex px-3 py-1 rounded-full bg-status-success-bg text-status-success-text text-xs font-medium tabular-nums">
              Preview: {Number(newStock) > 0 ? `In stock (${newStock})` : 'Out of stock'}
            </span>
            <button
              type="submit"
              disabled={creating}
              className="min-h-[44px] px-6 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold disabled:opacity-50"
            >
              {creating ? 'Creating…' : 'Create Product'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
