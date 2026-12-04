import { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../api/client.js';
import { useAuth } from './useAuth.js';

// Manages the logged-in user's saved property IDs with optimistic heart toggles
export function useFavorites() {
  const { user } = useAuth();
  const [favorites, setFavorites] = useState([]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    api
      .get('/favorites/ids')
      .then((res) => {
        if (!cancelled) setFavorites(res.data.data || []);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [user]);

  const activeFavorites = useMemo(() => (user ? favorites : []), [user, favorites]);

  const toggleFavorite = useCallback(
    async (property) => {
      const id = property._id;
      const alreadySaved = activeFavorites.includes(id);

      // Update heart immediately, then revert if the server request fails
      setFavorites((prev) => (alreadySaved ? prev.filter((x) => x !== id) : [...prev, id]));
      try {
        if (alreadySaved) await api.delete(`/favorites/${id}`);
        else await api.post(`/favorites/${id}`);
      } catch {
        setFavorites((prev) => (alreadySaved ? [...prev, id] : prev.filter((x) => x !== id)));
      }
    },
    [activeFavorites]
  );

  return { favorites: activeFavorites, toggleFavorite };
}
