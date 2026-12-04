import axios from 'axios';

// Central Axios instance with HttpOnly cookies, CSRF header protection, and auto token refresh
const SESSION_HINT_KEY = 'homora_has_session';
const AUTH_NO_RETRY_PATHS = [
  '/auth/refresh',
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/logout'
];

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true
});

let authEventListeners = { onSynced: null, onExpired: null };
let csrfPromise = null;
let refreshPromise = null;

export function setAuthEventListeners(listeners) {
  authEventListeners = listeners;
}

export function getSessionHint() {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSessionHint(active) {
  try {
    if (active) window.localStorage.setItem(SESSION_HINT_KEY, '1');
    else window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Ignore storage failures in private browsing modes
  }
}

function readCookie(name) {
  const prefix = `${name}=`;
  const entry = document.cookie.split('; ').find((v) => v.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : '';
}

async function ensureCsrfToken() {
  const existing = readCookie('homora_csrf');
  if (existing) return existing;

  if (!csrfPromise) {
    csrfPromise = api
      .get('/auth/csrf')
      .then((res) => res.data?.data?.csrfToken || readCookie('homora_csrf'))
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

// Automatically attach the X-CSRF-Token header on state-changing requests
api.interceptors.request.use(async (config) => {
  if (['post', 'put', 'patch', 'delete'].includes(config.method?.toLowerCase())) {
    const token = await ensureCsrfToken();
    if (token) config.headers['X-CSRF-Token'] = token;
  }
  return config;
});

// Automatically refresh expired access cookies once and retry the failed request
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    const url = config?.url || '';
    const skipRefresh =
      !config ||
      config._retry ||
      AUTH_NO_RETRY_PATHS.some((path) => url.includes(path)) ||
      (url.includes('/auth/me') && !getSessionHint());

    if (error.response?.status === 401 && !skipRefresh) {
      config._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = api
            .post('/auth/refresh')
            .then((refreshRes) => {
              if (refreshRes.data?.data) authEventListeners.onSynced?.(refreshRes.data.data);
              return refreshRes;
            })
            .catch((refreshErr) => {
              setSessionHint(false);
              authEventListeners.onExpired?.();
              throw refreshErr;
            })
            .finally(() => {
              refreshPromise = null;
            });
        }
        await refreshPromise;
        return api(config);
      } catch {
        // Let the original 401 reject cleanly if refresh failed
      }
    }

    return Promise.reject(error);
  }
);
