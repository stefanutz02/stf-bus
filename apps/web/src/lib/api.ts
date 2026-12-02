// Client REST minimal. Token-ul admin stă în localStorage; token-ul de kiosk separat.

const ADMIN_KEY = 'stfbus.admin.token';
const KIOSK_KEY = 'stfbus.kiosk.token';

export const tokens = {
  get admin() {
    return localStorage.getItem(ADMIN_KEY);
  },
  set admin(v: string | null) {
    if (v) localStorage.setItem(ADMIN_KEY, v);
    else localStorage.removeItem(ADMIN_KEY);
  },
  get kiosk() {
    return localStorage.getItem(KIOSK_KEY);
  },
  set kiosk(v: string | null) {
    if (v) localStorage.setItem(KIOSK_KEY, v);
    else localStorage.removeItem(KIOSK_KEY);
  },
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Auth = 'admin' | 'kiosk' | 'none';

async function request<T>(method: string, url: string, body?: unknown, auth: Auth = 'admin'): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const tok = auth === 'admin' ? tokens.admin : auth === 'kiosk' ? tokens.kiosk : null;
  if (tok) headers.authorization = `Bearer ${tok}`;
  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Fără conexiune la server.');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    if (res.status === 401 && auth === 'admin') window.dispatchEvent(new Event('stfbus:unauthorized'));
    throw new ApiError(res.status, data?.error ?? `Eroare ${res.status}`);
  }
  return data as T;
}

export const api = {
  get: <T>(url: string, auth: Auth = 'admin') => request<T>('GET', url, undefined, auth),
  post: <T>(url: string, body?: unknown, auth: Auth = 'admin') => request<T>('POST', url, body ?? {}, auth),
  put: <T>(url: string, body?: unknown, auth: Auth = 'admin') => request<T>('PUT', url, body ?? {}, auth),
  patch: <T>(url: string, body?: unknown, auth: Auth = 'admin') => request<T>('PATCH', url, body ?? {}, auth),
  del: <T>(url: string, auth: Auth = 'admin') => request<T>('DELETE', url, undefined, auth),
};
