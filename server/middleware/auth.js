import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

/**
 * Reads the HTTP-only access cookie, verifies the JWT, and attaches the active
 * user document to req.user before passing control to protected routes.
 */
export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.homora_access;
    if (!token) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
    const user = await User.findById(payload.sub);

    if (!user || !user.isActive) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err.status ? err : new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.'));
  }
}

/**
 * Restricts route access to users whose role matches one of the allowed roles
 * (for example, 'owner' or 'admin'). Must run after requireAuth.
 */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(
        new ApiError(403, 'FORBIDDEN', 'You do not have permission to perform this action.')
      );
    }
    next();
  };
}
