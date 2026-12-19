import { ReactNode, useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  CheckSquare,
  Download,
  Home,
  LayoutDashboard,
  LogOut,
  PackagePlus,
  QrCode,
  ReceiptText,
  Settings,
  ShoppingBag,
  Store,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { ROLE_DISPLAY_LABEL, UserRole } from '../types';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { ShareAppModal } from './ShareAppModal';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: typeof Home;
  roles: UserRole[];
  mobilePrimary?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', shortLabel: 'Home', icon: Home, roles: ['admin', 'worker', 'client'], mobilePrimary: true },
  { to: '/catalog', label: 'Catalog & Cart', shortLabel: 'Catalog', icon: ShoppingBag, roles: ['admin', 'worker', 'client'], mobilePrimary: true },
  { to: '/orders', label: 'Orders & Returns', shortLabel: 'Orders', icon: ReceiptText, roles: ['admin', 'worker', 'client'], mobilePrimary: true },
  { to: '/restock', label: 'Restock & Add Stock', shortLabel: 'Restock', icon: PackagePlus, roles: ['admin', 'worker'], mobilePrimary: true },
  { to: '/admin', label: 'Admin Dashboard', shortLabel: 'Admin', icon: LayoutDashboard, roles: ['admin'], mobilePrimary: true },
  { to: '/kpi', label: 'KPI Reports', shortLabel: 'KPI', icon: BarChart3, roles: ['admin'] },
  { to: '/approvals', label: 'Approvals Queue', shortLabel: 'Approvals', icon: CheckSquare, roles: ['admin'] },
  { to: '/users', label: 'Users Management', shortLabel: 'Users', icon: Users, roles: ['admin'] },
  { to: '/settings', label: 'Settings & Sync', shortLabel: 'Settings', icon: Settings, roles: ['admin'] },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { appUser, signOutUser } = useAuth();
  const { cart, approvals, settings } = useData();
  const online = useOnlineStatus();
  const { canPrompt, isInstalled, isIosSafari, promptInstall } = usePWAInstall();

  const [shareOpen, setShareOpen] = useState(false);
  const [iosTipOpen, setIosTipOpen] = useState(false);

  const role: UserRole = appUser?.role || 'client';
  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => item.roles.includes(role)),
    [role]
  );
  const mobileNav = useMemo(() => visibleNav.slice(0, 5), [visibleNav]);
  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'pending').length,
    [approvals]
  );
  const cartCount = useMemo(
    () => cart.reduce((s, i) => s + i.qty, 0),
    [cart]
  );

  const handleInstallClick = async () => {
    if (canPrompt) {
      await promptInstall();
    } else if (isIosSafari) {
      setIosTipOpen(true);
    } else {
      setIosTipOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col overflow-x-hidden">
      {/* Offline Banner */}
      {!online && (
        <div
          role="status"
          className="offline-banner no-print bg-status-warning-bg border-b border-status-warning-text/20 px-4 py-2 flex items-center justify-center gap-2 text-xs font-medium text-status-warning-text"
        >
          <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>You are offline. Changes sync once your connection returns.</span>
        </div>
      )}

      {/* Fixed TopBar */}
      <header className="app-topbar no-print sticky top-0 z-30 h-14 bg-surface border-b border-border px-3 md:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0">
            <Store className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-bold text-base text-on-surface truncate">
            {settings.shopName || 'Coorg'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            aria-label="Share App QR"
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg bg-surface border border-border text-on-surface hover:bg-surface-subtle text-xs font-medium"
          >
            <QrCode className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Share QR</span>
          </button>

          {!isInstalled && (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              aria-label="Install App"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg bg-primary-soft text-on-primary-soft hover:bg-primary hover:text-on-primary text-xs font-semibold transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Install App</span>
            </button>
          )}

          {appUser && (
            <div className="flex items-center gap-2 pl-1.5 sm:pl-2 border-l border-border">
              <div className="hidden md:flex flex-col items-end leading-tight min-w-0 max-w-[160px]">
                <span className="text-xs font-semibold text-on-surface truncate max-w-full">
                  {appUser.name}
                </span>
                <span className="text-[11px] font-medium text-primary">
                  {ROLE_DISPLAY_LABEL[appUser.role]}
                </span>
              </div>
              <span className="md:hidden inline-flex px-2 py-0.5 rounded-full bg-primary-soft text-on-primary-soft text-[11px] font-semibold">
                {ROLE_DISPLAY_LABEL[appUser.role]}
              </span>
              <button
                type="button"
                onClick={() => void signOutUser()}
                title="Sign out"
                aria-label="Sign out"
                className="w-9 h-9 rounded-lg border border-border text-on-surface-muted hover:text-status-error-text hover:bg-status-error-bg flex items-center justify-center transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-1 min-h-0 min-w-0">
        {/* Desktop/Tablet Fixed Left Navigation Rail (>=768px) */}
        <nav
          aria-label="Main navigation"
          className="app-rail no-print hidden md:flex flex-col w-60 shrink-0 bg-surface border-r border-border p-3 gap-1 sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto"
        >
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `min-h-[42px] px-3 rounded-lg flex items-center justify-between gap-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface hover:bg-surface-subtle'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.to === '/catalog' && cartCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] tabular-nums font-semibold ${
                          isActive
                            ? 'bg-surface text-primary'
                            : 'bg-primary-soft text-on-primary-soft'
                        }`}
                      >
                        {cartCount}
                      </span>
                    )}
                    {item.to === '/approvals' && pendingApprovals > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] tabular-nums font-semibold ${
                          isActive
                            ? 'bg-surface text-primary'
                            : 'bg-status-warning-bg text-status-warning-text'
                        }`}
                      >
                        {pendingApprovals}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Main Scrollable Content */}
        <main className="app-main flex-1 min-w-0 p-4 md:p-6 pb-24 md:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (<768px) */}
      <nav
        aria-label="Mobile navigation"
        className="app-bottom-nav no-print md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-surface border-t border-border flex items-stretch"
      >
        {mobileNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-w-0 relative ${
                  isActive ? 'text-primary' : 'text-on-surface-muted'
                }`
              }
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="truncate max-w-full px-1">{item.shortLabel}</span>
              {item.to === '/catalog' && cartCount > 0 && (
                <span className="absolute top-1.5 right-3 min-w-[16px] h-4 px-1 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <ShareAppModal open={shareOpen} onClose={() => setShareOpen(false)} />

      {iosTipOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Coorg App"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setIosTipOpen(false)}
        >
          <div
            className="bg-surface border border-border rounded-2xl p-6 max-w-sm w-full flex flex-col gap-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-on-surface">Install Coorg</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setIosTipOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-surface-subtle flex items-center justify-center text-on-surface-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIosSafari ? (
              <p className="text-[13px] text-on-surface-muted">
                On iPhone or iPad Safari, tap the <strong>Share</strong> button in the toolbar, then choose <strong>Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-[13px] text-on-surface-muted">
                Open your browser menu and select <strong>Install app</strong> or <strong>Add to Home screen</strong> to use Coorg standalone.
              </p>
            )}
            <button
              type="button"
              onClick={() => setIosTipOpen(false)}
              className="min-h-[42px] px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold self-end"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
