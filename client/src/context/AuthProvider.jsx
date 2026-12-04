import { useState, useEffect, useCallback, useRef } from 'react';
import { api, setAuthEventListeners, setSessionHint } from '../api/client.js';
import { AuthContext } from './contexts.js';

// Stores the logged-in user and keeps session/role synced across tabs and refreshes
export function AuthProvider({ children }) {
  const [user, setUserState] = useState(null);
  const [ready, setReady] = useState(false);
  const lastSyncRef = useRef(0);

  const setUser = useCallback((nextUser) => {
    setSessionHint(Boolean(nextUser));
    setUserState(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    lastSyncRef.current = Date.now();
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.data);
      return res.data.data;
    } catch {
      setUser(null);
      return null;
    }
  }, [setUser]);

  // Listen to token refresh events triggered by the Axios response interceptor
  useEffect(() => {
    setAuthEventListeners({
      onSynced: (syncedUser) => setUser(syncedUser),
      onExpired: () => setUser(null)
    });
    return () => {
      setAuthEventListeners({ onSynced: null, onExpired: null });
    };
  }, [setUser]);

  // Check if the user already has a valid session cookie on initial page load
  useEffect(() => {
    let active = true;
    lastSyncRef.current = Date.now();
    api
      .get('/auth/me')
      .then((res) => {
        if (active) setUser(res.data.data);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [setUser]);

  // Re-sync role/status when returning to the browser tab (throttled to every 5s)
  useEffect(() => {
    if (!user) return;
    const onFocus = () => {
      if (Date.now() - lastSyncRef.current > 5000) refreshUser();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user, refreshUser]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
    }
  }, [setUser]);

  return (
    <AuthContext.Provider value={{ user, setUser, ready, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
