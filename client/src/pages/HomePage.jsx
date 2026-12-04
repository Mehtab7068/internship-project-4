import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api } from '../api/client.js';
import { useFavorites } from '../hooks/useFavorites.js';
import { BUDGET_OPTIONS } from '../utils/format.js';
import { PropertyCard } from '../components/PropertyCard.jsx';

const TYPE_PHOTOS = [
  'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=900&q=82',
  'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=900&q=82',
  'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=900&q=82',
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=82'
];

const POPULAR_CITIES = [
  ['Noida', '1587474260584-136574528ed5'],
  ['Lucknow', '1599661046827-dacff0c0f09a'],
  ['Delhi', '1587474260584-136574528ed5'],
  ['Gurgaon', '1605218427368-35bcedb8c8d4'],
  ['Bengaluru', '1596176530529-78163a4f7af2'],
  ['Mumbai', '1529253355930-ddbe423a2ac7']
];

const WHY_ITEMS = [
  ['Carefully presented listings', 'Clear layouts and useful context for every shortlisted property.'],
  ['Transparent property information', 'Essential details are available before you make contact.'],
  ['Direct owner enquiries', 'Speak directly with the owner or agent for an individual listing.'],
  ['Easy property discovery', 'Search, filter and compare properties across India in one place.']
];

export function HomePage() {
  const [tab, setTab] = useState('sale');
  const [featured, setFeatured] = useState([]);
  const [featuredLoaded, setFeaturedLoaded] = useState(false);
  const [facets, setFacets] = useState({ cities: [] });
  const [city, setCity] = useState('');
  const [category, setCategory] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const { favorites, toggleFavorite } = useFavorites();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    api
      .get('/properties/featured')
      .then((res) => {
        if (active) setFeatured(res.data.data || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setFeaturedLoaded(true);
      });

    api
      .get('/properties/facets')
      .then((res) => {
        if (active) setFacets(res.data.data || { cities: [] });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setMaxPrice('');
    if (nextTab === 'commercial') {
      setCategory('commercial');
    } else if (category === 'commercial') {
      setCategory('');
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (tab === 'sale' || tab === 'rent') params.set('listingType', tab);

    const trimmedCity = city.trim();
    if (trimmedCity) {
      const knownCity = facets.cities.find((c) => c._id?.toLowerCase() === trimmedCity.toLowerCase());
      if (knownCity) params.set('city', knownCity._id);
      else params.set('q', trimmedCity);
    }

    if (category) params.set('category', category);
    else if (tab === 'commercial') params.set('category', 'commercial');

    if (maxPrice) params.set('maxPrice', maxPrice);
    navigate('/properties?' + params.toString());
  };

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div className="hero-copy">
            <h1>Your next chapter starts at home.</h1>
            <p>Discover thoughtfully selected homes and spaces that fit the way you want to live.</p>
            <form className="search-panel" onSubmit={handleSearch}>
              <div className="tabs">
                <button type="button" className={tab === 'sale' ? 'active' : ''} onClick={() => switchTab('sale')}>
                  Buy
                </button>
                <button type="button" className={tab === 'rent' ? 'active' : ''} onClick={() => switchTab('rent')}>
                  Rent
                </button>
                <button
                  type="button"
                  className={tab === 'commercial' ? 'active' : ''}
                  onClick={() => switchTab('commercial')}
                >
                  Commercial
                </button>
              </div>
              <div className="search-row">
                <input
                  list="cities"
                  aria-label="City or locality"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City or locality"
                />
                <datalist id="cities">
                  {facets.cities.map((c) => (
                    <option key={c._id} value={c._id} />
                  ))}
                </datalist>
                <select aria-label="Property type" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">Property type</option>
                  <option value="apartment">Apartment</option>
                  <option value="independent-house">Independent House</option>
                  <option value="villa">Villa</option>
                  <option value="plot">Plot</option>
                  <option value="commercial">Commercial</option>
                </select>
                <select value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} aria-label="Maximum budget">
                  {BUDGET_OPTIONS[tab].map(([val, label]) => (
                    <option key={label} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
                <button className="btn btn-primary">
                  <Search size={16} />
                  Search
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title">Featured properties</h2>
          {!featuredLoaded ? (
            <div className="grid-results">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton" />
              ))}
            </div>
          ) : featured.length ? (
            <div className="featured-grid">
              {featured.slice(0, 5).map((p, i) => (
                <PropertyCard
                  key={p._id}
                  property={p}
                  featured={i === 0}
                  favorite={favorites.includes(p._id)}
                  onFavorite={toggleFavorite}
                />
              ))}
            </div>
          ) : (
            <p className="card-meta">
              Explore all curated homes on our <Link to="/properties">properties page</Link>.
            </p>
          )}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title">Explore by type</h2>
          <div className="type-grid">
            <Link
              className="type-tile tall"
              style={{
                backgroundImage: `linear-gradient(transparent,rgba(32,41,35,.72)),url(${TYPE_PHOTOS[0]})`,
                color: 'white'
              }}
              to="/properties?category=apartment"
            >
              <h3>Apartments</h3>
            </Link>
            <Link
              className="type-tile wide"
              style={{
                backgroundImage: `linear-gradient(90deg,rgba(247,246,242,.92),transparent),url(${TYPE_PHOTOS[1]})`
              }}
              to="/properties?category=independent-house"
            >
              <h3>Independent Houses</h3>
            </Link>
            <Link
              className="type-tile"
              style={{
                backgroundImage: `linear-gradient(transparent,rgba(32,41,35,.65)),url(${TYPE_PHOTOS[2]})`,
                color: 'white'
              }}
              to="/properties?category=villa"
            >
              <h3>Villas</h3>
            </Link>
            <Link
              className="type-tile"
              style={{
                backgroundImage: `linear-gradient(transparent,rgba(32,41,35,.72)),url(${TYPE_PHOTOS[3]})`,
                color: 'white'
              }}
              to="/properties?category=plot"
            >
              <h3>Plots</h3>
            </Link>
            <Link className="type-tile forest" to="/properties?category=commercial">
              <h3>Commercial</h3>
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title">Popular locations</h2>
          <div className="locations">
            {POPULAR_CITIES.map(([cityName, photoId]) => (
              <Link
                key={cityName}
                className="location-card"
                style={{
                  backgroundImage: `linear-gradient(transparent,rgba(32,41,35,.75)),url(https://images.unsplash.com/photo-${photoId}?auto=format&fit=crop&w=700&q=82)`
                }}
                to={`/properties?city=${cityName}`}
              >
                <div>
                  <h3>{cityName}</h3>
                  <span>{facets.cities.find((c) => c._id === cityName)?.count || 0} properties</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title">Why HOMORA</h2>
          <div className="why-grid">
            {WHY_ITEMS.map(([title, copy], i) => (
              <div className="why-item" key={title}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h3 style={{ margin: '0 0 8px' }}>{title}</h3>
                  <p style={{ margin: 0, color: 'var(--muted-text)', lineHeight: 1.6 }}>{copy}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="owner-band">
        <div className="container owner-band-inner">
          <h2>Have a property to list?</h2>
          <Link className="btn" style={{ background: 'white', color: 'var(--forest)' }} to="/owner/properties/new">
            List Your Property
          </Link>
        </div>
      </section>
    </>
  );
}
