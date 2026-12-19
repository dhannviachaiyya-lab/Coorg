import { useCallback, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { QrCode } from './QrCode';

export function ShareAppModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/` : 'https://coorg.app/';

  const handleReady = useCallback((c: HTMLCanvasElement | null) => {
    setCanvasEl(c);
  }, []);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback copy
      const input = document.createElement('input');
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (!canvasEl) return;
    const url = canvasEl.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'coorg-app-qr.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share Coorg App"
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-surface border border-border rounded-2xl p-6 max-w-sm w-full flex flex-col gap-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-on-surface">Share Coorg App</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-lg hover:bg-surface-subtle flex items-center justify-center text-on-surface-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-[13px] text-on-surface-muted">
          Scan this QR code with any phone camera to open and install Coorg.
        </p>

        <div className="self-center p-3 bg-white border border-border rounded-xl">
          <QrCode
            value={shareUrl}
            size={200}
            ariaLabel="Coorg app share QR code"
            onReadyCanvas={handleReady}
          />
        </div>

        <div className="bg-surface-subtle border border-border rounded-lg px-3 py-2 font-mono text-xs text-on-surface break-all">
          {shareUrl}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-surface border border-border text-on-surface hover:bg-surface-subtle text-sm font-medium"
          >
            {copied ? <Check className="w-4 h-4 text-status-success-text" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy link'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold"
          >
            <Download className="w-4 h-4" />
            <span>Download PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
