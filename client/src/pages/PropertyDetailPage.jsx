import { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate, useLocation } from 'react-router-dom';
import { Heart, MapPin, Share2 } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.js';
import { useEffects } from '../hooks/useEffects.js';
import { useFavorites } from '../hooks/useFavorites.js';
import { SHATTER_DURATION_MS } from '../utils/effects.js';
import { FALLBACK_IMAGE, formatPrice, onFallbackImage } from '../utils/format.js';
import { ShatterBurst } from '../components/ShatterBurst.jsx';
import { GalleryModal } from '../components/GalleryModal.jsx';
import { PropertyCard } from '../components/PropertyCard.jsx';

function PropertyDetailContent({ idOrSlug }) {
  const { user } = useAuth();
  const { mode, triggerShatter } = useEffects();
  const navigate = useNavigate();
  const location = useLocation();
  const { favorites, toggleFavorite } = useFavorites();

  const [property, setProperty] = useState(null);
  const [similar, setSimilar] = useState([]);
  const [form, setForm] = useState({ name: null, email: null, phone: null, message: '' });
  const [sent, setSent] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState('');
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroShatter, setHeroShatter] = useState(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);

  const heroImgRef = useRef(null);
  const heroTimerRef = useRef(null);
  const heroShatterIdRef = useRef(0);

  useEffect(() => () => clearTimeout(heroTimerRef.current), []);

  useEffect(() => {
    let cancelled = false;

    api
      .get('/properties/' + idOrSlug)
      .then((res) => {
        if (cancelled) return;
        const p = res.data.data;
        setProperty(p);

        api
          .get('/properties', { params: { category: p.category, city: p.city, limit: 5 } })
          .then((simRes) => {
            if (!cancelled) {
              setSimilar((simRes.data.data || []).filter((x) => x._id !== p._id).slice(0, 4));
            }
          })
          .catch(() => {});
      })
      .catch(() => {
        if (!cancelled) setProperty(false);
      });

    return () => {
      cancelled = true;
    };
  }, [idOrSlug]);

  if (property === null) return <div className="container section">Loading property…</div>;

  if (!property) {
    return (
      <div className="container section">
        <h1>Property not found</h1>
        <Link className="btn btn-primary" to="/properties">
          Browse properties
        </Link>
      </div>
    );
  }

  const enquiryForm = {
    name: form.name ?? user?.name ?? '',
    email: form.email ?? user?.email ?? '',
    phone: form.phone ?? user?.phone ?? '',
    message: form.message
  };

  const isFavorite = favorites.includes(property._id);
  const isOwnListing = Boolean(user && String(property.owner?._id || property.owner) === String(user.id || user._id));

  const submitEnquiry = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/enquiries', { propertyId: property._id, ...enquiryForm });
      setSent(res.data.data.reference);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to send enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: property.title, url: window.location.href });
        return;
      } catch {
        // Ignore cancelled share sheet
      }
    }
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(window.location.href);
        setCopiedNotice('Link copied');
        setTimeout(() => setCopiedNotice(''), 2500);
        return;
      } catch {
        // Fall through to URL notice
      }
    }
    setCopiedNotice('Copy the URL from your address bar');
    setTimeout(() => setCopiedNotice(''), 3000);
  };

  const detailImages = property.images?.length ? property.images : [{ url: property.coverImage || FALLBACK_IMAGE }];
  const currentHeroUrl =
    heroIndex === 0 ? property.coverImage || detailImages[0]?.url || FALLBACK_IMAGE : detailImages[heroIndex]?.url || FALLBACK_IMAGE;

  const openGalleryAt = (index, sourceEl) => {
    const targetEl = sourceEl || heroImgRef.current;
    const src = index === 0 ? property.coverImage || detailImages[0]?.url || FALLBACK_IMAGE : detailImages[index]?.url || currentHeroUrl;
    if (targetEl) triggerShatter({ rect: targetEl.getBoundingClientRect(), src });
    setGalleryIndex(index);
    setGalleryOpen(true);
  };

  const selectHeroWithShatter = (nextIndex) => {
    if (nextIndex === heroIndex) {
      openGalleryAt(nextIndex, heroImgRef.current);
      return;
    }
    if (mode === 'liquid') {
      clearTimeout(heroTimerRef.current);
      heroShatterIdRef.current += 1;
      setHeroShatter({ id: heroShatterIdRef.current, src: currentHeroUrl });
      heroTimerRef.current = setTimeout(() => setHeroShatter(null), SHATTER_DURATION_MS);
    }
    setHeroIndex(nextIndex);
  };

  const handleHeroKey = (index) => (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openGalleryAt(index, e.currentTarget);
    }
  };

  const handleThumbKey = (index) => (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      selectHeroWithShatter(index);
    }
  };

  const facts = [
    property.bedrooms > 0 ? [`${property.bedrooms}`, 'Bedrooms'] : null,
    property.bathrooms > 0 ? [`${property.bathrooms}`, 'Bathrooms'] : null,
    property.builtUpArea > 0 ? [`${property.builtUpArea} ${property.areaUnit || 'sq ft'}`, 'Built-up area'] : null,
    property.carpetArea > 0 ? [`${property.carpetArea} ${property.areaUnit || 'sq ft'}`, 'Carpet area'] : null,
    property.furnishing ? [property.furnishing, 'Furnishing'] : null,
    property.availability ? [property.availability.replace('-', ' '), 'Availability'] : null,
    property.listingType === 'rent' && property.rentDeposit > 0 ? [formatPrice(property.rentDeposit), 'Security deposit'] : null,
    property.parking > 0 ? [`${property.parking}`, 'Parking'] : null
  ].filter(Boolean);

  return (
    <>
      <div className="container detail-hero">
        <div className="breadcrumb">
          <Link to="/">Home</Link> / <Link to={`/properties?city=${encodeURIComponent(property.city)}`}>{property.city}</Link> / {property.locality} /{' '}
          {property.title}
        </div>
        <h1 className="detail-title">{property.title}</h1>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <span>
            <MapPin size={14} /> {property.locality}, {property.city}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 24, fontVariantNumeric: 'tabular-nums' }}>
              {property.listingType === 'rent' ? `${formatPrice(property.price)}/month` : formatPrice(property.price)}
            </strong>
            <button
              type="button"
              className="btn btn-outline"
              aria-pressed={isFavorite}
              onClick={() => {
                if (!user) return navigate('/login?next=' + encodeURIComponent(location.pathname));
                toggleFavorite(property);
              }}
            >
              <Heart size={16} fill={isFavorite ? '#C44D4D' : 'none'} color={isFavorite ? '#C44D4D' : 'currentColor'} />
              {isFavorite ? 'Saved' : 'Save'}
            </button>
            <button type="button" className="btn btn-outline" onClick={handleShare}>
              <Share2 size={16} />
              Share
            </button>
            {copiedNotice && <span className="success-text">{copiedNotice}</span>}
          </div>
        </div>
      </div>

      <div className="container">
        <div className="gallery">
          <div className="gallery-main-wrap">
            <img
              ref={heroImgRef}
              className="gallery-main"
              onClick={() => openGalleryAt(heroIndex, heroImgRef.current)}
              onKeyDown={handleHeroKey(heroIndex)}
              role="button"
              tabIndex={0}
              src={currentHeroUrl}
              alt={property.title}
              onError={onFallbackImage}
            />
            {heroShatter && <ShatterBurst key={heroShatter.id} src={heroShatter.src} objectFit="cover" />}
          </div>
          <div className="thumb-grid">
            {detailImages.slice(1, 5).map((img, i) => {
              const targetIdx = i + 1;
              return (
                <img
                  key={targetIdx}
                  className={heroIndex === targetIdx ? 'thumb-active' : ''}
                  onClick={() => selectHeroWithShatter(targetIdx)}
                  onKeyDown={handleThumbKey(targetIdx)}
                  role="button"
                  tabIndex={0}
                  src={img.url}
                  alt={`${property.title}, image ${i + 2}`}
                  loading="lazy"
                  onError={onFallbackImage}
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className="container detail-grid" style={{ padding: '48px 0' }}>
        <div>
          {facts.length > 0 && (
            <div className="facts">
              {facts.slice(0, 4).map(([value, label]) => (
                <div className="fact" key={label}>
                  <strong style={{ textTransform: 'capitalize' }}>{value}</strong>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          )}
          <h2 className="section-title">Overview</h2>
          <p style={{ lineHeight: 1.8, whiteSpace: 'pre-line' }}>{property.description}</p>
          {facts.length > 4 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 24 }}>
              {facts.slice(4).map(([value, label]) => (
                <div key={label} style={{ padding: 12, border: '1px solid var(--line)', background: 'var(--surface)' }}>
                  <div className="card-meta">{label}</div>
                  <strong style={{ textTransform: 'capitalize' }}>{value}</strong>
                </div>
              ))}
            </div>
          )}
          {property.amenities?.length > 0 && (
            <>
              <h2 className="section-title" style={{ marginTop: 40 }}>
                Amenities
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 12 }}>
                {property.amenities.map((a) => (
                  <span key={a}>✓ {a}</span>
                ))}
              </div>
            </>
          )}
        </div>

        <aside>
          <div className="contact-card">
            <h3 style={{ fontFamily: 'Cormorant Garamond,serif', fontSize: 24 }}>Connect with {property.owner?.name || 'the owner'}</h3>
            {!user ? (
              <>
                <p>Please log in to send an enquiry.</p>
                <Link className="btn btn-primary" to={`/login?next=${encodeURIComponent(location.pathname)}`}>
                  Log in to enquire
                </Link>
              </>
            ) : isOwnListing ? (
              <div>
                <p className="card-meta">This is your own listing. Manage availability, pricing, and enquiries from your dashboard.</p>
                {(user.role === 'owner' || user.role === 'admin') && (
                  <Link className="btn btn-primary" to="/owner/dashboard">
                    Go to Owner dashboard
                  </Link>
                )}
              </div>
            ) : sent ? (
              <div>
                <strong>Enquiry sent</strong>
                <p>Reference: {sent}</p>
                <Link to="/enquiries">View my enquiries</Link>
              </div>
            ) : (
              <form onSubmit={submitEnquiry}>
                <input
                  className="field"
                  aria-label="Your name"
                  value={enquiryForm.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Name"
                  required
                />
                <input
                  className="field"
                  aria-label="Your email"
                  style={{ marginTop: 8 }}
                  type="email"
                  value={enquiryForm.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Email"
                  required
                />
                <input
                  className="field"
                  aria-label="Your phone"
                  style={{ marginTop: 8 }}
                  type="tel"
                  value={enquiryForm.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Phone"
                  required
                />
                <textarea
                  className="field"
                  aria-label="Your enquiry message"
                  style={{ height: 120, marginTop: 8, paddingTop: 12 }}
                  maxLength={500}
                  value={enquiryForm.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  placeholder="Your message"
                  required
                />
                <div className="card-meta">{enquiryForm.message.length}/500</div>
                {error && (
                  <p className="error-text" role="alert">
                    {error}
                  </p>
                )}
                <button className="btn btn-primary" disabled={submitting} style={{ width: '100%', marginTop: 12 }}>
                  {submitting ? 'Sending…' : 'Send enquiry'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>

      {similar.length > 0 && (
        <section className="section">
          <div className="container">
            <h2 className="section-title">Similar properties</h2>
            <div className="grid-results">
              {similar.map((p) => (
                <PropertyCard key={p._id} property={p} favorite={favorites.includes(p._id)} onFavorite={toggleFavorite} />
              ))}
            </div>
          </div>
        </section>
      )}

      {galleryOpen && <GalleryModal images={property.images} title={property.title} initialIndex={galleryIndex} onClose={() => setGalleryOpen(false)} />}
    </>
  );
}

// Using key={idOrSlug} resets all property & enquiry state cleanly when clicking a Similar property
export function PropertyDetailPage() {
  const { idOrSlug } = useParams();
  return <PropertyDetailContent key={idOrSlug} idOrSlug={idOrSlug} />;
}
