import { env } from '../config/env.js';
import { errorResponse } from '../utils/response.js';

/**
 * Fallback handler for unknown API endpoints.
 */
export function notFound(req, res) {
  return errorResponse(res, 404, 'NOT_FOUND', 'The requested resource was not found.');
}

/**
 * Central Express error handler. Converts malformed JSON, Multer file upload
 * limits, Mongoose validation/duplicate errors, and custom ApiErrors into a
 * uniform JSON response shape.
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err.type === 'entity.parse.failed') {
    return errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid JSON request body.');
  }

  // Multer upload limits
  if (err.code === 'LIMIT_FILE_SIZE') {
    return errorResponse(res, 413, 'FILE_TOO_LARGE', 'An uploaded file exceeds the 5 MB limit.');
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
    return errorResponse(res, 400, 'VALIDATION_ERROR', 'Too many upload files were provided.');
  }

  // Mongoose schema, duplicate index, and malformed ObjectId errors
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return errorResponse(res, 400, 'VALIDATION_ERROR', 'Validation failed.', messages);
  }
  if (err.code === 11000) {
    return errorResponse(res, 409, 'CONFLICT', 'A record with these details already exists.');
  }
  if (err.name === 'CastError') {
    return errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid ID.');
  }

  const status = err.status || 500;
  const code = err.code || 'INTERNAL_ERROR';
  const message =
    status === 500 && env.NODE_ENV === 'production'
      ? 'An internal server error occurred.'
      : err.message || 'An internal server error occurred.';

  return errorResponse(res, status, code, message, err.details || []);
}
