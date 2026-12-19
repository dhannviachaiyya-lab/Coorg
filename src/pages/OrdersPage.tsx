import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Order, RETURN_REASONS, ReturnReason } from '../types';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { formatINR, formatShortDate } from '../lib/format';
import { processReturnTransaction } from '../lib/firestoreOps';

function statusBadge(status: Order['status']) {
  switch (status) {
    case 'approved':
      return { cls: 'bg-status-success-bg text-status-success-text', label: 'Approved' };
    case 'pending_approval':
      return { cls: 'bg-status-warning-bg text-status-warning-text', label: 'Pending approval' };
    case 'rejected':
      return { cls: 'bg-status-error-bg text-status-error-text', label: 'Rejected' };
    case 'returned':
      return { cls: 'bg-status-info-bg text-status-info-text', label: 'Returned' };
  }
}

export function OrdersPage() {
  const { appUser } = useAuth();
  const { orders, creditNotes } = useData();
  const navigate = useNavigate();

  const isAdmin = appUser?.role === 'admin';
  const [viewMode, setViewMode] = useState<'orders' | 'returns'>('orders');
  const [statusFilter, setStatusFilter] = useState<'all' | Order['status']>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [showReturnPanel, setShowReturnPanel] = useState(false);
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState<ReturnReason>('Defective hardware');
  // Auto-default OFF for Defective hardware / Damaged packaging
  const [restockChecked, setRestockChecked] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);
  const [returnSuccess, setReturnSuccess] = useState<string | null>(null);
  const [processingReturn, setProcessingReturn] = useState(false);

  const filteredOrders = useMemo(() => {
    return statusFilter === 'all' ? orders : orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const selectedOrder = useMemo(() => {
    return filteredOrders.find((o) => o.id === selectedOrderId) || filteredOrders[0] || null;
  }, [filteredOrders, selectedOrderId]);

  const embeddedCreditNotes = useMemo(() => {
    if (!selectedOrder) return [];
    return creditNotes.filter(
      (cn) => cn.orderId === selectedOrder.id || cn.invoiceNo === selectedOrder.invoiceNo
    );
  }, [creditNotes, selectedOrder]);

  const openReturnFor = (order: Order) => {
    const initial: Record<string, number> = {};
    for (const line of order.lines) {
      const returned = order.returnedQtyByProduct?.[line.productId] || 0;
      const maxRet = Math.max(0, line.qty - returned);
      initial[line.productId] = maxRet > 0 ? 1 : 0;
    }
    setReturnQuantities(initial);
    setReturnReason('Defective hardware');
    setRestockChecked(false);
    setReturnError(null);
    setReturnSuccess(null);
    setShowReturnPanel(true);
  };

  const handleReasonChange = (nextReason: ReturnReason) => {
    setReturnReason(nextReason);
    if (nextReason === 'Defective hardware' || nextReason === 'Damaged packaging') {
      setRestockChecked(false);
    } else {
      setRestockChecked(true);
    }
  };

  const creditAmount = useMemo(() => {
    if (!selectedOrder) return 0;
    return selectedOrder.lines.reduce((sum, line) => {
      const q = returnQuantities[line.productId] || 0;
      return sum + q * line.unitPrice;
    }, 0);
  }, [selectedOrder, returnQuantities]);

  const handleSubmitReturn = async () => {
    if (!selectedOrder || !appUser) return;
    setReturnError(null);
    setReturnSuccess(null);
    setProcessingReturn(true);
    try {
      const selectedLines = selectedOrder.lines.map((line) => ({
        productId: line.productId,
        qty: returnQuantities[line.productId] || 0,
      }));
      const cn = await processReturnTransaction({
        order: selectedOrder,
        selectedLines,
        reason: returnReason,
        restocked: restockChecked,
        actor: appUser,
      });
      setReturnSuccess(
        `Credit note ${cn.id} issued for ${formatINR(cn.amount)}.${restockChecked ? ' Stock restored.' : ''}`
      );
      setShowReturnPanel(false);
    } catch (err) {
      setReturnError(err instanceof Error ? err.message : String(err));
    } finally {
      setProcessingReturn(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      {/* Header & Orders / Returns Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-on-surface">Orders &amp; Returns</h1>
        <div className="inline-flex p-1 rounded-lg bg-surface border border-border gap-1">
          <button
            type="button"
            onClick={() => setViewMode('orders')}
            className={`min-h-[38px] px-4 rounded-md text-xs font-medium whitespace-nowrap ${
              viewMode === 'orders'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Orders
          </button>
          <button
            type="button"
            onClick={() => setViewMode('returns')}
            className={`min-h-[38px] px-4 rounded-md text-xs font-medium whitespace-nowrap ${
              viewMode === 'returns'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Returns Ledger ({creditNotes.length})
          </button>
        </div>
      </div>

      {viewMode === 'orders' ? (
        <>
          {/* Status Filter Chips */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending_approval', label: 'Pending Approval' },
                { id: 'approved', label: 'Approved' },
                { id: 'rejected', label: 'Rejected' },
                { id: 'returned', label: 'Returned' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`min-h-[38px] px-4 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  statusFilter === chip.id
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface border border-border text-on-surface hover:bg-surface-subtle'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {returnSuccess && (
            <div className="rounded-lg bg-status-success-bg border border-status-success-text/20 px-4 py-3 text-sm text-status-success-text font-medium">
              {returnSuccess}
            </div>
          )}

          {/* Orders Table (>=768px) & Cards (<768px) */}
          <section className="bg-surface border border-border rounded-xl overflow-hidden">
            {filteredOrders.length === 0 ? (
              <div className="p-8 text-center text-sm text-on-surface-muted">
                No orders found for this filter.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-subtle border-b border-border">
                      <tr>
                        <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                          Invoice No
                        </th>
                        <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                          Customer
                        </th>
                        <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                          Type
                        </th>
                        <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                          Date
                        </th>
                        <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">
                          Total (₹)
                        </th>
                        <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                          Payment
                        </th>
                        <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                          Order Status
                        </th>
                        <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredOrders.map((order) => {
                        const badge = statusBadge(order.status);
                        const isSelected = selectedOrder?.id === order.id;
                        return (
                          <tr
                            key={order.id}
                            className={isSelected ? 'bg-primary-soft/45' : 'hover:bg-surface-subtle/60'}
                          >
                            <td className="px-4 py-3 font-mono text-[13px] font-medium text-primary whitespace-nowrap">
                              {order.invoiceNo}
                            </td>
                            <td className="px-4 py-3 text-sm text-on-surface">
                              {order.customerName || order.customerId}
                            </td>
                            <td className="px-4 py-3 text-[13px] text-on-surface-muted">
                              {order.customerType === 'business' ? 'Business' : 'Retail'}
                            </td>
                            <td className="px-4 py-3 text-[13px] text-on-surface-muted tabular-nums whitespace-nowrap">
                              {formatShortDate(order.createdAt)}
                            </td>
                            <td className="px-4 py-3 text-right text-sm font-semibold text-on-surface tabular-nums whitespace-nowrap">
                              {formatINR(order.total)}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${
                                  order.paymentStatus === 'paid'
                                    ? 'bg-status-success-bg text-status-success-text'
                                    : 'bg-status-warning-bg text-status-warning-text'
                                }`}
                              >
                                {order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedOrderId(order.id);
                                  setShowReturnPanel(false);
                                }}
                                className="text-xs font-semibold text-primary hover:underline"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-border">
                  {filteredOrders.map((order) => {
                    const badge = statusBadge(order.status);
                    return (
                      <button
                        key={order.id}
                        type="button"
                        onClick={() => {
                          setSelectedOrderId(order.id);
                          setShowReturnPanel(false);
                        }}
                        className={`w-full text-left p-4 flex flex-col gap-1.5 ${
                          selectedOrder?.id === order.id ? 'bg-primary-soft/40' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[13px] font-medium text-primary">
                            {order.invoiceNo}
                          </span>
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <span className="text-sm font-semibold text-on-surface">
                          {order.customerName || order.customerId} (
                          {order.customerType === 'business' ? 'Business' : 'Retail'})
                        </span>
                        <div className="flex items-center justify-between text-[13px] text-on-surface-muted tabular-nums">
                          <span>
                            {formatShortDate(order.createdAt)} ·{' '}
                            {order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                          </span>
                          <span className="text-sm font-semibold text-on-surface">
                            {formatINR(order.total)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          {/* Order Detail + Return Action Drawer/Panel */}
          {selectedOrder && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <section className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4 min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-border">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono text-base font-semibold text-primary">
                        {selectedOrder.invoiceNo}
                      </h2>
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${statusBadge(selectedOrder.status).cls}`}
                      >
                        {statusBadge(selectedOrder.status).label}
                      </span>
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          selectedOrder.paymentStatus === 'paid'
                            ? 'bg-status-success-bg text-status-success-text'
                            : 'bg-status-warning-bg text-status-warning-text'
                        }`}
                      >
                        {selectedOrder.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                      </span>
                    </div>
                    <p className="text-[13px] text-on-surface-muted mt-1">
                      {selectedOrder.customerName || selectedOrder.customerId} · Due:{' '}
                      {formatShortDate(selectedOrder.dueDate)} ({selectedOrder.paymentTerms})
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/invoice/${encodeURIComponent(selectedOrder.id)}`)}
                      className="min-h-[40px] px-3 rounded-lg border border-border bg-surface text-on-surface hover:bg-surface-subtle text-xs font-semibold"
                    >
                      View Invoice
                    </button>
                    {isAdmin &&
                      (selectedOrder.status === 'approved' ||
                        selectedOrder.status === 'returned') && (
                        <button
                          type="button"
                          onClick={() => openReturnFor(selectedOrder)}
                          className="min-h-[40px] px-3 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-xs font-semibold"
                        >
                          Return
                        </button>
                      )}
                  </div>
                </div>

                <div className="divide-y divide-border text-[13px]">
                  {selectedOrder.lines.map((line) => {
                    const alreadyReturned =
                      selectedOrder.returnedQtyByProduct?.[line.productId] || 0;
                    return (
                      <div key={line.productId} className="py-2.5 flex justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-on-surface truncate">
                            {line.name}
                          </p>
                          <p className="text-on-surface-muted tabular-nums">
                            Ordered: {line.qty} · Returned: {alreadyReturned} · Unit:{' '}
                            {formatINR(line.unitPrice)}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-on-surface tabular-nums whitespace-nowrap">
                          {formatINR(line.qty * line.unitPrice)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-border flex justify-between items-baseline">
                  <span className="text-base font-semibold text-on-surface">Order Total</span>
                  <span className="text-xl font-bold text-on-surface tabular-nums">
                    {formatINR(selectedOrder.total)}
                  </span>
                </div>

                <div className="rounded-lg bg-surface-subtle border border-border p-3 flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-on-surface">
                    Returns on this order
                  </span>
                  {embeddedCreditNotes.length === 0 ? (
                    <p className="text-[13px] text-on-surface-muted">
                      No credit notes issued yet on {selectedOrder.invoiceNo}.
                    </p>
                  ) : (
                    embeddedCreditNotes.map((cn) => (
                      <div key={cn.id} className="text-[13px] flex justify-between gap-2">
                        <span className="text-on-surface-muted">
                          {cn.id} · {cn.reason} ({cn.restocked ? 'Restocked' : 'Not restocked'})
                        </span>
                        <span className="font-semibold text-on-surface tabular-nums">
                          {formatINR(cn.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {isAdmin && showReturnPanel && (
                <section
                  aria-label="Return Action"
                  className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4 min-w-0"
                >
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <h2 className="text-base font-semibold text-on-surface">
                      Process Return ({selectedOrder.invoiceNo})
                    </h2>
                    <span className="inline-flex px-2.5 py-0.5 rounded-full bg-status-info-bg text-status-info-text text-xs font-medium">
                      Credit Note
                    </span>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {selectedOrder.lines.map((line) => {
                      const alreadyReturned =
                        selectedOrder.returnedQtyByProduct?.[line.productId] || 0;
                      const maxRet = Math.max(0, line.qty - alreadyReturned);
                      return (
                        <div
                          key={line.productId}
                          className="p-3 rounded-lg bg-surface-subtle border border-border flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-on-surface truncate">
                              {line.name}
                            </p>
                            <p className="text-[13px] text-on-surface-muted tabular-nums">
                              Max returnable: {maxRet}
                            </p>
                          </div>
                          <input
                            type="number"
                            min={0}
                            max={maxRet}
                            disabled={maxRet <= 0}
                            value={returnQuantities[line.productId] ?? 0}
                            onChange={(e) => {
                              const raw = parseInt(e.target.value, 10);
                              const clamped = Number.isNaN(raw)
                                ? 0
                                : Math.max(0, Math.min(maxRet, raw));
                              setReturnQuantities((prev) => ({
                                ...prev,
                                [line.productId]: clamped,
                              }));
                            }}
                            aria-label={`Return quantity for ${line.name}`}
                            className="w-20 min-h-[44px] rounded-lg border border-border bg-surface text-center tabular-nums text-sm font-semibold"
                          />
                        </div>
                      );
                    })}

                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-on-surface">Return Reason</span>
                      <select
                        value={returnReason}
                        onChange={(e) => handleReasonChange(e.target.value as ReturnReason)}
                        className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
                      >
                        {RETURN_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 rounded-lg border border-border cursor-pointer">
                      <span className="text-sm text-on-surface">Return to sellable stock</span>
                      <input
                        type="checkbox"
                        checked={restockChecked}
                        onChange={(e) => setRestockChecked(e.target.checked)}
                        className="w-5 h-5 rounded border-border text-primary"
                      />
                    </label>
                  </div>

                  <div className="p-3 rounded-lg bg-primary-soft flex items-center justify-between">
                    <span className="text-sm font-semibold text-on-primary-soft">
                      Credit Amount (₹)
                    </span>
                    <span className="text-xl font-bold text-on-primary-soft tabular-nums">
                      {formatINR(creditAmount)}
                    </span>
                  </div>

                  {returnError && (
                    <div
                      role="alert"
                      className="rounded-lg bg-status-error-bg p-3 text-[13px] text-status-error-text"
                    >
                      {returnError}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowReturnPanel(false)}
                      className="min-h-[44px] px-4 rounded-lg border border-border bg-surface text-on-surface text-sm font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={processingReturn || creditAmount <= 0}
                      onClick={() => void handleSubmitReturn()}
                      className="flex-1 min-h-[44px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold disabled:opacity-50"
                    >
                      {processingReturn ? 'Processing…' : 'Process Return & Issue Credit Note'}
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      ) : (
        /* RETURNS LEDGER */
        <section className="bg-surface border border-border rounded-xl overflow-hidden">
          {creditNotes.length === 0 ? (
            <div className="p-8 text-center text-sm text-on-surface-muted">
              No credit notes issued yet.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-subtle border-b border-border">
                    <tr>
                      <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                        Credit Note
                      </th>
                      <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                        Invoice No
                      </th>
                      <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                        Reason
                      </th>
                      <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                        Restocked
                      </th>
                      <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">
                        Date
                      </th>
                      <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-sm">
                    {creditNotes.map((cn) => (
                      <tr key={cn.id}>
                        <td className="px-4 py-3 font-mono text-[13px] text-primary">{cn.id}</td>
                        <td className="px-4 py-3 font-mono text-[13px]">{cn.invoiceNo}</td>
                        <td className="px-4 py-3">{cn.reason}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              cn.restocked
                                ? 'bg-status-success-bg text-status-success-text'
                                : 'bg-status-info-bg text-status-info-text'
                            }`}
                          >
                            {cn.restocked ? 'Yes' : 'No'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[13px] text-on-surface-muted tabular-nums">
                          {formatShortDate(cn.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatINR(cn.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-border">
                {creditNotes.map((cn) => (
                  <div key={cn.id} className="p-4 flex flex-col gap-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono text-[13px] font-medium text-primary">
                        {cn.id}
                      </span>
                      <span className="text-sm font-semibold tabular-nums">
                        {formatINR(cn.amount)}
                      </span>
                    </div>
                    <p className="text-[13px] text-on-surface">
                      {cn.invoiceNo} · {cn.reason}
                    </p>
                    <p className="text-xs text-on-surface-muted tabular-nums">
                      {formatShortDate(cn.createdAt)} · {cn.restocked ? 'Restocked' : 'Not restocked'}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
