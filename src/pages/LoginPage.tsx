import { Ban, Store } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { signInWithGoogle, authError, signingIn } = useAuth();

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 max-w-md w-full flex flex-col items-center text-center gap-5 shadow-sm">
        <div className="w-12 h-12 rounded-xl bg-primary text-on-primary flex items-center justify-center">
          <Store className="w-6 h-6" aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold text-on-surface">Coorg</h1>
          <p className="text-sm text-on-surface-muted">
            Sign in with your Google account to manage orders, GST invoices, stock, and store approvals.
          </p>
        </div>

        <button
          type="button"
          disabled={signingIn}
          onClick={() => void signInWithGoogle()}
          className="w-full min-h-[48px] px-5 rounded-xl bg-primary hover:bg-primary-dark text-on-primary font-semibold text-sm flex items-center justify-center gap-3 transition-colors disabled:opacity-60"
        >
          <span className="w-5 h-5 rounded-full bg-white text-primary flex items-center justify-center font-bold text-xs">
            G
          </span>
          <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
        </button>

        {authError && (
          <div
            role="alert"
            className="w-full rounded-lg bg-status-error-bg border border-status-error-text/20 px-4 py-3 text-xs text-status-error-text text-left break-words"
          >
            {authError}
          </div>
        )}
      </div>
    </div>
  );
}

export function DisabledAccountScreen() {
  const { appUser, signOutUser } = useAuth();

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 max-w-md w-full flex flex-col items-center text-center gap-4 shadow-sm">
        <div className="w-12 h-12 rounded-xl bg-status-error-bg text-status-error-text flex items-center justify-center">
          <Ban className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-on-surface">Account Disabled</h1>
        <p className="text-sm text-on-surface-muted">
          Access for <strong className="text-on-surface">{appUser?.email}</strong> has been disabled by an administrator. Contact the store owner to restore access.
        </p>
        <button
          type="button"
          onClick={() => void signOutUser()}
          className="min-h-[44px] px-5 rounded-lg bg-primary text-on-primary text-sm font-semibold"
        >
          Sign Out
        </button>
      </div>
    </div>
  );
}
