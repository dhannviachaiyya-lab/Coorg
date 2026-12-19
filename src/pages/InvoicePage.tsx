import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer, Store } from 'lucide-react';
import { useData } from '../context/DataContext';
import { computeGstBreakdown, formatINR, formatShortDate } from '../lib/format';
import { QrCode } from '../components/QrCode';

export function InvoicePage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { orders, settings } = useData();

  const order = orders.find((o) => o.id === orderId) || orders[0];
  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://coorg.app';

  if (!order) {
    return (
      <div className="bg-surface border border-border rounded-xl p-8 text-center flex flex-col items-center gap-3">
        <p className="text-sm text-on-surface-muted">Order invoice not found.</p>
        <button
          type="button"
          onClick={() => navigate('/orders')}
          className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold"
        >
          Back to Orders
        </button>
      </div>
    );
  }

  const isBusiness = order.customerType === 'business';
  const docTitle = isBusiness ? 'Tax Invoice' : 'Receipt';
  const gstRate = settings.gstRate ?? 18;
  const gst = computeGstBreakdown(order.total, gstRate);
  const halfRate = gstRate / 2;

  return (
    <div className="flex flex-col gap-4">
      {/* Top Action Bar (hidden when printing) */}
      <div className="no-print bg-surface border border-border rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/orders')}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-surface border border-border text-on-surface hover:bg-surface-subtle text-sm font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Order</span>
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold"
        >
          <Printer className="w-4 h-4" />
          <span>Print or Save as PDF</span>
        </button>
      </div>

      {/* A4 Paper-Styled Invoice Document */}
      <article className="invoice-paper relative bg-surface border border-border rounded-xl p-6 md:p-10 max-w-[840px] w-full mx-auto flex flex-col gap-6">
        {order.status === 'pending_approval' && (
          <div className="border border-status-warning-text/30 bg-status-warning-bg text-status-warning-text rounded-lg px-4 py-1.5 self-center text-xs font-semibold">
            Draft — Pending Admin Approval
          </div>
        )}

        <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-border">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" aria-hidden="true" />
              </div>
              <h1 className="text-2xl font-bold text-on-surface">
                {settings.shopName || 'Coorg'}
              </h1>
            </div>
            <p className="text-[13px] text-on-surface-muted">{settings.address}</p>
            <p className="font-mono text-[13px] text-on-surface-muted">
              GSTIN: {settings.ownerGstin || '29AABCC8821K1Z4'}
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-1.5">
            <span className="text-xl font-bold text-primary">{docTitle}</span>
            <span className="inline-flex px-2.5 py-0.5 rounded bg-primary-soft text-on-primary-soft font-mono text-[13px] font-medium">
              {order.invoiceNo}
            </span>
            <div className="flex flex-wrap gap-1.5 mt-1">
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  order.paymentStatus === 'paid'
                    ? 'bg-status-success-bg text-status-success-text'
                    : 'bg-status-warning-bg text-status-warning-text'
                }`}
              >
                {order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
              </span>
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  order.status === 'approved'
                    ? 'bg-status-success-bg text-status-success-text'
                    : order.status === 'pending_approval'
                      ? 'bg-status-warning-bg text-status-warning-text'
                      : 'bg-status-info-bg text-status-info-text'
                }`}
              >
                {order.status === 'approved'
                  ? 'Approved'
                  : order.status === 'pending_approval'
                    ? 'Pending Approval'
                    : order.status === 'returned'
                      ? 'Returned'
                      : 'Rejected'}
              </span>
            </div>
          </div>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-muted">
              {isBusiness ? 'Billed To (Business)' : 'Billed To (Retail)'}
            </span>
            <p className="text-base font-semibold text-on-surface">
              {order.customerName || order.customerId}
            </p>
            {isBusiness && order.customerGstin && (
              <p className="font-mono text-[13px] text-on-surface">
                GSTIN: {order.customerGstin}
              </p>
            )}
            {order.customerAddress && (
              <p className="text-[13px] text-on-surface-muted">{order.customerAddress}</p>
            )}
            <p className="text-[13px] text-on-surface-muted">
              {[order.customerEmail, order.customerPhone].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>

          <div className="bg-surface-subtle border border-border rounded-lg p-4 flex flex-col gap-1.5 text-[13px]">
            <div className="flex justify-between gap-2">
              <span className="text-on-surface-muted">Invoice Date</span>
              <span className="font-semibold text-on-surface tabular-nums">
                {formatShortDate(order.createdAt)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-on-surface-muted">Due Date</span>
              <span className="font-semibold text-on-surface tabular-nums">
                {formatShortDate(order.dueDate)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-on-surface-muted">Payment Terms</span>
              <span className="font-semibold text-on-surface">{order.paymentTerms}</span>
            </div>
          </div>
        </section>

        <section className="border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-subtle border-b border-border">
              <tr>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Item</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-center">
                  Qty
                </th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">
                  Unit Price (₹)
                </th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted text-right">
                  Line Total (₹)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {order.lines.map((line) => (
                <tr key={line.productId}>
                  <td className="px-4 py-3 text-on-surface">{line.name}</td>
                  <td className="px-4 py-3 text-center tabular-nums">{line.qty}</td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(line.unitPrice)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                    {formatINR(line.qty * line.unitPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="flex justify-end">
          <div className="w-full sm:w-80 bg-surface-subtle border border-border rounded-lg p-4 flex flex-col gap-1.5 text-[13px]">
            <div className="flex justify-between">
              <span className="text-on-surface-muted">Subtotal (ex-GST)</span>
              <span className="tabular-nums text-on-surface">
                {formatINR(gst.subtotalExGst, true)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-muted">CGST ({halfRate}%)</span>
              <span className="tabular-nums text-on-surface">{formatINR(gst.cgst, true)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-muted">SGST ({halfRate}%)</span>
              <span className="tabular-nums text-on-surface">{formatINR(gst.sgst, true)}</span>
            </div>
            <div className="pt-2.5 mt-1 border-t border-border flex justify-between items-baseline">
              <span className="text-base font-semibold text-on-surface">Grand Total</span>
              <span className="text-xl font-bold text-primary tabular-nums">
                {formatINR(order.total)}
              </span>
            </div>
          </div>
        </section>

        <footer className="pt-6 border-t border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-1.5 border border-border rounded-lg bg-white shrink-0">
              <QrCode value={appUrl} size={64} ariaLabel="Invoice verification QR code" />
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-xs font-semibold text-on-surface">
                Thank you for your business with {settings.shopName || 'Coorg'}.
              </p>
              <p className="text-[13px] text-on-surface-muted">
                Goods once sold are subject to our 7-day return &amp; inspection policy.
              </p>
            </div>
          </div>
        </footer>
      </article>
    </div>
  );
}
