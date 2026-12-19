import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { AppUser, PRIMARY_ADMIN_EMAIL, UserRole } from '../types';
import { auth, db, handleFirestoreError, OperationType, testConnection } from '../lib/firebase';
import { logActivity } from '../lib/firestoreOps';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  appUser: AppUser | null;
  authReady: boolean;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function resolveUserProfile(fbUser: FirebaseUser): Promise<AppUser> {
  const emailLower = (fbUser.email || '').trim().toLowerCase();
  const isPrimaryAdmin =
    emailLower === PRIMARY_ADMIN_EMAIL && fbUser.emailVerified === true;

  const userRef = doc(db, 'Users', fbUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `Users/${fbUser.uid}`);
  }

  const nowIso = new Date().toISOString();

  if (snap.exists()) {
    const existing = snap.data() as AppUser;
    if (isPrimaryAdmin && (existing.role !== 'admin' || existing.status !== 'active')) {
      const updated: AppUser = {
        ...existing,
        role: 'admin',
        status: 'active',
        name: fbUser.displayName || existing.name || 'Dhannvi',
      };
      await updateDoc(userRef, {
        role: 'admin',
        status: 'active',
        name: updated.name,
      });
      await logActivity(emailLower, fbUser.uid, 'sign_in', 'Primary admin signed in');
      return updated;
    }
    await logActivity(emailLower, fbUser.uid, 'sign_in', `${existing.name || emailLower} signed in`);
    return existing;
  }

  // First sign-in for this user
  let role: UserRole = isPrimaryAdmin ? 'admin' : 'client';
  let assignedRegion = '';

  if (!isPrimaryAdmin && emailLower) {
    try {
      const preSnap = await getDoc(doc(db, 'preAuthorizedWorkers', emailLower));
      if (preSnap.exists()) {
        role = 'worker';
        assignedRegion = String(preSnap.data()?.assignedRegion || '').slice(0, 120);
      }
    } catch {
      // Non-admin may not have read access if rules restrict; safe fallback is 'client'
    }
  }

  const profile: AppUser = {
    uid: fbUser.uid,
    email: emailLower,
    name: (fbUser.displayName || emailLower.split('@')[0] || 'User').slice(0, 120),
    role,
    status: 'active',
    assignedRegion,
    createdAt: nowIso,
  };

  try {
    await setDoc(userRef, profile);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `Users/${fbUser.uid}`);
  }

  await logActivity(
    emailLower,
    fbUser.uid,
    'sign_in_first',
    `First sign-in assigned role '${role}'`
  );
  return profile;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setAppUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await resolveUserProfile(fbUser);
        setAppUser(profile);
        setAuthError(null);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : String(err));
        setAppUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      // Surface exact error message returned by Firebase
      setAuthError(err instanceof Error ? err.message : String(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setAppUser(null);
    setAuthError(null);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        appUser,
        authReady,
        authError,
        signingIn,
        signInWithGoogle,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
