import { Router } from 'express';
import User from '../models/User.js';
import Property from '../models/Property.js';
import Enquiry from '../models/Enquiry.js';
import AuditLog from '../models/AuditLog.js';
import Settings from '../models/Settings.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { success } from '../utils/response.js';
import { ApiError } from '../utils/apiError.js';
import { destroyPropertyImages } from '../utils/cloudinary.js';
import {
  PROPERTY_MUTABLE_FIELDS,
  escapeRegex,
  normalizeAndValidatePropertyPayload,
  singleParam
} from '../utils/propertyValidation.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

const ROLE_RANK = { user: 1, owner: 2, admin: 3 };

const csvSafe = (value) => {
  const str = String(value ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
};

async function audit(actor, action, targetType, targetId, meta = {}) {
  await AuditLog.create({ actor, action, targetType, targetId, meta });
}

router.get('/dashboard', asyncHandler(async (req, res) => {
  const [users, properties, active, pending, enquiries] = await Promise.all([
    User.countDocuments({}),
    Property.countDocuments({ deletedAt: null }),
    Property.countDocuments({ status: 'approved', deletedAt: null }),
    Property.countDocuments({ status: 'pending', deletedAt: null }),
    Enquiry.countDocuments({})
  ]);
  const [registrations, submissions, categoryDistribution] = await Promise.all([
    User.aggregate([
      { $match: { createdAt: { $gte: new Date(Date.now() - 84 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: { $dateToString: { format: '%G-W%V', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]),
    Property.aggregate([
      { $match: { createdAt: { $gte: new Date(Date.now() - 84 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: { $dateToString: { format: '%G-W%V', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]),
    Property.aggregate([{ $match: { deletedAt: null } }, { $group: { _id: '$category', count: { $sum: 1 } } }])
  ]);
  const [recentUsers, recentProperties] = await Promise.all([
    User.find().sort({ createdAt: -1 }).limit(8).select('name email role isActive createdAt'),
    Property.find({ deletedAt: null }).sort({ createdAt: -1 }).limit(8).populate('owner', 'name').select('title status city price coverImage images isFeatured createdAt')
  ]);
  return success(res, { stats: { users, properties, active, pending, enquiries }, charts: { registrations, submissions, categoryDistribution }, recentUsers, recentProperties });
}));

router.get('/users', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(singleParam(req.query.page)) || 1);
  const limit = Math.min(24, Math.max(1, Number(singleParam(req.query.limit)) || 12));
  const query = {};
  const search = singleParam(req.query.search);
  const role = singleParam(req.query.role);
  const status = singleParam(req.query.status);
  if (typeof search === 'string' && search.trim()) {
    const pattern = { $regex: escapeRegex(search.trim()), $options: 'i' };
    query.$or = [{ name: pattern }, { email: pattern }];
  }
  if (typeof role === 'string' && ['user', 'owner', 'admin'].includes(role)) query.role = role;
  if (typeof status === 'string' && status) query.isActive = status === 'active';
  const [data, total] = await Promise.all([
    User.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select('-passwordHash'),
    User.countDocuments(query)
  ]);
  return success(res, data, { total, page, limit, totalPages: Math.ceil(total / limit) });
}));

router.get('/users/:id', asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('-passwordHash');
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');
  const [listingCount, enquiryCount] = await Promise.all([
    Property.countDocuments({ owner: user._id, deletedAt: null }),
    Enquiry.countDocuments({ sender: user._id })
  ]);
  return success(res, { user, listingCount, enquiryCount });
}));

router.patch('/users/:id', asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');
  if (String(user._id) === String(req.user._id) && req.body.isActive === false) {
    throw new ApiError(422, 'BUSINESS_RULE', 'Admins cannot suspend themselves.');
  }
  if (req.body.role && String(req.user._id) === String(user._id) && req.body.role !== 'admin') {
    throw new ApiError(422, 'BUSINESS_RULE', 'Admins cannot demote themselves.');
  }
  if (req.body.role !== undefined && !['user', 'owner', 'admin'].includes(req.body.role)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid role.');
  }
  const removingLastAdmin =
    user.role === 'admin' &&
    user.isActive &&
    ((req.body.role && req.body.role !== 'admin') || req.body.isActive === false);
  if (removingLastAdmin) {
    const activeAdminCount = await User.countDocuments({ role: 'admin', isActive: true });
    if (activeAdminCount <= 1) throw new ApiError(422, 'BUSINESS_RULE', 'The last active administrator cannot be removed.');
  }
  const previousRole = user.role;
  if (req.body.role) user.role = req.body.role;
  if (typeof req.body.isActive === 'boolean') user.isActive = req.body.isActive;
  const demoted = req.body.role && ROLE_RANK[req.body.role] < ROLE_RANK[previousRole];
  if (demoted || req.body.isActive === false) user.refreshTokenHash = undefined;
  await user.save();
  await audit(req.user._id, 'user.updated', 'User', user._id, req.body);
  return success(res, user);
}));

// ---------------------------------------------------------------------------
// Property Moderation & Management (/api/admin/properties)
// ---------------------------------------------------------------------------

// GET /api/admin/properties — paginated property list across moderation statuses
router.get('/properties', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(singleParam(req.query.page)) || 1);
  const limit = 12;
  const query = { deletedAt: null };
  const status = singleParam(req.query.status);
  const search = singleParam(req.query.search);

  if (typeof status === 'string' && ['pending', 'approved', 'rejected', 'inactive', 'sold', 'rented'].includes(status)) {
    query.status = status;
  }
  if (typeof search === 'string' && search.trim()) {
    const pattern = { $regex: escapeRegex(search.trim()), $options: 'i' };
    query.$or = [{ title: pattern }, { city: pattern }, { locality: pattern }];
  }

  const [data, total] = await Promise.all([
    Property.find(query)
      .populate('owner', 'name email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Property.countDocuments(query)
  ]);

  return success(res, data, { total, page, limit, totalPages: Math.ceil(total / limit) });
}));

// PATCH /api/admin/properties/:id/status — approve, reject (with reason), or change status
router.patch('/properties/:id/status', asyncHandler(async (req, res) => {
  const property = await Property.findById(req.params.id);
  if (!property || property.deletedAt) {
    throw new ApiError(404, 'NOT_FOUND', 'Property not found.');
  }

  const status = req.body.status;
  if (!['approved', 'rejected', 'inactive', 'sold', 'rented', 'pending'].includes(status)) {
    throw new ApiError(422, 'BUSINESS_RULE', 'Invalid property status.');
  }
  if (status === 'rejected' && (typeof req.body.rejectionReason !== 'string' || !req.body.rejectionReason.trim())) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'A rejection reason is required.');
  }

  property.status = status;
  property.rejectionReason = status === 'rejected' ? req.body.rejectionReason.trim() : undefined;
  property.reviewedBy = req.user._id;
  property.reviewedAt = new Date();
  await property.save();

  // Promote first-time submitters to 'owner' automatically when their listing is approved
  if (status === 'approved') {
    const owner = await User.findById(property.owner);
    if (owner && owner.role === 'user') {
      owner.role = 'owner';
      await owner.save();
    }
  }

  await audit(req.user._id, `property.${status}`, 'Property', property._id, {
    rejectionReason: property.rejectionReason
  });
  return success(res, property);
}));

// PUT /api/admin/properties/:id — edit any property detail (including featured flag)
router.put('/properties/:id', asyncHandler(async (req, res) => {
  const property = await Property.findById(req.params.id);
  if (!property || property.deletedAt) {
    throw new ApiError(404, 'NOT_FOUND', 'Property not found.');
  }

  const updates = {};
  for (const key of PROPERTY_MUTABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) {
      updates[key] = req.body[key];
    }
  }

  normalizeAndValidatePropertyPayload(updates, { requireAll: false, clearOnEmpty: true });
  if (Object.prototype.hasOwnProperty.call(updates, 'isFeatured')) {
    updates.isFeatured = Boolean(updates.isFeatured);
  }

  Object.assign(property, updates);
  property.priceUnit = property.listingType === 'rent' ? 'per-month' : 'total';
  const area = property.builtUpArea || property.carpetArea;
  property.pricePerSqft = area > 0 ? Math.round(property.price / area) : undefined;

  await property.save();
  await audit(req.user._id, 'property.edited', 'Property', property._id, Object.keys(updates));
  return success(res, property);
}));

// DELETE /api/admin/properties/:id — remove Cloudinary assets and soft-delete property
router.delete('/properties/:id', asyncHandler(async (req, res) => {
  const property = await Property.findById(req.params.id);
  if (!property) {
    throw new ApiError(404, 'NOT_FOUND', 'Property not found.');
  }

  await destroyPropertyImages(property.images);
  property.deletedAt = new Date();
  property.status = 'deleted';
  await property.save();

  await audit(req.user._id, 'property.deleted', 'Property', property._id);
  return success(res, { deleted: true });
}));

// ---------------------------------------------------------------------------
// Enquiries, Settings, Categories & Audit Logs
// ---------------------------------------------------------------------------

/**
 * Shared Mongo filter builder for both paginated enquiry table & CSV export.
 */
function buildEnquiryFilter(queryParams) {
  const query = {};
  const status = singleParam(queryParams.status);
  const search = singleParam(queryParams.search);
  const from = singleParam(queryParams.from);
  const to = singleParam(queryParams.to);

  if (typeof status === 'string' && ['new', 'contacted', 'resolved'].includes(status)) {
    query.status = status;
  }
  if (typeof search === 'string' && search.trim()) {
    const pattern = { $regex: escapeRegex(search.trim()), $options: 'i' };
    query.$or = [{ name: pattern }, { email: pattern }, { message: pattern }, { reference: pattern }];
  }
  if (from || to) {
    query.createdAt = {};
  }
  if (typeof from === 'string' && from.trim()) {
    const fromDate = new Date(from.trim());
    if (Number.isNaN(fromDate.getTime())) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid start date.');
    }
    query.createdAt.$gte = fromDate;
  }
  if (typeof to === 'string' && to.trim()) {
    const rawTo = to.trim();
    const toDate = /^\d{4}-\d{2}-\d{2}$/.test(rawTo)
      ? new Date(`${rawTo}T23:59:59.999Z`)
      : new Date(rawTo);
    if (Number.isNaN(toDate.getTime())) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid end date.');
    }
    query.createdAt.$lte = toDate;
  }
  return query;
}

