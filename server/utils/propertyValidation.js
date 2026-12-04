import { ApiError } from './apiError.js';

export const PROPERTY_CATEGORIES = ['apartment', 'independent-house', 'villa', 'plot', 'commercial'];
export const PROPERTY_FURNISHINGS = ['unfurnished', 'semi-furnished', 'fully-furnished'];
export const PROPERTY_AVAILABILITIES = ['ready', 'under-construction'];
export const NON_NEGATIVE_NUMERIC_FIELDS = [
  'bedrooms',
  'bathrooms',
  'balconies',
  'carpetArea',
  'builtUpArea',
  'floor',
  'totalFloors',
  'parking',
  'rentDeposit'
];
export const PROPERTY_MUTABLE_FIELDS = [
  'title',
  'description',
  'listingType',
  'category',
  'price',
  'rentDeposit',
  'city',
  'locality',
  'address',
  'location',
  'bedrooms',
  'bathrooms',
  'balconies',
  'carpetArea',
  'builtUpArea',
  'areaUnit',
  'furnishing',
  'availability',
  'floor',
  'totalFloors',
  'parking',
  'propertyAge',
  'amenities',
  'images',
  'coverImage',
  'contactName',
  'contactPhone',
  'contactEmail',
  'isFeatured'
];

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function singleParam(value) {
  return Array.isArray(value) ? value[0] : value;
}

export function isHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeLocation(loc) {
  if (!loc || typeof loc !== 'object') return undefined;
  const coords = loc.coordinates;
  if (loc.type === 'Point' && Array.isArray(coords) && coords.length === 2 && coords.every((n) => Number.isFinite(Number(n)))) {
    return { type: 'Point', coordinates: coords.map(Number) };
  }
  return undefined;
}

export function validateNumericFields(body, { clearOnEmpty = false } = {}) {
  for (const field of NON_NEGATIVE_NUMERIC_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    const raw = body[field];
    if (raw === '' || raw === null || raw === undefined) {
      if (clearOnEmpty) body[field] = undefined;
      else delete body[field];
      continue;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', `${field} must be a non-negative number.`);
    }
    body[field] = value;
  }
}

export function sanitizeImagesAndCover(body, { clearEmptyCover = false } = {}) {
  if (Object.prototype.hasOwnProperty.call(body, 'images')) {
    if (!Array.isArray(body.images) || body.images.length > 12) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Provide up to 12 property images.');
    }
    body.images = body.images.map((img, index) => {
      if (!img || typeof img !== 'object' || !isHttpUrl(img.url)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Each property image must include a valid URL.');
      }
      return {
        url: img.url.trim(),
        publicId: typeof img.publicId === 'string' ? img.publicId.trim() : undefined,
        width: Number.isFinite(Number(img.width)) ? Number(img.width) : undefined,
        height: Number.isFinite(Number(img.height)) ? Number(img.height) : undefined,
        alt: typeof img.alt === 'string' ? img.alt.trim().slice(0, 160) : undefined,
        order: Number.isFinite(Number(img.order)) ? Number(img.order) : index
      };
    });
  }

  if (Object.prototype.hasOwnProperty.call(body, 'coverImage')) {
    if (!body.coverImage) {
      if (clearEmptyCover) body.coverImage = undefined;
      else delete body.coverImage;
    } else if (!isHttpUrl(body.coverImage)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Cover image must be a valid URL.');
    } else {
      body.coverImage = body.coverImage.trim();
    }
  }

  if (Array.isArray(body.images)) {
    if (body.images.length === 0) {
      if (clearEmptyCover) body.coverImage = undefined;
      else delete body.coverImage;
    } else if (!body.coverImage) {
      body.coverImage = body.images[0].url;
    }
  }
}

export function normalizeAndValidatePropertyPayload(body, { requireAll = false, clearOnEmpty = false } = {}) {
  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'title')) {
    if (typeof body.title !== 'string' || !body.title.trim()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Enter a property title.');
    }
    if (body.title.trim().length > 120) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Title must be 120 characters or fewer.');
    }
    body.title = body.title.trim();
  }

  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'description')) {
    if (typeof body.description !== 'string' || body.description.trim().length < 50) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Description must be at least 50 characters.');
    }
    if (body.description.trim().length > 2000) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Description must be 2000 characters or fewer.');
    }
    body.description = body.description.trim();
  }

  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'listingType')) {
    if (!['sale', 'rent'].includes(body.listingType)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Choose whether the property is for sale or rent.');
    }
  }

  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'category')) {
    if (!PROPERTY_CATEGORIES.includes(body.category)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a valid property category.');
    }
  }

  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'price')) {
    if (!Number.isFinite(Number(body.price)) || Number(body.price) <= 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Enter a price greater than zero.');
    }
    body.price = Number(body.price);
  }

  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'city')) {
    if (typeof body.city !== 'string' || !body.city.trim()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Enter the property city.');
    }
    body.city = body.city.trim();
  }

  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'locality')) {
    if (typeof body.locality !== 'string' || !body.locality.trim()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Enter the property locality.');
    }
    body.locality = body.locality.trim();
  }

  if (Object.prototype.hasOwnProperty.call(body, 'furnishing')) {
    if (!body.furnishing) {
      if (clearOnEmpty) body.furnishing = undefined;
      else delete body.furnishing;
    } else if (!PROPERTY_FURNISHINGS.includes(body.furnishing)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a valid furnishing status.');
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'availability')) {
    if (!body.availability) {
      if (clearOnEmpty) body.availability = undefined;
      else delete body.availability;
    } else if (!PROPERTY_AVAILABILITIES.includes(body.availability)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a valid availability status.');
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'areaUnit')) {
    if (!body.areaUnit) {
      delete body.areaUnit;
    } else if (!['sqft', 'sqm'].includes(body.areaUnit)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a valid area unit.');
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'contactEmail')) {
    const email = typeof body.contactEmail === 'string' ? body.contactEmail.trim() : '';
    if (!email) {
      if (clearOnEmpty) body.contactEmail = undefined;
      else delete body.contactEmail;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Enter a valid contact email address.');
    } else {
      body.contactEmail = email;
    }
  }

  for (const textField of ['address', 'contactName', 'contactPhone', 'propertyAge']) {
    if (!Object.prototype.hasOwnProperty.call(body, textField)) continue;
    const val = typeof body[textField] === 'string' ? body[textField].trim() : '';
    if (!val) {
      if (clearOnEmpty) body[textField] = undefined;
      else delete body[textField];
    } else {
      body[textField] = val;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'amenities')) {
    if (!Array.isArray(body.amenities)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Amenities must be an array.');
    }
    body.amenities = body.amenities.map((a) => String(a || '').trim()).filter(Boolean).slice(0, 30);
  }

  validateNumericFields(body, { clearOnEmpty });
  sanitizeImagesAndCover(body, { clearEmptyCover: clearOnEmpty });

  if (Object.prototype.hasOwnProperty.call(body, 'location')) {
    const safeLoc = sanitizeLocation(body.location);
    if (safeLoc) body.location = safeLoc;
    else if (clearOnEmpty && body.location === null) body.location = undefined;
    else delete body.location;
  }

  return body;
}
