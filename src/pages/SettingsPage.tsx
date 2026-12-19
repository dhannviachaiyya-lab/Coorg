import { FormEvent, useEffect, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { formatDateTime } from '../lib/format';
import { saveShopSettings, seedCoorgData } from '../lib/firestoreOps';
import { SHEET_TABS, SHEETS_SCOPES } from '../lib/sheetsSync';

export function SettingsPage() {
  const { appUser } = useAuth();
  const {
    settings,
    sheetsConnected,
    sheetsSyncing,
    sheetsError,
    connectSheets,
    disconnectSheets,
    syncSheetsNow,
  } = useData();

  const [shopName, setShopName] = useState(settings.shopName);
  const [gstRate, setGstRate] = useState(String(settings.gstRate));
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [ownerEmail, setOwnerEmail] = useState(settings.ownerEmail);
  const [ownerGstin, setOwnerGstin] = useState(settings.ownerGstin || '29AABCC8821K1Z4');
  const [approvalThreshold, setApprovalThreshold] = useState(String(settings.approvalThreshold));
  const [address, setAddress] = useState(settings.address);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    setShopName(settings.shopName);
    setGstRate(String(settings.gstRate));
    setOwnerName(settings.ownerName);
    setOwnerEmail(settings.ownerEmail);
    setOwnerGstin(settings.ownerGstin || '29AABCC8821K1Z4');
    setApprovalThreshold(String(settings.approvalThreshold));
    setAddress(settings.address);
  }, [settings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!appUser) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      await saveShopSettings(
        {
          ...settings,
          shopName,
          gstRate: Number(gstRate) || 18,
          ownerName,
          ownerEmail,
          ownerGstin,
          approvalThreshold: Number(approvalThreshold) || 50000,
          address,
        },
        appUser
      );
      setSaveMsg('Shop settings saved to Firestore.');
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    if (!appUser) return;
    setSeeding(true);
    setSeedMsg(null);
    try {
      const res = await seedCoorgData(appUser);
      setSeedMsg(res.message);
    } catch (err) {
      setSeedMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      <h1 className="text-2xl font-bold text-on-surface">Settings &amp; Sync</h1>

      {/* Section 1: Shop Configuration */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4"
      >
        <h2 className="text-base font-semibold text-on-surface">Shop Configuration</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Shop Name</span>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Default GST Rate %</span>
            <input
              type="number"
              required
              min={0}
              max={50}
              step="0.5"
              value={gstRate}
              onChange={(e) => setGstRate(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Owner Name</span>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Owner Email</span>
            <input
              type="email"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Shop GSTIN</span>
            <input
              type="text"
              value={ownerGstin}
              onChange={(e) => setOwnerGstin(e.target.value.toUpperCase())}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface font-mono text-[13px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Approval Threshold (₹)</span>
            <input
              type="number"
              required
              min={0}
              value={approvalThreshold}
              onChange={(e) => setApprovalThreshold(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm tabular-nums"
            />
          </label>
          <label className="md:col-span-2 flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Shop Address</span>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="px-3 py-2 rounded-lg border border-border bg-surface text-sm"
            />
          </label>
        </div>

        {saveMsg && (
          <p className="text-xs font-medium text-status-success-text">{saveMsg}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeed()}
              className="min-h-[40px] px-4 rounded-lg border border-border bg-surface text-on-surface hover:bg-surface-subtle text-xs font-semibold disabled:opacity-50"
            >
              {seeding ? 'Seeding…' : 'Seed Sample Data'}
            </button>
            {seedMsg && <span className="text-xs text-on-surface-muted">{seedMsg}</span>}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Section 2: Google Sheets & Drive Sync (Admin only) */}
      <section className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold text-on-surface">
            Google Sheets &amp; Drive Sync
          </h2>
          <p className="text-[13px] text-on-surface-muted">
            Spreadsheet: <strong className="text-on-surface">Coorg Data</strong>
          </p>
        </div>

        {sheetsError && (
          <div
            role="alert"
            className="rounded-lg bg-status-error-bg border border-status-error-text/20 p-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-status-error-text"
          >
            <span className="break-words min-w-0">{sheetsError}</span>
            <button
              type="button"
              onClick={() => void connectSheets()}
              className="min-h-[36px] px-3 rounded-lg bg-surface border border-status-error-text/30 text-status-error-text font-semibold text-xs shrink-0"
            >
              Reconnect
            </button>
          </div>
        )}

        {sheetsConnected ? (
          <div className="p-4 rounded-lg bg-surface-subtle border border-border flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-status-success-bg text-status-success-text text-xs font-medium">
                  Auto-sync active while app is open
                </span>
                {settings.spreadsheetId && (
                  <span className="font-mono text-xs text-on-surface-muted break-all">
                    ID: {settings.spreadsheetId}
                  </span>
                )}
              </div>
              <span className="text-[13px] text-on-surface-muted tabular-nums">
                Last synced: {settings.lastSyncedAt ? formatDateTime(settings.lastSyncedAt) : '—'}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() => void syncSheetsNow()}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${sheetsSyncing ? 'animate-spin' : ''}`} />
                <span>{sheetsSyncing ? 'Syncing…' : 'Sync now'}</span>
              </button>
              {settings.spreadsheetId && (
                <a
                  href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(settings.spreadsheetId)}/edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-lg bg-surface border border-border text-on-surface hover:bg-surface-subtle text-sm font-semibold"
                >
                  <span>Open Sheet</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={disconnectSheets}
                className="min-h-[44px] px-4 rounded-lg text-on-surface-muted hover:text-on-surface text-sm font-medium"
              >
                Disconnect session
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-surface-subtle border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <p className="text-[13px] text-on-surface-muted">
                Google asks permission with your own Google account. No API secrets or service keys are stored.
              </p>
              {settings.spreadsheetId && (
                <span className="font-mono text-xs text-on-surface-muted break-all">
                  Saved Sheet ID: {settings.spreadsheetId}
                  {settings.lastSyncedAt ? ` · Last synced: ${formatDateTime(settings.lastSyncedAt)}` : ''}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={sheetsSyncing}
              onClick={() => void connectSheets()}
              className="min-h-[44px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold shrink-0 disabled:opacity-50"
            >
              {sheetsSyncing ? 'Connecting…' : 'Connect Google Sheet'}
            </button>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-on-surface-muted">
            Synced Worksheet Tabs ({SHEET_TABS.length})
          </span>
          <div className="flex flex-wrap gap-1.5">
            {SHEET_TABS.map((tab) => (
              <span
                key={tab}
                className="px-2.5 py-1 rounded bg-surface-subtle border border-border font-mono text-xs text-on-surface"
              >
                {tab}
              </span>
            ))}
          </div>
        </div>

        <details className="text-[13px] text-on-surface-muted">
          <summary className="cursor-pointer text-xs font-semibold text-primary">
            Google permissions requested
          </summary>
          <ul className="mt-2 space-y-1 font-mono text-xs">
            {SHEETS_SCOPES.map((scope) => (
              <li key={scope}>{scope}</li>
            ))}
          </ul>
          <p className="mt-2">
            Strictly used to create and update your &quot;Coorg Data&quot; spreadsheet with the 7 tabs above (Users columns: Email, Name, Role, Status, Assigned_Region, Created_At).
          </p>
        </details>
      </section>
    </div>
  );
}
