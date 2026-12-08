const AUTH_STORAGE_KEY = 'medishop_rbac_session';

export function getStoredSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session) {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch (e) {
    console.error('Failed to persist session:', e);
  }
}

export function clearStoredSession() {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch (e) {
    console.error('Failed to clear session:', e);
  }
}

export function getDefaultPathForRole(role) {
  switch (role) {
    case 'customer':
      return '/search';
    case 'shop_owner':
      return '/partner/dashboard';
    case 'admin':
      return '/admin/compliance';
    default:
      return '/login';
  }
}

export async function apiFetch(url, options = {}) {
  const session = getStoredSession();
  const headers = new Headers(options.headers || {});

  if (session?.token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${session.token}`);
  }

  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { credentials: 'include', ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.redirectTo = data.redirectTo;
    throw err;
  }

  return data;
}
