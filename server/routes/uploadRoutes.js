import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { success } from '../utils/response.js';
import { ApiError } from '../utils/apiError.js';
import { getCloudinary, isCloudinaryConfigured } from '../utils/cloudinary.js';

const router = Router();

// Keep uploads in memory briefly (max 5 MB each, up to 12 files) before streaming to Cloudinary
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 12 }
});

const uploadLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skip: () => env.NODE_ENV === 'test',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many upload requests. Please try again later.', details: [] }
  }
});

// POST /api/uploads/images — verify image headers + magic bytes and stream to the user's Cloudinary folder
router.post('/images', requireAuth, uploadLimit, upload.array('images', 12), asyncHandler(async (req, res) => {
  if (!req.files?.length) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'No image files were provided.');
  }

  // Verify both declared MIME type and binary file signature (prevents disguised file uploads)
  const { fileTypeFromBuffer } = await import('file-type');
  for (const file of req.files) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Only JPEG, PNG, and WebP images are supported.');
    }
    const detected = await fileTypeFromBuffer(file.buffer);
    if (!detected || !['jpg', 'png', 'webp'].includes(detected.ext)) {
      throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'The file contents do not match a supported image.');
    }
  }

  if (!isCloudinaryConfigured()) {
    throw new ApiError(503, 'UPLOAD_UNAVAILABLE', 'Cloudinary is not configured. Add the Cloudinary environment variables.');
  }

  const cloudinary = getCloudinary();
  const folder = `${env.CLOUDINARY_FOLDER}/${req.user._id}`;

  const files = await Promise.all(
    req.files.map(
      (file) =>
        new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            { folder, resource_type: 'image', public_id: `property-${crypto.randomBytes(8).toString('hex')}` },
            (error, result) => {
              if (error || !result?.secure_url) {
                return reject(new ApiError(502, 'UPLOAD_FAILED', error?.message || 'Unable to upload image.'));
              }
              return resolve({
                url: result.secure_url,
                publicId: result.public_id,
                width: result.width,
                height: result.height
              });
            }
          );
          stream.end(file.buffer);
        })
    )
  );

  return success(res, files, {}, 201);
}));

// DELETE /api/uploads/images/* — delete an uploaded photo if owned by this user or an admin
router.delete('/images/{*publicId}', requireAuth, asyncHandler(async (req, res) => {
  const raw = Array.isArray(req.params.publicId) ? req.params.publicId.join('/') : req.params.publicId;
  const publicId = String(raw || '').replace(/^\/+/, '');
  if (!publicId || publicId.includes('..') || publicId.includes('\\')) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Public image ID is required.');
  }

  const ownerPrefix = `${env.CLOUDINARY_FOLDER}/${req.user._id}/`;
  if (req.user.role !== 'admin' && !publicId.startsWith(ownerPrefix)) {
    throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to delete this image.');
  }

  if (!isCloudinaryConfigured()) {
    throw new ApiError(503, 'UPLOAD_UNAVAILABLE', 'Cloudinary is not configured.');
  }

  const cloudinary = getCloudinary();
  await cloudinary.uploader.destroy(publicId, { invalidate: true });
  return success(res, { deleted: true });
}));

export default router;
