import { createContext, useContext } from 'react';
import type { AuthSession, Credentials } from '@/lib/api/client';

export const sessionKey = ['auth', 'session'] as const;

export interface AuthState {
  session: AuthSession | null;
  login: (credentials: Credentials) => Promise<void>;
  logout: () => Promise<void>;
  expired: boolean;
}
export const AuthContext = createContext<AuthState | null>(null);
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth requires AuthProvider');
  return auth;
}
