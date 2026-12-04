import { useState, useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Upload, Trash2, Star, Pencil } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.js';
import { AMENITY_OPTIONS, FALLBACK_IMAGE, formatPrice, onFallbackImage } from '../utils/format.js';

const INITIAL_LISTING_FORM = {
  title: '',
  listingType: 'sale',
  category: 'apartment',
  description: '',
  price: '',
  rentDeposit: '',
  city: '',
  locality: '',
  address: '',
  bedrooms: '',
  bathrooms: '',
  balconies: '',
  builtUpArea: '',
  carpetArea: '',
  parking: '',
  furnishing: 'unfurnished',
  availability: 'ready',
  images: [],
  coverImage: '',
  amenities: [],
  contactName: '',
  contactPhone: '',
  contactEmail: ''
};

function mapPropertyToForm(p) {
  const numStr = (val) => (val !== undefined && val !== null ? String(val) : '');
  return {
    title: p.title || '',
    listingType: p.listingType || 'sale',
    category: p.category || 'apartment',
    description: p.description || '',
    price: numStr(p.price),
    rentDeposit: numStr(p.rentDeposit),
    city: p.city || '',
    locality: p.locality || '',
    address: p.address || '',
    bedrooms: numStr(p.bedrooms),
    bathrooms: numStr(p.bathrooms),
    balconies: numStr(p.balconies),
    builtUpArea: numStr(p.builtUpArea),
    carpetArea: numStr(p.carpetArea),
    parking: numStr(p.parking),
    furnishing: p.furnishing || 'unfurnished',
    availability: p.availability || 'ready',
    images: Array.isArray(p.images) ? p.images : [],
    coverImage: p.coverImage || p.images?.[0]?.url || '',
    amenities: Array.isArray(p.amenities) ? p.amenities : [],
    contactName: p.contactName || '',
    contactPhone: p.contactPhone || '',
    contactEmail: p.contactEmail || ''
  };
}

