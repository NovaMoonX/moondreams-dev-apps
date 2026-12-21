import { getApp } from '@react-native-firebase/app';
import { getAuth, onAuthStateChanged, onIdTokenChanged, type User } from '@react-native-firebase/auth';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

type AuthState = {
  user: User | null;
  checking: boolean;
  /**
   * Reads the account again after a change that keeps the same person signed in (a way in added, a reload, an email
   * swap). React Native Firebase hands back a new User for those and onAuthStateChanged stays quiet, so a screen that
   * shows the ways in or the email calls this, or it keeps drawing the old account (review of #1642).
   */
  refresh: () => void;
};

const AuthContext = createContext<AuthState>({ user: null, checking: true, refresh: () => undefined });

/** Who is signed in. `checking` is true until Firebase has restored any earlier sign-in. */
export function useAuth(): AuthState {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    const auth = getAuth(getApp());
    const signedIn = onAuthStateChanged(auth, (next) => {
      setUser(next);
      setChecking(false);
    });
    // A new ID token also follows a way in being added, so this catches changes made outside the account screen.
    const tokens = onIdTokenChanged(auth, (next) => setUser(next));
    return () => {
      signedIn();
      tokens();
    };
  }, []);
  const refresh = useCallback(() => setUser(getAuth(getApp()).currentUser), []);
  const value = useMemo(() => ({ user, checking, refresh }), [user, checking, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
