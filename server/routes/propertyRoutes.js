import { Router } from 'express';
import crypto from 'node:crypto';
import Property from '../models/Property.js';
import Settings from '../models/Settings.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { success } from '../utils/response.js';
import { ApiError } from '../utils/apiError.js';
import { destroyPropertyImages } from '../utils/cloudinary.js';
import {
  PROPERTY_AVAILABILITIES,
  PROPERTY_CATEGORIES,
  PROPERTY_FURNISHINGS,
  PROPERTY_MUTABLE_FIELDS,
  escapeRegex,
  normalizeAndValidatePropertyPayload,
  singleParam
} from '../utils/propertyValidation.js';

const router = Router();
const publicSelect = '-contactName -contactPhone -contactEmail -address';

function parseBoundedNumberParam(raw, label) {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${label} must be a positive number.`);
  }
  return value;
}

router.get('/featured', asyncHandler(async (req, res) => {
  const limitSetting = await Settings.findOne({ key: 'featuredLimit' }).lean();
  const limit = Math.min(24, Math.max(1, Number(limitSetting?.value) || 8));
  const data = await Property.find({ status: 'approved', deletedAt: null, isFeatured: true })
    .select(publicSelect)
    .populate('owner', 'name')
    .sort({ createdAt: -1 })
    .limit(limit);
  return success(res, data);
}));

router.get('/facets', asyncHandler(async (req, res) => {
  const [cities, categoriesData, bhk] = await Promise.all([
    Property.aggregate([{ $match: { status: 'approved', deletedAt: null } }, { $group: { _id: '$city', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Property.aggregate([{ $match: { status: 'approved', deletedAt: null } }, { $group: { _id: '$category', count: { $sum: 1 } } }]),
    Property.aggregate([{ $match: { status: 'approved', deletedAt: null, bedrooms: { $exists: true } } }, { $group: { _id: '$bedrooms', count: { $sum: 1 } } }])
  ]);
  return success(res, { cities, categories: categoriesData, bhk });
}));

router.get('/suggest', asyncHandler(async (req, res) => {
  const raw = String(singleParam(req.query.q) || '').trim().slice(0, 50);
  const q = escapeRegex(raw);
  const data = await Property.find({
    status: 'approved',
    deletedAt: null,
    $or: [{ city: { $regex: q, $options: 'i' } }, { locality: { $regex: q, $options: 'i' } }]
  }).distinct('city');
  return success(res, data.slice(0, 10));
}));

router.get('/owner/my-properties', requireAuth, requireRole('owner', 'admin'), asyncHandler(async (req, res) => {
  const data = await Property.find({ owner: req.user._id, status: { $ne: 'deleted' }, deletedAt: null }).sort({ createdAt: -1 });
  return success(res, data);
}));

router.get('/owner/:id', requireAuth, requireRole('owner', 'admin'), asyncHandler(async (req, res) => {
  const property = await Property.findOne({ _id: req.params.id, status: { $ne: 'deleted' }, deletedAt: null });
  if (!property || (req.user.role !== 'admin' && String(property.owner) !== String(req.user._id))) {
    throw new ApiError(404, 'NOT_FOUND', 'Property not found.');
  }
  return success(res, property);
}));

router.get('/', asyncHandler(async (req, res) => {
  const query = { status: 'approved', deletedAt: null };
  const andClauses = [];
  const listingType = singleParam(req.query.listingType);
  const category = singleParam(req.query.category);
  const city = singleParam(req.query.city);
  const locality = singleParam(req.query.locality);
  const q = singleParam(req.query.q);
  const minPrice = parseBoundedNumberParam(singleParam(req.query.minPrice), 'Minimum price');
  const maxPrice = parseBoundedNumberParam(singleParam(req.query.maxPrice), 'Maximum price');
  const minArea = parseBoundedNumberParam(singleParam(req.query.minArea), 'Minimum area');
  const maxArea = parseBoundedNumberParam(singleParam(req.query.maxArea), 'Maximum area');
  const bhk = singleParam(req.query.bhk);
  const furnishing = singleParam(req.query.furnishing);
  const availability = singleParam(req.query.availability);
  const amenities = singleParam(req.query.amenities);
  const sort = singleParam(req.query.sort) || 'newest';

  if (listingType) {
    if (!['sale', 'rent'].includes(listingType)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown listing type.');
    query.listingType = listingType;
  }
  if (category) {
    if (!PROPERTY_CATEGORIES.includes(category)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown property category.');
    query.category = category;
  }
  if (city && String(city).trim()) {
    query.city = { $regex: `^${escapeRegex(String(city).trim())}`, $options: 'i' };
  }
  if (locality && String(locality).trim()) {
    query.locality = { $regex: `^${escapeRegex(String(locality).trim())}`, $options: 'i' };
  }
  if (q && String(q).trim()) {
    const pattern = { $regex: escapeRegex(String(q).trim()), $options: 'i' };
    andClauses.push({ $or: [{ city: pattern }, { locality: pattern }, { title: pattern }] });
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    query.price = {};
    if (minPrice !== undefined) query.price.$gte = minPrice;
    if (maxPrice !== undefined) query.price.$lte = maxPrice;
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Minimum price cannot exceed maximum price.');
    }
  }
  if (minArea !== undefined || maxArea !== undefined) {
    query.builtUpArea = {};
    if (minArea !== undefined) query.builtUpArea.$gte = minArea;
    if (maxArea !== undefined) query.builtUpArea.$lte = maxArea;
    if (minArea !== undefined && maxArea !== undefined && minArea > maxArea) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Minimum area cannot exceed maximum area.');
    }
  }
  if (bhk) {
    const parts = String(bhk).split(',').map((part) => part.trim()).filter(Boolean);
    const values = parts.map(Number).filter((value) => Number.isInteger(value) && value >= 0);
    if (!values.length || values.length !== parts.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown BHK filter.');
    andClauses.push({ $or: values.map((value) => (value >= 5 ? { bedrooms: { $gte: 5 } } : { bedrooms: value })) });
  }
  if (furnishing) {
    if (!PROPERTY_FURNISHINGS.includes(furnishing)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown furnishing filter.');
    query.furnishing = furnishing;
  }
  if (availability) {
    if (!PROPERTY_AVAILABILITIES.includes(availability)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown availability filter.');
    query.availability = availability;
  }
  if (amenities) {
    const list = String(amenities).split(',').map((a) => a.trim()).filter(Boolean);
    if (list.length) query.amenities = { $all: list };
  }
  if (andClauses.length) query.$and = andClauses;
  const allowedSort = { newest: { createdAt: -1 }, 'price-asc': { price: 1 }, 'price-desc': { price: -1 }, 'area-desc': { builtUpArea: -1 } };
  if (!allowedSort[sort]) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown sort value.');
  const page = Math.max(1, Number(singleParam(req.query.page)) || 1);
  const limit = Math.min(24, Math.max(1, Number(singleParam(req.query.limit)) || 12));
  const [data, total] = await Promise.all([
    Property.find(query).select(publicSelect).populate('owner', 'name').sort(allowedSort[sort]).skip((page - 1) * limit).limit(limit),
    Property.countDocuments(query)
  ]);
  return success(res, data, { total, page, limit, totalPages: Math.ceil(total / limit) });
}));

// GET /api/properties/:idOrSlug — public single-listing page (increments view count)
router.get('/:idOrSlug', asyncHandler(async (req, res) => {
  const value = req.params.idOrSlug;
  const query = /^[0-9a-f]{24}$/i.test(value) ? { _id: value } : { slug: value };
  const property = await Property.findOneAndUpdate(
    { ...query, status: 'approved', deletedAt: null },
    { $inc: { views: 1 } },
    { returnDocument: 'after' }
  )
    .select(publicSelect)
    .populate('owner', 'name');

  if (!property) {
    throw new ApiError(404, 'NOT_FOUND', 'Property not found.');
  }
  return success(res, property);
}));

/**
 * Fetches an active (non-deleted) property and verifies the signed-in user
 * is either the listing owner or an administrator.
 */
async function findOwnedProperty(propertyId, user) {
  const property = await Property.findOne({ _id: propertyId, deletedAt: null });
  if (!property || (user.role !== 'admin' && String(property.owner) !== String(user._id))) {
    throw new ApiError(404, 'NOT_FOUND', 'Property not found.');
  }
  return property;
}

function calculatePricePerSqft(price, builtUpArea, carpetArea) {
  const area = builtUpArea || carpetArea;
  return area > 0 ? Math.round(price / area) : undefined;
}

// POST /api/properties — submit a new property (enters admin moderation as 'pending')
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const body = Object.fromEntries(
    Object.entries(req.body || {}).filter(([key]) => PROPERTY_MUTABLE_FIELDS.includes(key))
  );
  normalizeAndValidatePropertyPayload(body, { requireAll: true, clearOnEmpty: false });
  body.priceUnit = body.listingType === 'rent' ? 'per-month' : 'total';

  const base =
    body.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 70) || 'property';
  const slug = `${base}-${crypto.randomBytes(4).toString('hex')}`;

  const data = await Property.create({
    ...body,
    slug,
    owner: req.user._id,
    status: 'pending',
    isFeatured: req.user.role === 'admin' ? Boolean(body.isFeatured) : false,
    pricePerSqft: calculatePricePerSqft(body.price, body.builtUpArea, body.carpetArea)
  });

  return success(res, data, {}, 201);
}));

// PUT /api/properties/:id — edit listing (approved/rejected owner edits return to 'pending' review)
router.put('/:id', requireAuth, requireRole('owner', 'admin'), asyncHandler(async (req, res) => {
  const property = await findOwnedProperty(req.params.id, req.user);

  const updates = {};
  for (const key of PROPERTY_MUTABLE_FIELDS) {
    const canEditField =
      req.user.role === 'admin' || !['isFeatured', 'status', 'owner'].includes(key);
    if (Object.prototype.hasOwnProperty.call(req.body || {}, key) && canEditField) {
      updates[key] = req.body[key];
    }
  }

  normalizeAndValidatePropertyPayload(updates, { requireAll: false, clearOnEmpty: true });
  Object.assign(property, updates);
  property.priceUnit = property.listingType === 'rent' ? 'per-month' : 'total';

  if (req.user.role === 'owner' && ['approved', 'rejected'].includes(property.status)) {
    property.status = 'pending';
    property.rejectionReason = undefined;
  }

  property.pricePerSqft = calculatePricePerSqft(
    property.price,
    property.builtUpArea,
    property.carpetArea
  );
  await property.save();
  return success(res, property);
}));

// PATCH /api/properties/:id/availability — toggle approved listing status (inactive / sold / rented / live)
router.patch('/:id/availability', requireAuth, requireRole('owner', 'admin'), asyncHandler(async (req, res) => {
  const property = await findOwnedProperty(req.params.id, req.user);

  if (
    req.user.role !== 'admin' &&
    !['approved', 'inactive', 'sold', 'rented'].includes(property.status)
  ) {
    throw new ApiError(422, 'BUSINESS_RULE', 'Only approved listings can have their availability updated.');
  }

  const allowed =
    req.user.role === 'admin'
      ? ['pending', 'approved', 'rejected', 'inactive', 'sold', 'rented', 'deleted']
      : ['inactive', 'approved', 'sold', 'rented'];

  if (!allowed.includes(req.body.status)) {
    throw new ApiError(422, 'BUSINESS_RULE', 'This status change is not allowed.');
  }

  property.status = req.body.status;
  if (req.body.status === 'deleted') {
    property.deletedAt = new Date();
  }

  await property.save();
  return success(res, property);
}));

// DELETE /api/properties/:id — clean up Cloudinary assets and soft-delete the property
router.delete('/:id', requireAuth, requireRole('owner', 'admin'), asyncHandler(async (req, res) => {
  const property = await findOwnedProperty(req.params.id, req.user);
  await destroyPropertyImages(property.images);
  property.deletedAt = new Date();
  property.status = 'deleted';
  await property.save();
  return success(res, { deleted: true });
}));

export default router;
