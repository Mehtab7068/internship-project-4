import { Router } from 'express';
import Favorite from '../models/Favorite.js';
import Property from '../models/Property.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { success } from '../utils/response.js';

import { ApiError } from '../utils/apiError.js';

const router = Router();
router.use(requireAuth);

// Hide owner contact details & full street address from public shortlist cards
const PUBLIC_SELECT = '-contactName -contactPhone -contactEmail -address';

/**
 * Returns IDs of the user's favorited properties that are still approved
 * and not soft-deleted (prevents stale/rejected listings from appearing).
 */
async function getApprovedFavoritePropertyIds(userId) {
  const favoriteIds = await Favorite.find({ user: userId }).distinct('property');
  return Property.find({
    _id: { $in: favoriteIds },
    status: 'approved',
    deletedAt: null
  }).distinct('_id');
}

// GET /api/favorites/ids — lightweight array of saved property ID strings
router.get(
  '/ids',
  asyncHandler(async (req, res) => {
    const approvedIds = await getApprovedFavoritePropertyIds(req.user._id);
    return success(res, approvedIds.map(String));
  })
);

// GET /api/favorites — paginated list of saved properties with card details
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = 12;

    const approvedIds = await getApprovedFavoritePropertyIds(req.user._id);
    const filter = { user: req.user._id, property: { $in: approvedIds } };

    const [items, total] = await Promise.all([
      Favorite.find(filter)
        .populate({
          path: 'property',
          select: PUBLIC_SELECT,
          populate: { path: 'owner', select: 'name' }
        })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Favorite.countDocuments(filter)
    ]);

    const cards = items
      .filter((item) => item.property)
      .map((item) => ({ ...item.property.toObject(), savedAt: item.createdAt }));

    return success(res, cards, {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    });
  })
);

// POST /api/favorites/:propertyId — add an approved listing to saved homes
router.post(
  '/:propertyId',
  asyncHandler(async (req, res) => {
    const property = await Property.findOne({
      _id: req.params.propertyId,
      status: 'approved',
      deletedAt: null
    });

    if (!property) {
      throw new ApiError(404, 'NOT_FOUND', 'Property not found.');
    }

    const existing = await Favorite.findOne({
      user: req.user._id,
      property: property._id
    });

    if (existing) {
      return success(res, { propertyId: String(property._id), saved: true });
    }

    await Favorite.create({ user: req.user._id, property: property._id });
    return success(res, { propertyId: String(property._id), saved: true }, {}, 201);
  })
);

// DELETE /api/favorites/:propertyId — remove a property from saved homes
router.delete(
  '/:propertyId',
  asyncHandler(async (req, res) => {
    await Favorite.deleteOne({
      user: req.user._id,
      property: req.params.propertyId
    });
    return success(res, { propertyId: req.params.propertyId, saved: false });
  })
);

export default router;
