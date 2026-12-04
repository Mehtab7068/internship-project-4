import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { success } from '../utils/response.js';
import { ApiError } from '../utils/apiError.js';
import { issueCsrf } from '../middleware/csrf.js';

const router = Router();

// Strict rate limit on login/registration/forgot-password to slow brute-force attempts
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skip: () => env.NODE_ENV === 'test',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please try again later.', details: [] }
  }
});

// ---------------------------------------------------------------------------
// Token & Cookie Helpers
// ---------------------------------------------------------------------------

function createAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, session: crypto.randomBytes(8).toString('hex') },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' }
  );
}

function createRefreshToken(user) {
  return jwt.sign(
    { sub: user.id, jti: crypto.randomBytes(16).toString('hex') },
    env.JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
}

/**
 * Hashes refresh tokens with SHA-256 before storing in MongoDB (bcrypt
 * truncates at 72 bytes, whereas JWTs are much longer).
 */
function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function verifyRefreshTokenHash(token, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') {
    return false;
  }
  const candidate = Buffer.from(hashRefreshToken(token), 'utf8');
  const stored = Buffer.from(storedHash, 'utf8');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

function setAuthCookies(res, access, refresh) {
  const secure = env.COOKIE_SECURE === 'true';
  res.cookie('homora_access', access, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: 15 * 60 * 1000
  });
  res.cookie('homora_refresh', refresh, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/auth/refresh',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive
  };
}

function isStrongPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password)
  );
}

/**
 * Generates fresh access + refresh tokens, saves the rotated refresh token hash
 * on the user document, and attaches HTTP-only cookies on the response.
 */
async function issueSessionTokens(res, user) {
  const access = createAccessToken(user);
  const refresh = createRefreshToken(user);
  user.refreshTokenHash = hashRefreshToken(refresh);
  await user.save();
  setAuthCookies(res, access, refresh);
}

// ---------------------------------------------------------------------------
// Auth Endpoints (/api/auth/*)
// ---------------------------------------------------------------------------

// Issue readable CSRF cookie so frontend POST/PUT/PATCH/DELETE calls pass csrfGuard
router.get('/csrf', issueCsrf);

// POST /api/auth/register — create a new buyer/seeker account and sign them in
router.post(
  '/register',
  authLimit,
  asyncHandler(async (req, res) => {
    const { name, email, phone, password } = req.body;

    if (typeof name !== 'string' || !name.trim()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Enter your full name.');
    }
    if (name.trim().length > 120) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Name must be 120 characters or fewer.');
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Enter a valid email address.');
    }
    if (typeof phone !== 'string' || !/^(?:\+?91[\s-]?)?[6-9]\d{9}$/.test(phone.trim())) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Enter a valid Indian mobile number with 10 digits (optionally prefixed by +91).'
      );
    }
    if (!isStrongPassword(password)) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Password must be at least 8 characters and include at least one letter and one number.'
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = phone.trim().replace(/^(?:\+?91[\s-]?)/, '+91');

    if (await User.findOne({ email: normalizedEmail })) {
      throw new ApiError(409, 'CONFLICT', 'An account with this email already exists.');
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      passwordHash: await bcrypt.hash(password, 12)
    });

    await issueSessionTokens(res, user);
    return success(res, serializeUser(user), {}, 201);
  })
);

// POST /api/auth/login — verify credentials and rotate session cookies
router.post(
  '/login',
  authLimit,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Email or password is incorrect.');
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
      '+passwordHash +refreshTokenHash'
    );
    const passwordMatches = user ? await bcrypt.compare(password, user.passwordHash) : false;

    if (!user || !user.isActive || !passwordMatches) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Email or password is incorrect.');
    }

    user.lastLoginAt = new Date();
    await issueSessionTokens(res, user);
    return success(res, serializeUser(user));
  })
);

// POST /api/auth/refresh — verify refresh cookie and rotate both tokens
router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const oldToken = req.cookies?.homora_refresh;
    if (!oldToken) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired.');
    }

    let payload;
    try {
      payload = jwt.verify(oldToken, env.JWT_REFRESH_SECRET);
    } catch {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired.');
    }

    const user = await User.findById(payload.sub).select('+refreshTokenHash');
    if (!user || !user.isActive || !verifyRefreshTokenHash(oldToken, user.refreshTokenHash)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired.');
    }

    await issueSessionTokens(res, user);
    return success(res, serializeUser(user));
  })
);

// POST /api/auth/logout — revoke stored refresh token hash and clear cookies
router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const token = req.cookies?.homora_access;
    if (token) {
      try {
        const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { ignoreExpiration: true });
        if (payload?.sub) {
          await User.updateOne({ _id: payload.sub }, { $unset: { refreshTokenHash: 1 } });
        }
      } catch {
        // Ignore malformed token during logout and still clear browser cookies.
      }
    }

    const secure = env.COOKIE_SECURE === 'true';
    res.clearCookie('homora_access', { httpOnly: true, secure, sameSite: 'lax' });
    res.clearCookie('homora_refresh', {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/api/auth/refresh'
    });
    return success(res, { loggedOut: true });
  })
);

// GET /api/auth/me — return currently authenticated user's profile
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => success(res, serializeUser(req.user)))
);

// POST /api/auth/forgot-password — generate a 30-minute reset link (logged cleanly on server)
router.post(
  '/forgot-password',
  authLimit,
  asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
    const user = email ? await User.findOne({ email }).select('+passwordResetTokenHash') : null;

    if (user && user.isActive) {
      const token = crypto.randomBytes(32).toString('hex');
      user.passwordResetTokenHash = crypto.createHash('sha256').update(token).digest('hex');
      user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await user.save();
      console.log(`[HOMORA] Password reset link: ${env.CLIENT_ORIGIN}/reset-password?token=${token}`);
    }

    // Always return the same generic message so attackers cannot probe registered emails
    return success(res, {
      message: 'If an account exists, password reset instructions have been sent.'
    });
  })
);

// POST /api/auth/reset-password — validate token, update password hash, and invalidate old sessions
router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    if (typeof req.body?.token !== 'string' || !req.body.token.trim()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'This reset link is invalid or has expired.');
    }

    const tokenHash = crypto.createHash('sha256').update(req.body.token.trim()).digest('hex');
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      isActive: true
    }).select('+passwordHash');

    if (!user) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'This reset link is invalid or has expired.');
    }

    if (!isStrongPassword(req.body?.password)) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Password must be at least 8 characters and include at least one letter and one number.'
      );
    }

    user.passwordHash = await bcrypt.hash(req.body.password, 12);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    user.refreshTokenHash = undefined;
    await user.save();

    return success(res, { message: 'Password reset successfully.' });
  })
);

export default router;
