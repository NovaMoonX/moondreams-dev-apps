import { getApp } from '@react-native-firebase/app';
import { getAuth, onAuthStateChanged, type User } from '@react-native-firebase/auth';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

type AuthState = { user: User | null; checking: boolean };

const AuthContext = createContext<AuthState>({ user: null, checking: true });

/** Who is signed in. `checking` is true until Firebase has restored any earlier sign-in. */
export function useAuth(): AuthState {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, checking: true });
  useEffect(() => onAuthStateChanged(getAuth(getApp()), (user) => setState({ user, checking: false })), []);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