// GET /api/admin/enquiries — paginated enquiry list with filters
router.get('/enquiries', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(singleParam(req.query.page)) || 1);
  const limit = 12;
  const query = buildEnquiryFilter(req.query);

  const [data, total] = await Promise.all([
    Enquiry.find(query)
      .populate('property', 'title')
      .populate('sender owner', 'name email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Enquiry.countDocuments(query)
  ]);

  return success(res, data, { total, page, limit, totalPages: Math.ceil(total / limit) });
}));

// PATCH /api/admin/enquiries/:id/status — change enquiry status
router.patch('/enquiries/:id/status', asyncHandler(async (req, res) => {
  const enquiry = await Enquiry.findById(req.params.id);
  if (!enquiry) {
    throw new ApiError(404, 'NOT_FOUND', 'Enquiry not found.');
  }
  if (!['new', 'contacted', 'resolved'].includes(req.body.status)) {
    throw new ApiError(422, 'BUSINESS_RULE', 'Invalid status.');
  }

  enquiry.status = req.body.status;
  await enquiry.save();
  await audit(req.user._id, 'enquiry.status', 'Enquiry', enquiry._id, { status: enquiry.status });
  return success(res, enquiry);
}));

// GET /api/admin/enquiries/export.csv — download formula-injection-safe CSV export
router.get('/enquiries/export.csv', asyncHandler(async (req, res) => {
  const query = buildEnquiryFilter(req.query);
  const data = await Enquiry.find(query)
    .populate('property', 'title')
    .populate('sender', 'name email')
    .sort({ createdAt: -1 });

  const rows = [
    ['Reference', 'Name', 'Email', 'Phone', 'Property', 'Status', 'Created'].join(','),
    ...data.map((e) =>
      [e.reference, e.name, e.email, e.phone, e.property?.title || '', e.status, e.createdAt.toISOString()]
        .map(csvSafe)
        .join(',')
    )
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="enquiries.csv"');
  res.send(rows.join('\n'));
}));

// GET & PUT /api/admin/settings — global site configuration values
router.get('/settings', asyncHandler(async (req, res) => success(res, await Settings.find())));

router.put('/settings', asyncHandler(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || !Object.keys(req.body).length) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Provide at least one setting key to update.');
  }

  const entries = Object.entries(req.body);
  await Promise.all(
    entries.map(([key, value]) =>
      Settings.findOneAndUpdate({ key }, { value }, { upsert: true, returnDocument: 'after' })
    )
  );

  await audit(req.user._id, 'settings.updated', 'Settings', 'platform', req.body);
  return success(res, await Settings.find());
}));

