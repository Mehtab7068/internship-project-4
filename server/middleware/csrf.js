import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Issues a double-submit CSRF token in both a readable cookie and JSON payload
 * so the frontend can attach it as the X-CSRF-Token header.
 */
export function issueCsrf(req, res) {
  const token = crypto.randomBytes(32).toString('hex');

  res.cookie('homora_csrf', token, {
    httpOnly: false,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE === 'true'
  });

  res.json({ success: true, data: { csrfToken: token }, meta: {} });
}

/**
 * Protects state-changing routes (POST, PUT, PATCH, DELETE) by verifying that
 * the X-CSRF-Token header matches the homora_csrf cookie.
 */
export function csrfGuard(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }

  const header = req.get('X-CSRF-Token');
  if (!header || !req.cookies?.homora_csrf || header !== req.cookies.homora_csrf) {
    return res.status(403).json({
      success: false,
      error: { code: 'CSRF_ERROR', message: 'Invalid CSRF token.', details: [] }
    });
  }

  next();
}
