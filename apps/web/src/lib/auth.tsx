import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, tokens } from './api';

/** citește numele din JWT (fără verificare – serverul validează la fiecare cerere) */
function userFromToken(t: string): AdminUser | null {
  try {
    const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return { id: p.sub, email: p.email, name: p.name };
  } catch {
    return null;
  }
}

interface AdminUser {
  id: number;
  email: string;
  name: string;
}

interface AuthState {
  user: AdminUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!tokens.admin) {
      setReady(true);
      return;
    }
    api
      .get<{ user: { sub: number; email: string; name: string } }>('/api/auth/me')
      .then((r) => setUser({ id: r.user.sub, email: r.user.email, name: r.user.name }))
      .catch((e) => {
        // doar un 401 înseamnă sesiune expirată; fără conexiune păstrăm token-ul
        if (e instanceof ApiError && e.status === 401) tokens.admin = null;
        else if (tokens.admin) setUser(userFromToken(tokens.admin));
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      tokens.admin = null;
      setUser(null);
    };
    window.addEventListener('stfbus:unauthorized', onUnauthorized);
    return () => window.removeEventListener('stfbus:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api.post<{ token: string; user: AdminUser }>('/api/auth/login', { email, password }, 'none');
    tokens.admin = r.token;
    setUser(r.user);
  }, []);

  const logout = useCallback(() => {
    tokens.admin = null;
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, ready, login, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider lipsește');
  return c;
}
