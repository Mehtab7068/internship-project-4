import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { X, Star, Eye } from 'lucide-react';
import { api } from '../api/client.js';
import { FALLBACK_IMAGE, formatPrice, onFallbackImage } from '../utils/format.js';
import { GalleryModal } from '../components/GalleryModal.jsx';

const AdminCharts = lazy(() => import('../components/AdminCharts.jsx'));
const ADMIN_TABS = ['Overview', 'Users', 'Properties', 'Enquiries', 'Audit log', 'Settings'];

export function AdminPage() {
  const [tab, setTab] = useState('Overview');
  const [data, setData] = useState(null);

  const [users, setUsers] = useState([]);
  const [usersMeta, setUsersMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [userFilters, setUserFilters] = useState({ search: '', role: '', status: '', page: 1 });
  const [userDetail, setUserDetail] = useState(null);

  const [properties, setProperties] = useState([]);
  const [propsMeta, setPropsMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [propFilters, setPropFilters] = useState({ search: '', status: '', page: 1 });
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [editingProperty, setEditingProperty] = useState(null);
  const [previewProperty, setPreviewProperty] = useState(null);

  const [enquiries, setEnquiries] = useState([]);
  const [enqMeta, setEnqMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [enqFilters, setEnqFilters] = useState({ search: '', status: '', page: 1 });

  const [auditLogs, setAuditLogs] = useState([]);
  const [auditMeta, setAuditMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [auditPage, setAuditPage] = useState(1);

  const [settingsForm, setSettingsForm] = useState({
    featuredLimit: '8',
    supportEmail: 'hello@homora.dev',
    supportPhone: '+91 80000 00000',
    maintenanceMode: false,
    categoriesText: '',
    amenitiesText: ''
  });
  const [settingsNotice, setSettingsNotice] = useState('');
  const [error, setError] = useState('');

  const loadDashboard = useCallback(() => {
    api.get('/admin/dashboard').then((r) => setData(r.data.data)).catch(() => {});
  }, []);

  const loadUsers = useCallback(() => {
    api
      .get('/admin/users', { params: userFilters })
      .then((r) => {
        setUsers(r.data.data || []);
        setUsersMeta(r.data.meta || { total: 0, page: 1, totalPages: 1 });
      })
      .catch(() => {});
  }, [userFilters]);

  const loadProperties = useCallback(() => {
    api
      .get('/admin/properties', { params: propFilters })
      .then((r) => {
        setProperties(r.data.data || []);
        setPropsMeta(r.data.meta || { total: 0, page: 1, totalPages: 1 });
      })
      .catch(() => {});
  }, [propFilters]);

  const loadEnquiries = useCallback(() => {
    api
      .get('/admin/enquiries', { params: enqFilters })
      .then((r) => {
        setEnquiries(r.data.data || []);
        setEnqMeta(r.data.meta || { total: 0, page: 1, totalPages: 1 });
      })
      .catch(() => {});
  }, [enqFilters]);

  const loadAuditLogs = useCallback(() => {
    api
      .get('/admin/audit-logs', { params: { page: auditPage } })
      .then((r) => {
        setAuditLogs(r.data.data || []);
        setAuditMeta(r.data.meta || { total: 0, page: 1, totalPages: 1 });
      })
      .catch(() => {});
  }, [auditPage]);

  const loadSettings = useCallback(() => {
    Promise.all([api.get('/admin/settings'), api.get('/admin/categories')])
      .then(([sRes, cRes]) => {
        const list = sRes.data.data || [];
        const byKey = Object.fromEntries(list.map((item) => [item.key, item.value]));
        const cats = cRes.data.data || {};
        setSettingsForm({
          featuredLimit: String(byKey.featuredLimit ?? 8),
          supportEmail: byKey.support?.email || 'hello@homora.dev',
          supportPhone: byKey.support?.phone || '+91 80000 00000',
          maintenanceMode: Boolean(byKey.maintenanceMode),
          categoriesText: (cats.categories || []).join(', '),
          amenitiesText: (cats.amenities || []).join(', ')
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadDashboard();
    loadSettings();
  }, [loadDashboard, loadSettings]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    loadProperties();
  }, [loadProperties]);

  useEffect(() => {
    loadEnquiries();
  }, [loadEnquiries]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  const activityChartData = useMemo(() => {
    if (!data?.charts) return [];
    const map = new Map();
    for (const r of data.charts.registrations || []) {
      map.set(r._id, { week: r._id, users: r.count, listings: 0 });
    }
    for (const s of data.charts.submissions || []) {
      const existing = map.get(s._id) || { week: s._id, users: 0, listings: 0 };
      existing.listings = s.count;
      map.set(s._id, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.week.localeCompare(b.week));
  }, [data]);

  const categoryChartData = useMemo(() => {
    return (data?.charts?.categoryDistribution || []).map((c) => ({
      category: c._id || 'other',
      count: c.count
    }));
  }, [data]);

  const updatePropertyStatus = async (id, status, reason) => {
    setError('');
    try {
      await api.patch(`/admin/properties/${id}/status`, status === 'rejected' ? { status, rejectionReason: reason } : { status });
      setRejectingId(null);
      setRejectionReason('');
      loadDashboard();
      loadProperties();
      loadAuditLogs();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update property status.');
    }
  };

  const toggleFeatured = async (p) => {
    setError('');
    try {
      await api.put(`/admin/properties/${p._id}`, { isFeatured: !p.isFeatured });
      loadProperties();
      loadDashboard();
      loadAuditLogs();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update featured status.');
    }
  };

  const saveEditedProperty = async (e) => {
    e.preventDefault();
    if (!editingProperty) return;
    setError('');
    try {
      await api.put(`/admin/properties/${editingProperty._id}`, {
        title: editingProperty.title,
        city: editingProperty.city,
        locality: editingProperty.locality,
        price: Number(editingProperty.price),
        isFeatured: Boolean(editingProperty.isFeatured)
      });
      setEditingProperty(null);
      loadProperties();
      loadDashboard();
      loadAuditLogs();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to save property changes.');
    }
  };

  const deleteProperty = async (id) => {
    setError('');
    try {
      await api.delete(`/admin/properties/${id}`);
      loadDashboard();
      loadProperties();
      loadAuditLogs();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to delete property.');
    }
  };

  const updateUser = async (id, patch) => {
    setError('');
    try {
      const r = await api.patch(`/admin/users/${id}`, patch);
      setUsers((prev) => prev.map((u) => (u._id === id ? r.data.data : u)));
      loadAuditLogs();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update user.');
    }
  };

  const inspectUser = async (id) => {
    setError('');
    try {
      const r = await api.get(`/admin/users/${id}`);
      setUserDetail(r.data.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load user details.');
    }
  };

  const updateEnquiryStatus = async (id, status) => {
    setError('');
    try {
      const r = await api.patch(`/admin/enquiries/${id}/status`, { status });
      setEnquiries((prev) => prev.map((e) => (e._id === id ? { ...e, status: r.data.data.status } : e)));
      loadAuditLogs();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update enquiry status.');
    }
  };

  const exportCsv = async () => {
    setError('');
    try {
      const res = await api.get('/admin/enquiries/export.csv', {
        params: { status: enqFilters.status || undefined, search: enqFilters.search || undefined },
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'enquiries.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to export enquiries CSV.');
    }
  };

  const saveSettings = async (e) => {
    e.preventDefault();
    setError('');
    setSettingsNotice('');
    const categories = settingsForm.categoriesText.split(',').map((s) => s.trim()).filter(Boolean);
    const amenities = settingsForm.amenitiesText.split(',').map((s) => s.trim()).filter(Boolean);
    try {
      await Promise.all([
        api.put('/admin/settings', {
          featuredLimit: Math.min(24, Math.max(1, Number(settingsForm.featuredLimit) || 8)),
          support: { email: settingsForm.supportEmail.trim(), phone: settingsForm.supportPhone.trim() },
          maintenanceMode: Boolean(settingsForm.maintenanceMode)
        }),
        api.put('/admin/categories', { categories, amenities })
      ]);
      setSettingsNotice('Settings saved.');
      loadAuditLogs();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to save settings.');
    }
  };

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Admin sections">
        <div className="wordmark">HOMORA</div>
        <p>Admin panel</p>
        {ADMIN_TABS.map((n) => (
          <button
            type="button"
            key={n}
            className={tab === n ? 'active' : ''}
            onClick={() => setTab(n)}
            style={{ display: 'block', width: '100%', textAlign: 'left', border: 0, background: 'none', color: 'white', padding: '12px 0' }}
          >
            {n}
          </button>
        ))}
      </aside>

      <div className="admin-content">
        <div className="admin-mobile-tabs">
          {ADMIN_TABS.map((n) => (
            <button type="button" key={n} className={'bhk-pill ' + (tab === n ? 'active' : '')} onClick={() => setTab(n)}>
              {n}
            </button>
          ))}
        </div>
        <h1 className="section-title">{tab}</h1>
        {error && (
          <p className="error-text" role="alert" style={{ marginBottom: 16 }}>
            {error}
          </p>
        )}

        {tab === 'Overview' && data && (
          <>
            <div className="stat-grid">
              {Object.entries(data.stats).map(([k, v]) => (
                <div className="stat-card" key={k}>
                  <div className="card-meta" style={{ textTransform: 'capitalize' }}>
                    {k}
                  </div>
                  <strong style={{ fontSize: 28 }}>{v}</strong>
                </div>
              ))}
            </div>
            <Suspense fallback={<p className="card-meta" style={{ marginTop: 24 }}>Loading charts…</p>}>
              <AdminCharts activityChartData={activityChartData} categoryChartData={categoryChartData} />
            </Suspense>
            <h2 style={{ marginTop: 32 }}>Recent submissions</h2>
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>City</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.recentProperties.map((p) => {
                  const previewImages = p.images?.length ? p.images : p.coverImage ? [{ url: p.coverImage }] : [];
                  return (
                    <tr key={p._id}>
                      <td>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                          <img className="admin-thumb" src={p.coverImage || p.images?.[0]?.url || FALLBACK_IMAGE} alt={p.title} onError={onFallbackImage} />
                          <div>
                            <div>{p.title}</div>
                            <div className="card-meta">{previewImages.length} photos</div>
                          </div>
                        </div>
                      </td>
                      <td>{p.city}</td>
                      <td>
                        <span className={`status-pill ${p.status}`}>{p.status}</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {previewImages.length > 0 && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewProperty({ title: p.title, images: previewImages })}>
                              <Eye size={14} /> Photos
                            </button>
                          )}
                          {p.status === 'pending' && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => updatePropertyStatus(p._id, 'approved')}>
                              Approve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <h2 style={{ marginTop: 32 }}>Recent users</h2>
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {(data.recentUsers || []).map((u) => (
                  <tr key={u._id}>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>{u.role}</td>
                    <td>{new Date(u.createdAt).toLocaleDateString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {tab === 'Users' && (
          <>
            <div className="admin-toolbar">
              <input
                className="field"
                aria-label="Search users"
                placeholder="Search name or email"
                value={userFilters.search}
                onChange={(e) => setUserFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
              />
              <select
                className="field"
                aria-label="Filter by role"
                value={userFilters.role}
                onChange={(e) => setUserFilters((f) => ({ ...f, role: e.target.value, page: 1 }))}
              >
                <option value="">All roles</option>
                <option value="user">user</option>
                <option value="owner">owner</option>
                <option value="admin">admin</option>
              </select>
              <select
                className="field"
                aria-label="Filter by status"
                value={userFilters.status}
                onChange={(e) => setUserFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u._id}>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>
                      <select
                        className="field"
                        aria-label={`Role for ${u.email}`}
                        style={{ height: 34, width: 'auto' }}
                        value={u.role}
                        onChange={(e) => updateUser(u._id, { role: e.target.value })}
                      >
                        <option value="user">user</option>
                        <option value="owner">owner</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td>
                      <span className={`status-pill ${u.isActive ? 'active' : 'suspended'}`}>{u.isActive ? 'Active' : 'Suspended'}</span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => inspectUser(u._id)}>
                          Details
                        </button>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => updateUser(u._id, { isActive: !u.isActive })}>
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pagination-bar">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={userFilters.page <= 1}
                onClick={() => setUserFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
              >
                Previous
              </button>
              <span className="card-meta">
                Page {usersMeta.page || 1} of {Math.max(1, usersMeta.totalPages || 1)}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={(usersMeta.page || 1) >= (usersMeta.totalPages || 1)}
                onClick={() => setUserFilters((f) => ({ ...f, page: f.page + 1 }))}
              >
                Next
              </button>
            </div>
          </>
        )}

        {tab === 'Properties' && (
          <>
            <div className="admin-toolbar">
              <input
                className="field"
                aria-label="Search properties"
                placeholder="Search title, city or locality"
                value={propFilters.search}
                onChange={(e) => setPropFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
              />
              <select
                className="field"
                aria-label="Filter property status"
                value={propFilters.status}
                onChange={(e) => setPropFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
              >
                <option value="">All statuses</option>
                <option value="pending">pending</option>
                <option value="approved">approved</option>
                <option value="rejected">rejected</option>
                <option value="inactive">inactive</option>
                <option value="sold">sold</option>
                <option value="rented">rented</option>
              </select>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Owner</th>
                  <th>City</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {properties.map((p) => {
                  const previewImages = p.images?.length ? p.images : p.coverImage ? [{ url: p.coverImage }] : [];
                  return (
                    <tr key={p._id}>
                      <td>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                          <img className="admin-thumb" src={p.coverImage || p.images?.[0]?.url || FALLBACK_IMAGE} alt={p.title} onError={onFallbackImage} />
                          <div>
                            <div>{p.title}</div>
                            <div className="card-meta">
                              {previewImages.length} photos{p.isFeatured ? ' · Featured' : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{p.owner?.name}</td>
                      <td>{p.city}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatPrice(p.price)}</td>
                      <td>
                        <span className={`status-pill ${p.status}`}>{p.status}</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                          {previewImages.length > 0 && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewProperty({ title: p.title, images: previewImages })}>
                              <Eye size={14} /> Photos ({previewImages.length})
                            </button>
                          )}
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => toggleFeatured(p)}>
                            <Star size={14} fill={p.isFeatured ? '#C6A77B' : 'none'} /> {p.isFeatured ? 'Unfeature' : 'Feature'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() =>
                              setEditingProperty({
                                _id: p._id,
                                title: p.title,
                                city: p.city,
                                locality: p.locality,
                                price: String(p.price),
                                isFeatured: Boolean(p.isFeatured)
                              })
                            }
                          >
                            Edit
                          </button>
                          {p.status === 'pending' && (
                            <>
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => updatePropertyStatus(p._id, 'approved')}>
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => {
                                  setRejectingId(p._id);
                                  setRejectionReason('');
                                }}
                              >
                                Reject
                              </button>
                            </>
                          )}
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => deleteProperty(p._id)}>
                            Delete
                          </button>
                        </div>
                        {rejectingId === p._id && (
                          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                            <input
                              className="field"
                              aria-label="Rejection reason"
                              style={{ height: 34 }}
                              placeholder="Rejection reason"
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                            />
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => updatePropertyStatus(p._id, 'rejected', rejectionReason)}>
                              Confirm
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setRejectingId(null)}>
                              Cancel
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="pagination-bar">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={propFilters.page <= 1}
                onClick={() => setPropFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
              >
                Previous
              </button>
              <span className="card-meta">
                Page {propsMeta.page || 1} of {Math.max(1, propsMeta.totalPages || 1)}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={(propsMeta.page || 1) >= (propsMeta.totalPages || 1)}
                onClick={() => setPropFilters((f) => ({ ...f, page: f.page + 1 }))}
              >
                Next
              </button>
            </div>
          </>
        )}

        {tab === 'Enquiries' && (
          <>
            <div className="admin-toolbar">
              <input
                className="field"
                aria-label="Search enquiries"
                placeholder="Search reference, sender or message"
                value={enqFilters.search}
                onChange={(e) => setEnqFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
              />
              <select
                className="field"
                aria-label="Filter enquiry status"
                value={enqFilters.status}
                onChange={(e) => setEnqFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
              >
                <option value="">All statuses</option>
                <option value="new">new</option>
                <option value="contacted">contacted</option>
                <option value="resolved">resolved</option>
              </select>
              <button type="button" className="btn btn-outline btn-sm" onClick={exportCsv}>
                Export CSV
              </button>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Property</th>
                  <th>Sender</th>
                  <th>Message</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {enquiries.map((e) => (
                  <tr key={e._id}>
                    <td>{e.reference}</td>
                    <td>{e.property?.title || 'Unavailable'}</td>
                    <td>
                      <div>{e.name}</div>
                      <div className="card-meta">{e.email}</div>
                    </td>
                    <td>{e.message}</td>
                    <td>
                      <select
                        className="field"
                        aria-label={`Status for ${e.reference}`}
                        style={{ height: 34, width: 'auto' }}
                        value={e.status}
                        onChange={(ev) => updateEnquiryStatus(e._id, ev.target.value)}
                      >
                        <option value="new">new</option>
                        <option value="contacted">contacted</option>
                        <option value="resolved">resolved</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pagination-bar">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={enqFilters.page <= 1}
                onClick={() => setEnqFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
              >
                Previous
              </button>
              <span className="card-meta">
                Page {enqMeta.page || 1} of {Math.max(1, enqMeta.totalPages || 1)}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={(enqMeta.page || 1) >= (enqMeta.totalPages || 1)}
                onClick={() => setEnqFilters((f) => ({ ...f, page: f.page + 1 }))}
              >
                Next
              </button>
            </div>
          </>
        )}

        {tab === 'Audit log' && (
          <>
            <table className="table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log._id}>
                    <td>{new Date(log.createdAt).toLocaleString('en-IN')}</td>
                    <td>{log.actor?.name || log.actor?.email || 'System'}</td>
                    <td>{log.action}</td>
                    <td>
                      {log.targetType} {log.targetId ? String(log.targetId) : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pagination-bar">
              <button type="button" className="btn btn-outline btn-sm" disabled={auditPage <= 1} onClick={() => setAuditPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <span className="card-meta">
                Page {auditMeta.page || 1} of {Math.max(1, auditMeta.totalPages || 1)}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={(auditMeta.page || 1) >= (auditMeta.totalPages || 1)}
                onClick={() => setAuditPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}

        {tab === 'Settings' && (
          <form className="auth-card" style={{ width: 'min(640px, 100%)' }} onSubmit={saveSettings}>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <span className="card-meta">Featured listings limit</span>
              <input
                className="field"
                type="number"
                min="1"
                max="24"
                value={settingsForm.featuredLimit}
                onChange={(e) => setSettingsForm((s) => ({ ...s, featuredLimit: e.target.value }))}
              />
            </label>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <span className="card-meta">Support email</span>
              <input
                className="field"
                type="email"
                value={settingsForm.supportEmail}
                onChange={(e) => setSettingsForm((s) => ({ ...s, supportEmail: e.target.value }))}
              />
            </label>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <span className="card-meta">Support phone</span>
              <input
                className="field"
                value={settingsForm.supportPhone}
                onChange={(e) => setSettingsForm((s) => ({ ...s, supportPhone: e.target.value }))}
              />
            </label>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <span className="card-meta">Categories (comma-separated)</span>
              <input
                className="field"
                value={settingsForm.categoriesText}
                onChange={(e) => setSettingsForm((s) => ({ ...s, categoriesText: e.target.value }))}
              />
            </label>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <span className="card-meta">Amenities (comma-separated)</span>
              <textarea
                className="field"
                style={{ height: 80, paddingTop: 10 }}
                value={settingsForm.amenitiesText}
                onChange={(e) => setSettingsForm((s) => ({ ...s, amenitiesText: e.target.value }))}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <input
                type="checkbox"
                checked={settingsForm.maintenanceMode}
                onChange={(e) => setSettingsForm((s) => ({ ...s, maintenanceMode: e.target.checked }))}
              />
              Maintenance mode
            </label>
            {settingsNotice && <p className="success-text">{settingsNotice}</p>}
            <button type="submit" className="btn btn-primary">
              Save settings
            </button>
          </form>
        )}
      </div>

      {previewProperty && <GalleryModal images={previewProperty.images} title={previewProperty.title} onClose={() => setPreviewProperty(null)} />}

      {userDetail && (
        <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="User details" onMouseDown={(e) => e.target === e.currentTarget && setUserDetail(null)}>
          <div className="modal-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>{userDetail.user.name}</h2>
              <button type="button" className="btn btn-outline btn-sm" aria-label="Close user details" onClick={() => setUserDetail(null)}>
                <X size={16} />
              </button>
            </div>
            <p className="card-meta">{userDetail.user.email}</p>
            <p>Phone: {userDetail.user.phone || 'Not set'}</p>
            <p>
              Role: <strong>{userDetail.user.role}</strong> · Status: <strong>{userDetail.user.isActive ? 'Active' : 'Suspended'}</strong>
            </p>
            <p>
              Listings: <strong>{userDetail.listingCount}</strong> · Enquiries sent: <strong>{userDetail.enquiryCount}</strong>
            </p>
            <p className="card-meta">Joined: {new Date(userDetail.user.createdAt).toLocaleString('en-IN')}</p>
          </div>
        </div>
      )}

      {editingProperty && (
        <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Edit property" onMouseDown={(e) => e.target === e.currentTarget && setEditingProperty(null)}>
          <form className="modal-card" onSubmit={saveEditedProperty}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0 }}>Edit listing</h2>
              <button type="button" className="btn btn-outline btn-sm" aria-label="Close editor" onClick={() => setEditingProperty(null)}>
                <X size={16} />
              </button>
            </div>
            <input
              className="field"
              aria-label="Property title"
              value={editingProperty.title}
              onChange={(e) => setEditingProperty((p) => ({ ...p, title: e.target.value }))}
              required
            />
            <input
              className="field"
              aria-label="City"
              style={{ marginTop: 8 }}
              value={editingProperty.city}
              onChange={(e) => setEditingProperty((p) => ({ ...p, city: e.target.value }))}
              required
            />
            <input
              className="field"
              aria-label="Locality"
              style={{ marginTop: 8 }}
              value={editingProperty.locality}
              onChange={(e) => setEditingProperty((p) => ({ ...p, locality: e.target.value }))}
              required
            />
            <input
              className="field"
              aria-label="Price"
              type="number"
              min="1"
              style={{ marginTop: 8 }}
              value={editingProperty.price}
              onChange={(e) => setEditingProperty((p) => ({ ...p, price: e.target.value }))}
              required
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
              <input
                type="checkbox"
                checked={editingProperty.isFeatured}
                onChange={(e) => setEditingProperty((p) => ({ ...p, isFeatured: e.target.checked }))}
              />
              Featured property
            </label>
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button type="submit" className="btn btn-primary">
                Save changes
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setEditingProperty(null)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
