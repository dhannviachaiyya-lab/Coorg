import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Info, Minus, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { GSTIN_REGEX, PRODUCT_CATEGORIES, ProductCategory } from '../types';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { computeGstBreakdown, formatINR } from '../lib/format';
import { placeOrderTransaction } from '../lib/firestoreOps';
import { ProductTile } from '../components/ProductTile';
import { StockLabel } from '../components/StockLabel';

type CatalogTab = 'catalog' | 'detail' | 'checkout';

export function CatalogPage() {
  const { appUser } = useAuth();
  const { products, cart, addToCart, updateCartQty, removeFromCart, clearCart, settings } = useData();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const role = appUser?.role || 'client';
  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products]);

  const initialTab = (searchParams.get('tab') as CatalogTab) || 'catalog';
  const [tab, setTab] = useState<CatalogTab>(
    ['catalog', 'detail', 'checkout'].includes(initialTab) ? initialTab : 'catalog'
  );
  const [selectedProductId, setSelectedProductId] = useState<string>(
    searchParams.get('product') || ''
  );
  const [queryText, setQueryText] = useState(searchParams.get('q') || '');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'All'>(
    (searchParams.get('category') as ProductCategory) || 'All'
  );
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [detailQty, setDetailQty] = useState(1);

  // Checkout state
  const [customerType, setCustomerType] = useState<'retail' | 'business'>('retail');
  const [customerName, setCustomerName] = useState(appUser?.name || '');
  const [customerEmail, setCustomerEmail] = useState(appUser?.email || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('Due on receipt');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'unpaid'>('paid');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [orderResult, setOrderResult] = useState<{
    orderId: string;
    invoiceNo: string;
    needsApproval: boolean;
  } | null>(null);

  useEffect(() => {
    const t = searchParams.get('tab') as CatalogTab | null;
    if (t && ['catalog', 'detail', 'checkout'].includes(t)) setTab(t);
    const p = searchParams.get('product');
    if (p) setSelectedProductId(p);
  }, [searchParams]);

  const selectedProduct = useMemo(
    () => activeProducts.find((p) => p.id === selectedProductId) || activeProducts[0] || null,
    [activeProducts, selectedProductId]
  );

  useEffect(() => {
    setDetailQty(1);
  }, [selectedProduct?.id]);

  const filteredProducts = useMemo(() => {
    const list = activeProducts.filter((p) => {
      const catOk = categoryFilter === 'All' || p.category === categoryFilter;
      const q = queryText.trim().toLowerCase();
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q);
      return catOk && qOk;
    });
    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [activeProducts, categoryFilter, queryText, sortBy]);

  const cartDetails = useMemo(() => {
    return cart
      .map((item) => {
        const product = activeProducts.find((p) => p.id === item.productId);
        if (!product) return null;
        const clampedQty = Math.min(item.qty, Math.max(1, product.stock));
        return {
          product,
          qty: clampedQty,
          lineTotal: product.price * clampedQty,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart, activeProducts]);

  const grandTotal = cartDetails.reduce((s, row) => s + row.lineTotal, 0);
  const gstRate = settings.gstRate ?? 18;
  const gstInfo = computeGstBreakdown(grandTotal, gstRate);
  const threshold = settings.approvalThreshold ?? 50000;
  const requiresApproval = grandTotal > threshold || role !== 'admin';

  const switchTab = (next: CatalogTab, productId?: string) => {
    setTab(next);
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    if (productId) {
      setSelectedProductId(productId);
      params.set('product', productId);
    }
    setSearchParams(params, { replace: true });
  };

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!appUser) return;
    setCheckoutError(null);

    if (cartDetails.length === 0) {
      setCheckoutError('Add at least one product to your cart before placing an order.');
      return;
    }

    if (customerType === 'retail') {
      if (!customerName.trim()) {
        setCheckoutError('Customer name is required.');
        return;
      }
      if (!customerEmail.trim() || !customerEmail.includes('@')) {
        setCheckoutError('A valid email address is required.');
        return;
      }
    } else {
      if (!businessName.trim()) {
        setCheckoutError('Business name is required.');
        return;
      }
      const normalizedGstin = gstin.trim().toUpperCase();
      if (!GSTIN_REGEX.test(normalizedGstin)) {
        setCheckoutError('Enter a valid 15-character GSTIN (format: 22AAAAA0000A1Z5).');
        return;
      }
      if (!address.trim()) {
        setCheckoutError('Full billing address is required for GST tax invoices.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await placeOrderTransaction({
        cartLines: cartDetails.map((d) => ({ productId: d.product.id, qty: d.qty })),
        customerType,
        customerName: customerType === 'business' ? businessName.trim() : customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        businessName: businessName.trim(),
        gstin: gstin.trim().toUpperCase(),
        address: address.trim(),
        paymentTerms,
        paymentStatus,
        actor: appUser,
        settings,
      });
      clearCart();
      setOrderResult({
        orderId: res.order.id,
        invoiceNo: res.order.invoiceNo,
        needsApproval: res.needsApproval,
      });
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      {/* Header + View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-on-surface">Catalog &amp; Checkout</h1>
        <div className="inline-flex p-1 rounded-lg bg-surface border border-border gap-1 max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => switchTab('catalog')}
            className={`min-h-[38px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              tab === 'catalog'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Catalog
          </button>
          <button
            type="button"
            onClick={() => switchTab('detail')}
            className={`min-h-[38px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              tab === 'detail'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Product Detail
          </button>
          <button
            type="button"
            onClick={() => switchTab('checkout')}
            className={`min-h-[38px] px-3 rounded-md text-xs font-medium whitespace-nowrap tabular-nums transition-colors ${
              tab === 'checkout'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Cart &amp; Checkout ({cartDetails.reduce((s, r) => s + r.qty, 0)})
          </button>
        </div>
      </div>

      {/* 1. CATALOG PANEL */}
      {tab === 'catalog' && (
        <section className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="md:col-span-2 relative">
              <Search
                className="w-4 h-4 text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search SKU, product name, or category..."
                className="w-full min-h-[44px] pl-10 pr-3 bg-surface border border-border rounded-lg text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </div>
            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="min-h-[44px] px-3 bg-surface border border-border rounded-lg text-sm text-on-surface"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['All', ...PRODUCT_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[38px] px-4 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  categoryFilter === cat
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface border border-border text-on-surface hover:bg-surface-subtle'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-surface border border-border rounded-xl p-8 text-center text-sm text-on-surface-muted">
              No products found matching your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
              {filteredProducts.map((p) => (
                <article
                  key={p.id}
                  className="bg-surface border border-border rounded-xl p-4 flex flex-col justify-between gap-4 min-w-0"
                >
                  <div className="flex flex-col gap-3 min-w-0">
                    <ProductTile
                      name={p.name}
                      category={p.category}
                      imageUrl={p.imageUrl}
                      heightClass="h-36"
                      iconClass="w-10 h-10"
                    />
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <span className="text-xs font-medium text-primary">{p.category}</span>
                        <h2 className="text-base font-semibold text-on-surface truncate">
                          {p.name}
                        </h2>
                      </div>
                      <StockLabel stock={p.stock} role={role} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-border">
                    <span className="text-base font-semibold text-on-surface tabular-nums whitespace-nowrap">
                      {formatINR(p.price)}
                    </span>
                    <button
                      type="button"
                      onClick={() => switchTab('detail', p.id)}
                      className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      View &amp; Add
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. PRODUCT DETAIL PANEL */}
      {tab === 'detail' && selectedProduct && (
        <section className="bg-surface border border-border rounded-xl p-4 md:p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <ProductTile
            name={selectedProduct.name}
            category={selectedProduct.category}
            imageUrl={selectedProduct.imageUrl}
            heightClass="h-64 md:h-80"
            iconClass="w-16 h-16"
          />
          <div className="flex flex-col justify-between gap-5 min-w-0">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-primary">
                  {selectedProduct.category}
                </span>
                <StockLabel stock={selectedProduct.stock} role={role} />
              </div>
              <h2 className="text-2xl font-bold text-on-surface">{selectedProduct.name}</h2>
              <p className="text-xl font-semibold text-on-surface tabular-nums">
                {formatINR(selectedProduct.price)}{' '}
                <span className="text-[13px] font-normal text-on-surface-muted">
                  (incl. {gstRate}% GST)
                </span>
              </p>
              <p className="text-sm text-on-surface-muted leading-relaxed">
                {selectedProduct.description ||
                  'Quality electronics backed by Coorg warranty and 7-day return policy.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-border">
              <div className="inline-flex items-center border border-border rounded-lg bg-surface">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={detailQty <= 1}
                  onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                  className="w-11 h-11 flex items-center justify-center text-on-surface hover:bg-surface-subtle disabled:opacity-40"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="text-sm font-semibold px-4 tabular-nums">{detailQty}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={detailQty >= selectedProduct.stock}
                  onClick={() =>
                    setDetailQty((q) => Math.min(Math.max(1, selectedProduct.stock), q + 1))
                  }
                  className="w-11 h-11 flex items-center justify-center text-on-surface hover:bg-surface-subtle disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                disabled={selectedProduct.stock <= 0}
                onClick={() => {
                  addToCart(selectedProduct.id, detailQty);
                  switchTab('checkout');
                }}
                className="flex-1 min-w-[160px] min-h-[44px] px-5 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>{selectedProduct.stock <= 0 ? 'Out of stock' : 'Add to cart'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 3. CART & CHECKOUT PANEL */}
      {tab === 'checkout' && (
        <>
          {orderResult ? (
            <section className="bg-surface border border-border rounded-xl p-6 md:p-8 flex flex-col items-start gap-4 max-w-xl">
              <div className="flex items-center gap-2.5 text-status-success-text">
                <CheckCircle2 className="w-6 h-6 shrink-0" />
                <h2 className="text-xl font-bold text-on-surface">
                  {orderResult.needsApproval ? 'Order submitted for approval' : 'Order placed successfully'}
                </h2>
              </div>
              <p className="text-sm text-on-surface-muted">
                Reference invoice:{' '}
                <span className="font-mono font-semibold text-primary">
                  {orderResult.invoiceNo}
                </span>
                .{' '}
                {orderResult.needsApproval
                  ? 'An administrator will review and approve this order before stock is deducted and the final invoice is issued.'
                  : 'Stock has been deducted atomically and your invoice is ready.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/invoice/${encodeURIComponent(orderResult.orderId)}`)}
                  className="min-h-[44px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold"
                >
                  View Invoice
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/orders')}
                  className="min-h-[44px] px-4 rounded-lg bg-surface border border-border text-on-surface hover:bg-surface-subtle text-sm font-semibold"
                >
                  Go to Orders
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderResult(null);
                    switchTab('catalog');
                  }}
                  className="min-h-[44px] px-4 rounded-lg text-primary hover:bg-primary-soft text-sm font-semibold"
                >
                  Continue Shopping
                </button>
              </div>
            </section>
          ) : (
            <form
              onSubmit={(e) => void handlePlaceOrder(e)}
              className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start"
            >
              {/* Left 2 cols: Cart Items + Customer Details */}
              <div className="lg:col-span-2 flex flex-col gap-4 min-w-0">
                <div className="bg-surface border border-border rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-surface-subtle border-b border-border flex items-center justify-between">
                    <h2 className="text-base font-semibold text-on-surface">
                      Cart Items ({cartDetails.length})
                    </h2>
                    {cartDetails.length > 0 && (
                      <button
                        type="button"
                        onClick={clearCart}
                        className="text-xs font-medium text-status-error-text hover:underline"
                      >
                        Clear cart
                      </button>
                    )}
                  </div>

                  {cartDetails.length === 0 ? (
                    <div className="p-6 text-center flex flex-col items-center gap-3">
                      <p className="text-sm text-on-surface-muted">Your cart is empty.</p>
                      <button
                        type="button"
                        onClick={() => switchTab('catalog')}
                        className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                      >
                        Browse Catalog
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Desktop Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-surface-subtle border-b border-border">
                            <tr>
                              <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                                Product
                              </th>
                              <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">
                                Unit Price
                              </th>
                              <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-center">
                                Qty
                              </th>
                              <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">
                                Line Total
                              </th>
                              <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">
                                Remove
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {cartDetails.map(({ product, qty, lineTotal }) => (
                              <tr key={product.id}>
                                <td className="px-4 py-3 text-sm font-semibold text-on-surface">
                                  {product.name}
                                </td>
                                <td className="px-4 py-3 text-right tabular-nums text-sm">
                                  {formatINR(product.price)}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <div className="inline-flex items-center border border-border rounded-md">
                                    <button
                                      type="button"
                                      aria-label={`Decrease ${product.name}`}
                                      onClick={() => updateCartQty(product.id, qty - 1)}
                                      className="w-8 h-8 flex items-center justify-center hover:bg-surface-subtle"
                                    >
                                      −
                                    </button>
                                    <span className="px-2.5 text-sm tabular-nums">{qty}</span>
                                    <button
                                      type="button"
                                      aria-label={`Increase ${product.name}`}
                                      disabled={qty >= product.stock}
                                      onClick={() => updateCartQty(product.id, qty + 1)}
                                      className="w-8 h-8 flex items-center justify-center hover:bg-surface-subtle disabled:opacity-40"
                                    >
                                      +
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right tabular-nums text-sm font-semibold">
                                  {formatINR(lineTotal)}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => removeFromCart(product.id)}
                                    className="text-xs font-medium text-status-error-text hover:underline"
                                  >
                                    Remove
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Cards */}
                      <div className="md:hidden divide-y divide-border">
                        {cartDetails.map(({ product, qty, lineTotal }) => (
                          <div key={product.id} className="p-4 flex flex-col gap-2">
                            <div className="flex justify-between gap-2">
                              <span className="text-sm font-semibold text-on-surface">
                                {product.name}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${product.name}`}
                                onClick={() => removeFromCart(product.id)}
                                className="text-status-error-text p-1"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <div className="inline-flex items-center border border-border rounded-md">
                                <button
                                  type="button"
                                  onClick={() => updateCartQty(product.id, qty - 1)}
                                  className="w-9 h-9 flex items-center justify-center"
                                >
                                  −
                                </button>
                                <span className="px-3 text-sm tabular-nums">{qty}</span>
                                <button
                                  type="button"
                                  disabled={qty >= product.stock}
                                  onClick={() => updateCartQty(product.id, qty + 1)}
                                  className="w-9 h-9 flex items-center justify-center disabled:opacity-40"
                                >
                                  +
                                </button>
                              </div>
                              <span className="text-sm font-semibold text-on-surface tabular-nums">
                                {formatINR(lineTotal)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Customer Details Toggle: Retail vs Business (B2B) */}
                <div className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-on-surface">Customer Details</h2>
                    <div className="inline-flex p-1 rounded-lg bg-surface-subtle border border-border gap-1">
                      <button
                        type="button"
                        onClick={() => setCustomerType('retail')}
                        className={`min-h-[36px] px-3 rounded-md text-xs font-medium transition-colors ${
                          customerType === 'retail'
                            ? 'bg-primary text-on-primary'
                            : 'text-on-surface-muted hover:text-on-surface'
                        }`}
                      >
                        Retail
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomerType('business')}
                        className={`min-h-[36px] px-3 rounded-md text-xs font-medium transition-colors ${
                          customerType === 'business'
                            ? 'bg-primary text-on-primary'
                            : 'text-on-surface-muted hover:text-on-surface'
                        }`}
                      >
                        Business (B2B)
                      </button>
                    </div>
                  </div>

                  {customerType === 'retail' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-on-surface">Customer Name</span>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Full name"
                          className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-on-surface">Email</span>
                        <input
                          type="email"
                          required
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          placeholder="customer@email.com"
                          className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-on-surface">Business Name</span>
                        <input
                          type="text"
                          required
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          placeholder="Company Pvt Ltd"
                          className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-on-surface">GSTIN</span>
                        <input
                          type="text"
                          required
                          value={gstin}
                          onChange={(e) => setGstin(e.target.value.toUpperCase())}
                          placeholder="29AABCK1234F1Z5"
                          maxLength={15}
                          className="min-h-[44px] px-3 rounded-lg border border-border bg-surface font-mono text-[13px] uppercase"
                        />
                        <span className="text-xs text-on-surface-muted">
                          Format: 22AAAAA0000A1Z5
                        </span>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-on-surface">Contact Phone</span>
                        <input
                          type="text"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="+91 98450 11223"
                          className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-on-surface">Payment Terms</span>
                        <select
                          value={paymentTerms}
                          onChange={(e) => setPaymentTerms(e.target.value)}
                          className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
                        >
                          <option value="Due on receipt">Due on receipt</option>
                          <option value="Net 15">Net 15</option>
                          <option value="Net 30">Net 30</option>
                        </select>
                      </label>
                      <label className="md:col-span-2 flex flex-col gap-1">
                        <span className="text-xs font-medium text-on-surface">
                          Full Billing Address
                        </span>
                        <textarea
                          rows={2}
                          required
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Street, city, state, PIN code"
                          className="px-3 py-2 rounded-lg border border-border bg-surface text-sm"
                        />
                      </label>
                    </div>
                  )}

                  {role === 'admin' && (
                    <div className="pt-2 border-t border-border flex flex-wrap items-center gap-4">
                      <span className="text-xs font-medium text-on-surface">Payment Status:</span>
                      <label className="inline-flex items-center gap-1.5 text-sm">
                        <input
                          type="radio"
                          name="paymentStatus"
                          checked={paymentStatus === 'paid'}
                          onChange={() => setPaymentStatus('paid')}
                          className="text-primary"
                        />
                        Paid
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-sm">
                        <input
                          type="radio"
                          name="paymentStatus"
                          checked={paymentStatus === 'unpaid'}
                          onChange={() => setPaymentStatus('unpaid')}
                          className="text-primary"
                        />
                        Unpaid
                      </label>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Col: Order Summary */}
              <aside className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4">
                <h2 className="text-base font-semibold text-on-surface">Order Summary</h2>
                <div className="flex flex-col gap-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-on-surface-muted">Subtotal (ex-GST)</span>
                    <span className="tabular-nums text-on-surface">
                      {formatINR(gstInfo.subtotalExGst)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-muted">GST included ({gstRate}%)</span>
                    <span className="tabular-nums text-on-surface">
                      {formatINR(gstInfo.gstIncluded)}
                    </span>
                  </div>
                  <div className="pt-2.5 border-t border-border flex justify-between items-baseline">
                    <span className="text-base font-semibold text-on-surface">Grand Total</span>
                    <span className="text-xl font-bold text-on-surface tabular-nums">
                      {formatINR(grandTotal)}
                    </span>
                  </div>
                </div>

                {requiresApproval && cartDetails.length > 0 && (
                  <div className="rounded-lg bg-status-warning-bg border border-status-warning-text/20 p-3 flex items-start gap-2 text-status-warning-text">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="text-[13px]">
                      {grandTotal > threshold
                        ? `Orders above ${formatINR(threshold)} require Admin approval before stock is deducted and invoice is final.`
                        : 'Your order will be submitted to Admin for confirmation and stock reservation.'}
                    </p>
                  </div>
                )}

                {checkoutError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-status-error-bg border border-status-error-text/20 p-3 text-[13px] text-status-error-text"
                  >
                    {checkoutError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || cartDetails.length === 0}
                  className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Placing Order…' : 'Place Order'}
                </button>
              </aside>
            </form>
          )}
        </>
      )}
    </div>
  );
}
