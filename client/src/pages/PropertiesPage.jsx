import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { Menu, X, List, Grid3X3 } from 'lucide-react';
import { api } from '../api/client.js';
import { useFavorites } from '../hooks/useFavorites.js';
import { AMENITY_OPTIONS } from '../utils/format.js';
import { PropertyCard } from '../components/PropertyCard.jsx';

const CATEGORY_OPTIONS = [
  ['apartment', 'Apartment'],
  ['independent-house', 'Independent House'],
  ['villa', 'Villa'],
  ['plot', 'Plot'],
  ['commercial', 'Commercial']
];

const BHK_OPTIONS = [
  ['1', '1 BHK'],
  ['2', '2 BHK'],
  ['3', '3 BHK'],
  ['4', '4 BHK'],
  ['5', '5+ BHK']
];

export function PropertiesPage() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 12, totalPages: 1 });
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [view, setView] = useState('list');
  const [filterOpen, setFilterOpen] = useState(false);
  const { favorites, toggleFavorite } = useFavorites();

  const queryKey = params.toString();
  const loading = loadedKey !== queryKey;

  useEffect(() => {
    if (!filterOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setFilterOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filterOpen]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    api
      .get('/properties', {
        params: Object.fromEntries(new URLSearchParams(queryKey)),
        signal: controller.signal
      })
      .then((res) => {
        if (cancelled) return;
        setData(res.data.data || []);
        setMeta(res.data.meta || { total: 0, page: 1, limit: 12, totalPages: 1 });
        setError('');
      })
      .catch((err) => {
        if (cancelled || axios.isCancel(err)) return;
        setData([]);
        setMeta({ total: 0, page: 1, limit: 12, totalPages: 1 });
        setError(err.response?.data?.error?.message || 'Unable to load properties.');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(queryKey);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [queryKey]);

  // Update a URL query parameter; reset pagination to page 1 whenever a filter changes
  const updateFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
    if (key === 'page') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectedBhk = (params.get('bhk') || '').split(',').filter(Boolean);
  const toggleBhk = (val) => {
    const next = selectedBhk.includes(val) ? selectedBhk.filter((x) => x !== val) : [...selectedBhk, val];
    updateFilter('bhk', next.join(','));
  };

  const selectedAmenities = (params.get('amenities') || '').split(',').filter(Boolean);
  const toggleAmenity = (val) => {
    const next = selectedAmenities.includes(val) ? selectedAmenities.filter((x) => x !== val) : [...selectedAmenities, val];
    updateFilter('amenities', next.join(','));
  };

  const total = meta.total || 0;
  const totalPages = Math.max(1, meta.totalPages || 1);
  const startIndex = total ? (meta.page - 1) * meta.limit + 1 : 0;
  const endIndex = total ? Math.min(meta.page * meta.limit, total) : 0;

  return (
    <div className="container properties-layout">
      {filterOpen && <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setFilterOpen(false)} />}
      <aside className={filterOpen ? 'filter-sidebar filter-open' : 'filter-sidebar'} aria-label="Property filters">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>Filters</strong>
          <button type="button" onClick={() => setParams({})} style={{ border: 0, background: 'none', color: 'var(--forest)' }}>
            Clear all
          </button>
          <button type="button" className="filter-close" aria-label="Close filters" onClick={() => setFilterOpen(false)}>
            <X size={18} />
          </button>
        </div>

        <div className="filter-group">
          <h3>Transaction type</h3>
          <label style={{ marginRight: 12 }}>
            <input type="radio" name="listingType" checked={!params.get('listingType')} onChange={() => updateFilter('listingType', '')} /> All
          </label>
          <label style={{ marginRight: 12 }}>
            <input type="radio" name="listingType" checked={params.get('listingType') === 'sale'} onChange={() => updateFilter('listingType', 'sale')} /> Buy
          </label>
          <label>
            <input type="radio" name="listingType" checked={params.get('listingType') === 'rent'} onChange={() => updateFilter('listingType', 'rent')} /> Rent
          </label>
        </div>

        <div className="filter-group">
          <h3>Search keyword or locality</h3>
          <input
            className="field"
            aria-label="Search keyword or locality"
            placeholder="e.g. Sector 62, Villa"
            value={params.get('q') || ''}
            onChange={(e) => updateFilter('q', e.target.value)}
          />
        </div>

        <div className="filter-group">
          <h3>Category</h3>
          {CATEGORY_OPTIONS.map(([val, label]) => (
            <label key={val} style={{ display: 'block', margin: '8px 0' }}>
              <input
                type="checkbox"
                checked={params.get('category') === val}
                onChange={() => updateFilter('category', params.get('category') === val ? '' : val)}
              />{' '}
              {label}
            </label>
          ))}
        </div>

        <div className="filter-group">
          <h3>City</h3>
          <input className="field" aria-label="City" placeholder="e.g. Noida" value={params.get('city') || ''} onChange={(e) => updateFilter('city', e.target.value)} />
        </div>

        <div className="filter-group">
          <h3>BHK</h3>
          <div className="bhk-pills">
            {BHK_OPTIONS.map(([val, label]) => (
              <button
                type="button"
                key={val}
                aria-pressed={selectedBhk.includes(val)}
                className={'bhk-pill ' + (selectedBhk.includes(val) ? 'active' : '')}
                onClick={() => toggleBhk(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-group">
          <h3>Furnishing</h3>
          <select className="field" aria-label="Furnishing" value={params.get('furnishing') || ''} onChange={(e) => updateFilter('furnishing', e.target.value)}>
            <option value="">Any furnishing</option>
            <option value="unfurnished">Unfurnished</option>
            <option value="semi-furnished">Semi-furnished</option>
            <option value="fully-furnished">Fully-furnished</option>
          </select>
        </div>

        <div className="filter-group">
          <h3>Availability</h3>
          <select className="field" aria-label="Availability" value={params.get('availability') || ''} onChange={(e) => updateFilter('availability', e.target.value)}>
            <option value="">Any availability</option>
            <option value="ready">Ready to move</option>
            <option value="under-construction">Under construction</option>
          </select>
        </div>

        <div className="filter-group">
          <h3>Price in ₹</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input className="field" aria-label="Minimum price" type="number" min="0" placeholder="Min" value={params.get('minPrice') || ''} onChange={(e) => updateFilter('minPrice', e.target.value)} />
            <input className="field" aria-label="Maximum price" type="number" min="0" placeholder="Max" value={params.get('maxPrice') || ''} onChange={(e) => updateFilter('maxPrice', e.target.value)} />
          </div>
        </div>

        <div className="filter-group">
          <h3>Area (sq ft)</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input className="field" aria-label="Minimum area" type="number" min="0" placeholder="Min" value={params.get('minArea') || ''} onChange={(e) => updateFilter('minArea', e.target.value)} />
            <input className="field" aria-label="Maximum area" type="number" min="0" placeholder="Max" value={params.get('maxArea') || ''} onChange={(e) => updateFilter('maxArea', e.target.value)} />
          </div>
        </div>

        <div className="filter-group">
          <h3>Amenities</h3>
          {AMENITY_OPTIONS.map((amenity) => (
            <label key={amenity} style={{ display: 'block', margin: '6px 0' }}>
              <input type="checkbox" checked={selectedAmenities.includes(amenity)} onChange={() => toggleAmenity(amenity)} /> {amenity}
            </label>
          ))}
        </div>
      </aside>

      <section>
        <div className="results-toolbar">
          <div>
            <h1 style={{ fontFamily: 'Cormorant Garamond,serif', fontSize: 32, margin: 0 }}>{total.toLocaleString('en-IN')} properties</h1>
            <span className="card-meta">{total ? `Showing ${startIndex}–${endIndex} of ${total}` : 'Showing 0 results'}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline mobile-filter-trigger" onClick={() => setFilterOpen(true)}>
              <Menu size={16} />
              Filters
            </button>
            <select className="field" aria-label="Sort properties" value={params.get('sort') || 'newest'} onChange={(e) => updateFilter('sort', e.target.value)}>
              <option value="newest">Newest</option>
              <option value="price-asc">Price low to high</option>
              <option value="price-desc">Price high to low</option>
              <option value="area-desc">Area largest first</option>
            </select>
            <button type="button" className="btn btn-outline" onClick={() => setView(view === 'list' ? 'grid' : 'list')}>
              {view === 'list' ? <Grid3X3 size={18} /> : <List size={18} />} {view === 'list' ? 'Grid' : 'List'}
            </button>
          </div>
        </div>

        {error && (
          <p className="error-text" role="alert" style={{ marginTop: 16 }}>
            {error}
          </p>
        )}

        {loading ? (
          <div className="property-list" style={{ marginTop: 16 }}>
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton" />
            ))}
          </div>
        ) : data.length ? (
          <div className={view === 'list' ? 'property-list' : 'grid-results'} style={{ marginTop: 16 }}>
            {data.map((p) => (
              <PropertyCard key={p._id} property={p} favorite={favorites.includes(p._id)} onFavorite={toggleFavorite} />
            ))}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: 96 }}>
            <h2>No homes match these filters yet.</h2>
            <button type="button" className="btn btn-primary" onClick={() => setParams({})}>
              Clear all filters
            </button>
          </div>
        )}

        <div className="pagination-bar">
          <button type="button" className="btn btn-outline" disabled={meta.page <= 1} onClick={() => updateFilter('page', String(meta.page - 1))}>
            Previous
          </button>
          <span className="card-meta">
            Page {meta.page} of {totalPages}
          </span>
          <button type="button" className="btn btn-outline" disabled={meta.page >= totalPages} onClick={() => updateFilter('page', String(meta.page + 1))}>
            Next
          </button>
        </div>
      </section>
    </div>
  );
}
