import { useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { useEffects } from '../hooks/useEffects.js';
import { FALLBACK_IMAGE, formatPrice, onFallbackImage } from '../utils/format.js';

// Reusable listing card shown on Homepage, Search results, Favorites, and Similar properties
export function PropertyCard({ property, favorite = false, onFavorite, featured = false }) {
  const { user } = useAuth();
  const { triggerShatter } = useEffects();
  const navigate = useNavigate();
  const location = useLocation();
  const imgRef = useRef(null);

  const image = property.coverImage || property.images?.[0]?.url || FALLBACK_IMAGE;
  const area = property.builtUpArea || property.carpetArea;
  const specs = [
    property.bedrooms > 0 ? `${property.bedrooms} bed` : null,
    property.bathrooms > 0 ? `${property.bathrooms} bath` : null,
    area ? `${area} sq ft` : null
  ]
    .filter(Boolean)
    .join(' · ');

  const toggleHeart = (e) => {
    e.preventDefault();
    if (!user) {
      return navigate('/login?next=' + encodeURIComponent(location.pathname + location.search));
    }
    onFavorite?.(property);
  };

  // Trigger Glass Shatter when opening the listing with a normal left click
  const handleNavigateShatter = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (imgRef.current) {
      triggerShatter({ rect: imgRef.current.getBoundingClientRect(), src: image });
    }
  };

  return (
    <article className={'property-card ' + (featured ? 'featured-main' : '')}>
      <Link to={`/properties/${property.slug || property._id}`} onClick={handleNavigateShatter}>
        <img
          ref={imgRef}
          src={image}
          alt={property.title}
          loading={featured ? 'eager' : 'lazy'}
          onError={onFallbackImage}
        />
      </Link>
      <span className="badge">{property.listingType === 'sale' ? 'Sale' : 'Rent'}</span>
      <button
        type="button"
        className="heart"
        aria-label={favorite ? 'Remove favorite' : 'Add favorite'}
        aria-pressed={favorite}
        onClick={toggleHeart}
      >
        <Heart size={18} fill={favorite ? '#C44D4D' : 'none'} color={favorite ? '#C44D4D' : '#202923'} />
      </button>
      <div className="card-body">
        <div className="card-price">
          {property.listingType === 'rent' ? `${formatPrice(property.price)}/month` : formatPrice(property.price)}
        </div>
        <h3 style={{ fontSize: 16, margin: '8px 0' }}>
          <Link to={`/properties/${property.slug || property._id}`} onClick={handleNavigateShatter}>
            {property.title}
          </Link>
        </h3>
        <div className="card-meta">
          {property.locality}, {property.city}
        </div>
        {specs && (
          <div className="card-meta" style={{ marginTop: 8 }}>
            {specs}
          </div>
        )}
      </div>
    </article>
  );
}