export function OwnerDashboard() {
  const [properties, setProperties] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/properties/owner/my-properties'), api.get('/enquiries/received')])
      .then(([propsRes, enqRes]) => {
        if (!active) return;
        setProperties(propsRes.data.data || []);
        setEnquiries(enqRes.data.data || []);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error?.message || 'Unable to load owner workspace.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateAvailability = async (propertyId, status) => {
    setError('');
    try {
      const res = await api.patch(`/properties/${propertyId}/availability`, { status });
      setProperties((prev) => prev.map((p) => (p._id === propertyId ? res.data.data : p)));
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update listing status.');
    }
  };

  const deleteListing = async (propertyId) => {
    setError('');
    try {
      await api.delete(`/properties/${propertyId}`);
      setProperties((prev) => prev.filter((p) => p._id !== propertyId));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to delete listing.');
    }
  };

  const updateEnquiryStatus = async (enquiryId, status) => {
    setError('');
    try {
      const res = await api.patch(`/enquiries/${enquiryId}/status`, { status });
      setEnquiries((prev) => prev.map((e) => (e._id === enquiryId ? { ...e, status: res.data.data.status } : e)));
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update enquiry status.');
    }
  };

  const stats = [
    properties.length,
    properties.filter((p) => p.status === 'approved').length,
    properties.filter((p) => p.status === 'pending').length,
    enquiries.filter((e) => e.status === 'new').length
  ];

  return (
    <div className="container section">
      <h1 className="section-title">Owner dashboard</h1>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="stat-grid">
        {['Total listings', 'Approved', 'Pending', 'Unread enquiries'].map((label, i) => (
          <div className="stat-card" key={label}>
            <div className="card-meta">{label}</div>
            <strong style={{ fontSize: 28 }}>{stats[i]}</strong>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '32px 0 16px' }}>
        <h2>My listings</h2>
        <Link className="btn btn-primary" to="/owner/properties/new">
          Add property
        </Link>
      </div>

      {loading ? (
        <p>Loading listings…</p>
      ) : properties.length ? (
        <table className="table">
          <thead>
            <tr>
              <th>Property</th>
              <th>City</th>
              <th>Price</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {properties.map((p) => (
              <tr key={p._id}>
                <td>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <img className="admin-thumb" src={p.coverImage || p.images?.[0]?.url || FALLBACK_IMAGE} alt={p.title} onError={onFallbackImage} />
                    <div>
                      <div>{p.title}</div>
                      <div className="card-meta">
                        {p.images?.length || 0} photos · {p.views || 0} views
                      </div>
                      {p.status === 'rejected' && p.rejectionReason && (
                        <div className="error-text" style={{ marginTop: 4 }}>
                          Reason: {p.rejectionReason}
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                <td>{p.city}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatPrice(p.price)}</td>
                <td>
                  <span className={`status-pill ${p.status}`}>{p.status}</span>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Link className="btn btn-outline btn-sm" to={`/owner/properties/${p._id}/edit`}>
                      <Pencil size={13} />
                      {p.status === 'rejected' ? 'Edit & resubmit' : 'Edit'}
                    </Link>
                    {['approved', 'inactive', 'sold', 'rented'].includes(p.status) && (
                      <select
                        className="field"
                        aria-label={`Availability for ${p.title}`}
                        style={{ height: 34, width: 'auto' }}
                        value={p.status}
                        onChange={(e) => updateAvailability(p._id, e.target.value)}
                      >
                        <option value="approved">approved</option>
                        <option value="inactive">inactive</option>
                        <option value="sold">sold</option>
                        <option value="rented">rented</option>
                      </select>
                    )}
                    {confirmDeleteId === p._id ? (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => deleteListing(p._id)}>
                          Confirm
                        </button>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmDeleteId(null)}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmDeleteId(p._id)}>
                        Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="card-meta">You have not created any listings yet.</p>
      )}

      <h2 style={{ margin: '40px 0 16px' }}>Received enquiries</h2>
      {enquiries.length ? (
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
                  <div className="card-meta">
                    {e.email} · {e.phone}
                  </div>
                </td>
                <td>{e.message}</td>
                <td>
                  <select
                    className="field"
                    aria-label={`Status for enquiry ${e.reference}`}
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
      ) : (
        <p className="card-meta">No enquiries received yet.</p>
      )}
    </div>
  );
}

export function OwnerPropertyWizard({ propertyId = null }) {
  const isEdit = Boolean(propertyId);
  const { user } = useAuth();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(INITIAL_LISTING_FORM);
  const [loadingInitial, setLoadingInitial] = useState(isEdit);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const sessionUploadIdsRef = useRef(new Set());

  useEffect(() => {
    if (!propertyId) return;
    let active = true;

    api
      .get(`/properties/owner/${propertyId}`)
      .then((res) => {
        if (active && res.data?.data) setForm(mapPropertyToForm(res.data.data));
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error?.message || 'Unable to load property for editing.');
      })
      .finally(() => {
        if (active) setLoadingInitial(false);
      });

    return () => {
      active = false;
    };
  }, [propertyId]);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError('');
  };

  const validateStep = (current) => {
    let validationError = '';
    if (current === 1) {
      if (!form.title.trim()) validationError = 'Enter a property title.';
      else if (form.description.trim().length < 50) validationError = 'Description must be at least 50 characters.';
    } else if (current === 2) {
      if (!form.price || !Number.isFinite(Number(form.price)) || Number(form.price) <= 0) validationError = 'Enter a price greater than zero.';
      else if (form.listingType === 'rent' && form.rentDeposit !== '' && (!Number.isFinite(Number(form.rentDeposit)) || Number(form.rentDeposit) < 0)) {
        validationError = 'Security deposit must be a valid non-negative number.';
      } else if (!form.city.trim()) validationError = 'Enter the property city.';
      else if (!form.locality.trim()) validationError = 'Enter the property locality.';
    } else if (current === 3) {
      const invalidNumeric = ['bedrooms', 'bathrooms', 'balconies', 'builtUpArea', 'carpetArea', 'parking'].find(
        (key) => form[key] !== '' && (!Number.isFinite(Number(form[key])) || Number(form[key]) < 0)
      );
      if (invalidNumeric) validationError = 'Property dimensions and counts must be valid non-negative numbers.';
    } else if (current === 4 && uploading) {
      validationError = 'Please wait for image uploads to finish.';
    }
    setError(validationError);
    return !validationError;
  };

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (form.images.length + files.length > 12) {
      return setError('You can upload up to 12 photos per listing.');
    }
    const invalidType = files.find((f) => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type));
    if (invalidType) {
      return setError('Only JPEG, PNG, and WebP images are supported.');
    }
    const oversized = files.find((f) => f.size > 5 * 1024 * 1024);
    if (oversized) {
      return setError('Each photo must be 5 MB or smaller.');
    }

    const body = new FormData();
    files.forEach((file) => body.append('images', file));
    setUploading(true);
    setError('');
    try {
      const res = await api.post('/uploads/images', body);
      const uploaded = (res.data?.data || []).map((item, idx) => {
        if (item.publicId) sessionUploadIdsRef.current.add(item.publicId);
        return {
          ...item,
          alt: form.title.trim() || `Property photo ${form.images.length + idx + 1}`,
          order: form.images.length + idx
        };
      });
      setForm((prev) => {
        const nextImages = [...prev.images, ...uploaded];
        return {
          ...prev,
          images: nextImages,
          coverImage: prev.coverImage || nextImages[0]?.url || ''
        };
      });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to upload photos.');
    } finally {
      setUploading(false);
    }
  };

  const removeImage = async (img) => {
    setError('');
    if (img.publicId && sessionUploadIdsRef.current.has(img.publicId)) {
      try {
        await api.delete(`/uploads/images/${img.publicId}`);
        sessionUploadIdsRef.current.delete(img.publicId);
      } catch (err) {
        setError(err.response?.data?.error?.message || 'Unable to remove photo.');
        return;
      }
    }
    setForm((prev) => {
      const remaining = prev.images.filter((item) => item.url !== img.url).map((item, idx) => ({ ...item, order: idx }));
      const nextCover = prev.coverImage === img.url ? remaining[0]?.url || '' : prev.coverImage;
      return { ...prev, images: remaining, coverImage: nextCover };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (step < 5) {
      if (validateStep(step)) setStep((s) => s + 1);
      return;
    }
    for (const current of [1, 2, 3, 4]) {
      if (!validateStep(current)) {
        setStep(current);
        return;
      }
    }

    const clearValue = isEdit ? null : undefined;
    const numericOrClear = (val) => (val !== '' ? Number(val) : clearValue);
    const payload = {
      title: form.title.trim(),
      listingType: form.listingType,
      category: form.category,
      description: form.description.trim(),
      price: Number(form.price),
      rentDeposit: form.listingType === 'rent' ? numericOrClear(form.rentDeposit) : clearValue,
      city: form.city.trim(),
      locality: form.locality.trim(),
      address: form.address.trim() || (isEdit ? '' : undefined),
      bedrooms: numericOrClear(form.bedrooms),
      bathrooms: numericOrClear(form.bathrooms),
      balconies: numericOrClear(form.balconies),
      builtUpArea: numericOrClear(form.builtUpArea),
      carpetArea: numericOrClear(form.carpetArea),
      parking: numericOrClear(form.parking),
      furnishing: form.furnishing,
      availability: form.availability,
      images: form.images.map((img, order) => ({ ...img, order })),
      coverImage: form.coverImage || form.images[0]?.url || (isEdit ? '' : undefined),
      amenities: form.amenities,
      contactName: form.contactName.trim() || (isEdit ? '' : undefined),
      contactPhone: form.contactPhone.trim() || (isEdit ? '' : undefined),
      contactEmail: form.contactEmail.trim() || (isEdit ? '' : undefined)
    };

    setSubmitting(true);
    try {
      if (isEdit) {
        const res = await api.put(`/properties/${propertyId}`, payload);
        const nextStatus = res.data?.data?.status;
        setMessage(nextStatus === 'pending' ? 'Listing updated and submitted for review.' : 'Listing updated successfully.');
      } else {
        await api.post('/properties', payload);
        setMessage('Submitted for review. Listings are usually reviewed within one business day.');
      }
      sessionUploadIdsRef.current.clear();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to submit listing.');
    } finally {
      setSubmitting(false);
    }
  };

  const canViewDashboard = user?.role === 'owner' || user?.role === 'admin';

  if (loadingInitial) return <div className="container section">Loading property details…</div>;

  return (
    <div className="container section">
      <h1 className="section-title">{isEdit ? 'Edit property listing' : 'List a property'}</h1>
      {message ? (
        <div className="auth-card" style={{ width: '100%' }}>
          <h2>{message}</h2>
          {!canViewDashboard && <p className="card-meta">Once an administrator approves your first listing, your account will be upgraded to Owner.</p>}
          <div style={{ display: 'flex', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
            {canViewDashboard ? (
              <Link className="btn btn-primary" to="/owner/dashboard">
                Go to dashboard
              </Link>
            ) : (
              <Link className="btn btn-primary" to="/properties">
                Browse properties
              </Link>
            )}
            {!isEdit && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setForm(INITIAL_LISTING_FORM);
                  setStep(1);
                  setMessage('');
                }}
              >
                Submit another
              </button>
            )}
          </div>
        </div>
      ) : (
        <form className="auth-card" style={{ width: '100%' }} onSubmit={handleSubmit}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 24, flexWrap: 'wrap' }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                type="button"
                className="btn"
                key={n}
                disabled={!isEdit && n > step}
                onClick={() => setStep(n)}
                style={{ background: step === n ? 'var(--forest)' : 'white', color: step === n ? 'white' : 'var(--forest)' }}
              >
                {n}
              </button>
            ))}
          </div>

          {step === 1 && (
            <>
              <input
                className="field"
                aria-label="Property title"
                maxLength={120}
                required
                placeholder="Title"
                value={form.title}
                onChange={(e) => setField('title', e.target.value)}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                <select className="field" aria-label="Listing type" value={form.listingType} onChange={(e) => setField('listingType', e.target.value)}>
                  <option value="sale">Sale</option>
                  <option value="rent">Rent</option>
                </select>
                <select className="field" aria-label="Property category" value={form.category} onChange={(e) => setField('category', e.target.value)}>
                  <option value="apartment">Apartment</option>
                  <option value="independent-house">Independent House</option>
                  <option value="villa">Villa</option>
                  <option value="plot">Plot</option>
                  <option value="commercial">Commercial</option>
                </select>
              </div>
              <textarea
                className="field"
                aria-label="Property description"
                style={{ height: 180, marginTop: 8, paddingTop: 12 }}
                minLength={50}
                maxLength={2000}
                placeholder="Description (at least 50 characters)"
                value={form.description}
                onChange={(e) => setField('description', e.target.value)}
              />
              <div className="card-meta" style={{ marginTop: 4 }}>
                {form.description.trim().length} / 2000 characters (minimum 50)
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <input
                className="field"
                aria-label="Price in rupees"
                type="number"
                min="1"
                placeholder={form.listingType === 'rent' ? 'Monthly rent in ₹' : 'Price in ₹'}
                value={form.price}
                onChange={(e) => setField('price', e.target.value)}
              />
              {form.listingType === 'rent' && (
                <input
                  className="field"
                  aria-label="Security deposit in rupees"
                  style={{ marginTop: 8 }}
                  type="number"
                  min="0"
                  placeholder="Security deposit in ₹ (optional)"
                  value={form.rentDeposit}
                  onChange={(e) => setField('rentDeposit', e.target.value)}
                />
              )}
              <input className="field" aria-label="City" style={{ marginTop: 8 }} placeholder="City" value={form.city} onChange={(e) => setField('city', e.target.value)} />
              <input className="field" aria-label="Locality" style={{ marginTop: 8 }} placeholder="Locality" value={form.locality} onChange={(e) => setField('locality', e.target.value)} />
              <textarea
                className="field"
                aria-label="Street address"
                style={{ height: 100, marginTop: 8, paddingTop: 12 }}
                placeholder="Address (kept private)"
                value={form.address}
                onChange={(e) => setField('address', e.target.value)}
              />
            </>
          )}

          {step === 3 && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                <input className="field" aria-label="Bedrooms" type="number" min="0" placeholder="Bedrooms" value={form.bedrooms} onChange={(e) => setField('bedrooms', e.target.value)} />
                <input className="field" aria-label="Bathrooms" type="number" min="0" placeholder="Bathrooms" value={form.bathrooms} onChange={(e) => setField('bathrooms', e.target.value)} />
                <input className="field" aria-label="Balconies" type="number" min="0" placeholder="Balconies" value={form.balconies} onChange={(e) => setField('balconies', e.target.value)} />
                <input className="field" aria-label="Built-up area sq ft" type="number" min="0" placeholder="Built-up area sq ft" value={form.builtUpArea} onChange={(e) => setField('builtUpArea', e.target.value)} />
                <input className="field" aria-label="Carpet area sq ft" type="number" min="0" placeholder="Carpet area sq ft" value={form.carpetArea} onChange={(e) => setField('carpetArea', e.target.value)} />
                <input className="field" aria-label="Parking spaces" type="number" min="0" placeholder="Parking spaces" value={form.parking} onChange={(e) => setField('parking', e.target.value)} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
                <select className="field" aria-label="Furnishing" value={form.furnishing} onChange={(e) => setField('furnishing', e.target.value)}>
                  <option value="unfurnished">Unfurnished</option>
                  <option value="semi-furnished">Semi-furnished</option>
                  <option value="fully-furnished">Fully-furnished</option>
                </select>
                <select className="field" aria-label="Availability" value={form.availability} onChange={(e) => setField('availability', e.target.value)}>
                  <option value="ready">Ready to move</option>
                  <option value="under-construction">Under construction</option>
                </select>
              </div>
            </>
          )}

          {step === 4 && (
            <div>
              <label className="upload-dropzone">
                <Upload size={22} color="#173D32" />
                <strong>{uploading ? 'Uploading photos…' : 'Choose property photos'}</strong>
                <span className="card-meta">JPEG, PNG, or WebP · Max 5 MB each · Up to 12 photos ({form.images.length}/12 added)</span>
                <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={uploading || form.images.length >= 12} onChange={handleImageUpload} />
              </label>
              {form.images.length > 0 && (
                <div className="upload-grid">
                  {form.images.map((img) => {
                    const isCover = form.coverImage === img.url;
                    return (
                      <div className="upload-item" key={img.url}>
                        <img src={img.url} alt={img.alt || 'Uploaded property'} onError={onFallbackImage} />
                        <div className="upload-item-actions">
                          <button
                            type="button"
                            className={'btn btn-sm ' + (isCover ? 'btn-primary' : 'btn-outline')}
                            style={{ flex: 1 }}
                            onClick={() => setField('coverImage', img.url)}
                          >
                            <Star size={12} /> {isCover ? 'Cover' : 'Set cover'}
                          </button>
                          <button type="button" className="btn btn-outline btn-sm" aria-label="Remove photo" onClick={() => removeImage(img)}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {step === 5 && (
            <>
              <div>
                {AMENITY_OPTIONS.map((amenity) => (
                  <label key={amenity} style={{ display: 'inline-block', margin: 8 }}>
                    <input
                      type="checkbox"
                      checked={form.amenities.includes(amenity)}
                      onChange={() =>
                        setField(
                          'amenities',
                          form.amenities.includes(amenity) ? form.amenities.filter((x) => x !== amenity) : [...form.amenities, amenity]
                        )
                      }
                    />{' '}
                    {amenity}
                  </label>
                ))}
              </div>
              <input className="field" aria-label="Contact display name" style={{ marginTop: 8 }} placeholder="Display name" value={form.contactName} onChange={(e) => setField('contactName', e.target.value)} />
              <input className="field" aria-label="Private contact phone" style={{ marginTop: 8 }} placeholder="Private phone" value={form.contactPhone} onChange={(e) => setField('contactPhone', e.target.value)} />
              <input className="field" aria-label="Private contact email" style={{ marginTop: 8 }} type="email" placeholder="Private email" value={form.contactEmail} onChange={(e) => setField('contactEmail', e.target.value)} />
            </>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24 }}>
            <button type="button" className="btn btn-outline" disabled={step === 1 || uploading || submitting} onClick={() => setStep((s) => s - 1)}>
              Back
            </button>
            {step < 5 ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={uploading}
                onClick={() => {
                  if (validateStep(step)) setStep((s) => s + 1);
                }}
              >
                Continue
              </button>
            ) : (
              <button type="submit" className="btn btn-primary" disabled={uploading || submitting}>
                {submitting ? 'Saving…' : isEdit ? 'Save & resubmit' : 'Submit for review'}
              </button>
            )}
          </div>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

export function OwnerEditPropertyRoute() {
  const { id } = useParams();
  return <OwnerPropertyWizard key={id} propertyId={id} />;
}