// GET & PUT /api/admin/categories — configurable property categories and amenities
router.get('/categories', asyncHandler(async (req, res) => {
  const [categorySetting, amenitySetting] = await Promise.all([
    Settings.findOne({ key: 'categories' }),
    Settings.findOne({ key: 'amenities' })
  ]);

  return success(res, {
    categories: categorySetting?.value || ['Apartment', 'Independent House', 'Villa', 'Plot', 'Commercial'],
    amenities: amenitySetting?.value || ['Parking', 'Lift', 'Power Backup', 'Security', 'Swimming Pool', 'Gym', 'Garden', 'Air Conditioning']
  });
}));

router.put('/categories', asyncHandler(async (req, res) => {
  if (!Array.isArray(req.body.categories) || !Array.isArray(req.body.amenities)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Categories and amenities must be arrays.');
  }

  const categories = req.body.categories.map((v) => String(v || '').trim()).filter(Boolean);
  const amenities = req.body.amenities.map((v) => String(v || '').trim()).filter(Boolean);
  if (!categories.length || !amenities.length) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Provide at least one category and one amenity.');
  }

  await Promise.all([
    Settings.findOneAndUpdate({ key: 'categories' }, { value: categories }, { upsert: true }),
    Settings.findOneAndUpdate({ key: 'amenities' }, { value: amenities }, { upsert: true })
  ]);

  await audit(req.user._id, 'categories.updated', 'Settings', 'categories', { categories, amenities });
  return success(res, { categories, amenities });
}));

// GET /api/admin/audit-logs — chronological log of admin actions
router.get('/audit-logs', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(singleParam(req.query.page)) || 1);
  const limit = 20;

  const [data, total] = await Promise.all([
    AuditLog.find()
      .populate('actor', 'name email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    AuditLog.countDocuments()
  ]);

  return success(res, data, { total, page, limit, totalPages: Math.ceil(total / limit) });
}));

export default router;
