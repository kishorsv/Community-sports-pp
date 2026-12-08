const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export function getAccessToken(): string | null {
  return localStorage.getItem('playora_access_token');
}

export function getRefreshToken(): string | null {
  return localStorage.getItem('playora_refresh_token');
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem('playora_access_token', access);
  localStorage.setItem('playora_refresh_token', refresh);
}

export function clearTokens() {
  localStorage.removeItem('playora_access_token');
  localStorage.removeItem('playora_refresh_token');
}

async function tryRefreshToken(): Promise<boolean> {
  const refresh = getRefreshToken();
  if (!refresh) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (!res.ok) {
      clearTokens();
      return false;
    }
    const data = await res.json();
    setTokens(data.access_token, data.refresh_token);
    return true;
  } catch {
    return false;
  }
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
  retry = true
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const token = getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && retry && getRefreshToken()) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      return apiFetch<T>(path, options, false);
    }
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errData = await res.json();
      if (typeof errData.detail === 'string') {
        message = errData.detail;
      } else if (Array.isArray(errData.detail)) {
        message = errData.detail.map((d: any) => d.msg).join(', ');
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  if (res.status === 204) return null as T;
  return res.json();
}
