import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { PropertyCard } from '../components/PropertyCard.jsx';

export function FavoritesPage() {
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 12, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/favorites', { params: { page } })
      .then((res) => {
        if (!active) return;
        setItems(res.data.data || []);
        setMeta(res.data.meta || { total: 0, page: 1, limit: 12, totalPages: 1 });
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error?.message || 'Unable to load saved properties.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page]);

  const removeFavorite = async (property) => {
    setItems((prev) => prev.filter((item) => item._id !== property._id));
    try {
      await api.delete('/favorites/' + property._id);
    } catch {
      setItems((prev) => [property, ...prev]);
    }
  };

  return (
    <div className="container section">
      <h1 className="section-title">Saved properties</h1>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading saved properties…</p>
      ) : items.length ? (
        <>
          <div className="grid-results">
            {items.map((p) => (
              <PropertyCard key={p._id} property={p} favorite onFavorite={removeFavorite} />
            ))}
          </div>
          {(meta.totalPages || 1) > 1 && (
            <div className="pagination-bar">
              <button type="button" className="btn btn-outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <span className="card-meta">
                Page {meta.page} of {meta.totalPages}
              </span>
              <button type="button" className="btn btn-outline" disabled={page >= (meta.totalPages || 1)} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      ) : (
        <p>You have no saved properties yet.</p>
      )}
    </div>
  );
}

export function EnquiriesPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/enquiries/my-enquiries')
      .then((res) => setItems(res.data.data || []))
      .catch((err) => setError(err.response?.data?.error?.message || 'Unable to load enquiries.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="container section">
      <h1 className="section-title">My enquiries</h1>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading enquiries…</p>
      ) : items.length ? (
        <table className="table">
          <thead>
            <tr>
              <th>Reference</th>
              <th>Property</th>
              <th>Message</th>
              <th>Status</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {items.map((e) => (
              <tr key={e._id}>
                <td>{e.reference}</td>
                <td>
                  {e.property?.status === 'approved' ? (
                    <Link to={`/properties/${e.property.slug || e.property._id}`} style={{ textDecoration: 'underline' }}>
                      {e.property.title}
                    </Link>
                  ) : (
                    e.property?.title || 'Unavailable'
                  )}
                </td>
                <td style={{ maxWidth: 320 }}>{e.message}</td>
                <td>
                  <span className={`status-pill ${e.status}`}>{e.status}</span>
                </td>
                <td>{new Date(e.createdAt).toLocaleDateString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>You have not sent any enquiries yet.</p>
      )}
    </div>
  );
}
