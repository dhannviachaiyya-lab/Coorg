export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function computeDueDateISO(createdIso: string, paymentTerms: string): string {
  const d = new Date(createdIso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  const days = paymentTerms === 'Net 30' ? 30 : paymentTerms === 'Net 15' ? 15 : 0;
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function computeGstBreakdown(totalInclusive: number, gstRate = 18) {
  const safeTotal = Number.isFinite(totalInclusive) ? totalInclusive : 0;
  const safeRate = Number.isFinite(gstRate) && gstRate >= 0 ? gstRate : 18;
  const divisor = 1 + safeRate / 100;
  const subtotalExGst = safeTotal / divisor;
  const gstIncluded = safeTotal - subtotalExGst;
  const cgst = gstIncluded / 2;
  const sgst = gstIncluded / 2;
  return {
    subtotalExGst,
    gstIncluded,
    cgst,
    sgst,
    total: safeTotal,
  };
}

export function sanitizeImageUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    if (trimmed.startsWith('/')) return trimmed;
    return '';
  }
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: unknown[][]
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  return `${prefix}-${stamp}${rand}`;
}
