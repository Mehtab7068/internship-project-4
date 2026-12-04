import { Router } from 'express';
import crypto from 'node:crypto';
import Enquiry from '../models/Enquiry.js';
import Property from '../models/Property.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { success } from '../utils/response.js';
import { ApiError } from '../utils/apiError.js';

const router = Router();

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// POST /api/enquiries — send an enquiry to a property owner (prevents duplicate 24h spam)
router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const property = await Property.findById(req.body.propertyId);
    if (!property || property.status !== 'approved' || property.deletedAt) {
      throw new ApiError(404, 'NOT_FOUND', 'Property not found.');
    }

    if (String(property.owner) === String(req.user._id)) {
      throw new ApiError(422, 'BUSINESS_RULE', 'You cannot enquire on your own listing.');
    }

    // Prevent duplicate unresolved enquiries on the same listing within 24 hours
    const sinceYesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const duplicate = await Enquiry.findOne({
      property: property._id,
      sender: req.user._id,
      status: { $ne: 'resolved' },
      createdAt: { $gte: sinceYesterday }
    });

    if (duplicate) {
      throw new ApiError(
        409,
        'CONFLICT',
        'You already sent an open enquiry for this property within the last 24 hours.'
      );
    }

    const name = cleanString(req.body.name);
    const email = cleanString(req.body.email);
    const phone = cleanString(req.body.phone);
    const message = cleanString(req.body.message);

    const isValid =
      name &&
      name.length <= 120 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      phone &&
      phone.length <= 30 &&
      message &&
      message.length <= 500;

    if (!isValid) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Please provide all enquiry details.');
    }

    const reference = `HM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const enquiry = await Enquiry.create({
      property: property._id,
      sender: req.user._id,
      owner: property.owner,
      name,
      email,
      phone,
      message,
      reference
    });

    return success(res, { reference: enquiry.reference, status: enquiry.status }, {}, 201);
  })
);

// GET /api/enquiries/my-enquiries — enquiries submitted by the signed-in user
router.get(
  '/my-enquiries',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await Enquiry.find({ sender: req.user._id })
      .populate('property', 'title slug coverImage city locality status')
      .sort({ createdAt: -1 });
    return success(res, data);
  })
);

// GET /api/enquiries/received — enquiries received on the owner's properties
router.get(
  '/received',
  requireAuth,
  requireRole('owner', 'admin'),
  asyncHandler(async (req, res) => {
    const data = await Enquiry.find({ owner: req.user._id })
      .populate('property', 'title slug coverImage')
      .populate('sender', 'name email phone')
      .sort({ createdAt: -1 });
    return success(res, data);
  })
);

// PATCH /api/enquiries/:id/status — update lead progress ('new', 'contacted', 'resolved')
router.patch(
  '/:id/status',
  requireAuth,
  requireRole('owner', 'admin'),
  asyncHandler(async (req, res) => {
    const enquiry = await Enquiry.findById(req.params.id);
    if (
      !enquiry ||
      (req.user.role !== 'admin' && String(enquiry.owner) !== String(req.user._id))
    ) {
      throw new ApiError(404, 'NOT_FOUND', 'Enquiry not found.');
    }

    if (!['new', 'contacted', 'resolved'].includes(req.body.status)) {
      throw new ApiError(422, 'BUSINESS_RULE', 'Invalid enquiry status.');
    }

    enquiry.status = req.body.status;
    if (req.body.status === 'contacted') {
      enquiry.ownerNotedAt = new Date();
    }

    await enquiry.save();
    return success(res, enquiry);
  })
);

export default router;
