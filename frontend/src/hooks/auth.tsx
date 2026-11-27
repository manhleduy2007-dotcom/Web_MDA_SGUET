import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { get, post, tokenStore } from '../api/client';
import type { AuthUser } from '../api/types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  isAdmin: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [token, setToken] = useState(() => tokenStore.get());
  const hasToken = !!token;
  const { data, isLoading } = useQuery({
    queryKey: ['me', token],
    queryFn: () => get<AuthUser>('/auth/me'),
    enabled: hasToken,
    retry: false,
    staleTime: Infinity,
  });

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await post<{ accessToken: string; user: AuthUser }>('/auth/login', { username, password });
      tokenStore.set(res.accessToken);
      qc.clear();
      qc.setQueryData(['me', res.accessToken], res.user);
      setToken(res.accessToken);
    },
    [qc],
  );

  const logout = useCallback(() => {
    tokenStore.clear();
    setToken(null);
    qc.clear();
    window.location.assign('/login');
  }, [qc]);

  const user = hasToken ? (data ?? null) : null;
  const value = useMemo(
    () => ({ user, loading: hasToken && isLoading, isAdmin: user?.role === 'ADMIN', login, logout }),
    [user, hasToken, isLoading, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
