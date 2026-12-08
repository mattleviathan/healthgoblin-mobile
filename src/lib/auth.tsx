import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import * as Device from 'expo-device';

import { api, ApiError, loadSession, setServerUrl, setToken } from '@/lib/api';

export type User = { id: number; name: string; email: string };

type Credentials = { serverUrl: string; email: string; password: string; name?: string };

type AuthState = {
  /** undefined while the stored session is still loading. */
  user: User | null | undefined;
  signIn: (credentials: Credentials) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function useAuth() {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    (async () => {
      const { token } = await loadSession();
      if (!token) return setUser(null);

      try {
        setUser(await api<User>('/me'));
      } catch (error) {
        // Only an explicit rejection ends the session; being offline shouldn't.
        if (error instanceof ApiError && error.status === 401) {
          await setToken(null);
          setUser(null);
        } else {
          setUser({ id: 0, name: '', email: '' });
        }
      }
    })();
  }, []);

  const signIn = async ({ serverUrl, email, password, name }: Credentials) => {
    await setServerUrl(serverUrl);
    const result = await api<{ token: string; user: User }>(name ? '/register' : '/login', {
      method: 'POST',
      body: {
        email,
        password,
        name,
        device_name: Device.modelName ?? 'Android',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    });
    await setToken(result.token);
    setUser(result.user);
  };

  const signOut = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    await setToken(null);
    setUser(null);
  };

  return <AuthContext value={{ user, signIn, signOut }}>{children}</AuthContext>;
}
