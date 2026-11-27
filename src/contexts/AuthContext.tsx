import { createContext, useContext, useEffect, useState } from 'react';
import {
  type User,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import { demoAllowed } from '../lib/config';
import { clearAccountCaches } from '../lib/accountCache';
import { localAuthEnabled, readLocalUser, signInLocal, signOutLocal } from '../lib/localAuth';

interface AuthContextType {
  currentUser: User | null;
  signup: (email: string, password: string, displayName?: string) => Promise<unknown>;
  login: (email: string, password: string, remember?: boolean) => Promise<unknown>;
  logout: () => Promise<void>;
  loading: boolean;
  unconfigured: boolean;
  demo: boolean;
  /** True when accounts are local to this machine (no Firebase project). */
  localAccounts: boolean;
}

const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  signup: async () => {},
  login: async () => {},
  logout: async () => {},
  loading: true,
  unconfigured: false,
  demo: false,
  localAccounts: false,
});

export function useAuth() {
  return useContext(AuthContext);
}

const DEMO_USER = {
  uid: 'demo-user',
  email: 'demo@nerv.local',
  displayName: 'Demo User',
} as unknown as User;

let lastUid: string | null = null;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  // No Firebase project: local single-machine accounts instead of a dead end.
  const local = localAuthEnabled();
  const unconfigured = false;

  async function signup(email: string, password: string, displayName?: string) {
    if (demoAllowed()) return { user: DEMO_USER };
    if (local) {
      const user = await signInLocal(email, displayName);
      lastUid = user.uid;
      setCurrentUser(user as unknown as User);
      return { user };
    }
    return createUserWithEmailAndPassword(auth, email, password);
  }

  async function login(email: string, password: string, remember = true) {
    if (demoAllowed()) {
      setCurrentUser(DEMO_USER);
      return { user: DEMO_USER };
    }
    if (local) {
      const user = await signInLocal(email);
      if (lastUid && lastUid !== user.uid) clearAccountCaches(lastUid);
      lastUid = user.uid;
      setCurrentUser(user as unknown as User);
      return { user };
    }
    await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
    return signInWithEmailAndPassword(auth, email, password);
  }

  async function logout() {
    const uid = currentUser?.uid ?? lastUid;
    try {
      if (local) signOutLocal();
      else if (!demoAllowed() && isFirebaseConfigured()) await signOut(auth);
    } finally {
      if (uid) clearAccountCaches(uid);
      lastUid = null;
      setCurrentUser(null);
    }
  }

  useEffect(() => {
    if (demoAllowed()) {
      setLoading(false);
      return;
    }
    if (local) {
      const user = readLocalUser();
      lastUid = user?.uid ?? null;
      setCurrentUser(user as unknown as User | null);
      setLoading(false);
      return;
    }
    if (!isFirebaseConfigured()) {
      setLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      // Account switch: drop the previous account's cached resume/session data.
      if (lastUid && user?.uid !== lastUid) clearAccountCaches(lastUid);
      lastUid = user?.uid ?? null;
      setCurrentUser(user);
      // Do NOT block rendering on Firestore profile fetch: profile loads
      // independently via the API layer (D02/D03). A slow/failed profile
      // must never hang auth bootstrap.
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const value = {
    currentUser: demoAllowed() && !currentUser ? null : currentUser,
    signup,
    login,
    logout,
    loading,
    unconfigured,
    demo: demoAllowed(),
    localAccounts: local,
  };

  return <AuthContext.Provider value={value}>{!loading && children}</AuthContext.Provider>;
}
