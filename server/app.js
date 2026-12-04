import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import authRoutes from './routes/authRoutes.js';
import propertyRoutes from './routes/propertyRoutes.js';
import favoriteRoutes from './routes/favoriteRoutes.js';
import enquiryRoutes from './routes/enquiryRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import { csrfGuard } from './middleware/csrf.js';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

/**
 * Recursively strips MongoDB operator keys (keys starting with "$" or containing ".")
 * from incoming request bodies to prevent NoSQL operator injection.
 */
function sanitizeValue(value) {
  if (!value || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete value[key];
    } else {
      value[key] = sanitizeValue(value[key]);
    }
  }
  return value;
}

/**
 * Builds and configures the Express application with security middleware,
 * body sanitization, rate limiting, and all API route modules.
 */
export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = env.CLIENT_ORIGIN
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  // Set HTTP security headers and allow images/styles from Cloudinary, OSM maps, and Google Fonts
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: [
            "'self'",
            'data:',
            'https://res.cloudinary.com',
            'https://*.tile.openstreetmap.org',
            'https://images.unsplash.com'
          ],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          connectSrc: ["'self'", ...allowedOrigins]
        }
      }
    })
  );

  // Allow cookie-based requests from trusted frontend origins
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));

  // Clean request body before any route reads it
  app.use((req, res, next) => {
    if (req.body && typeof req.body === 'object') {
      sanitizeValue(req.body);
    } else {
      req.body = {};
    }
    next();
  });

  if (env.NODE_ENV !== 'test') {
    app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  }

  // General API rate limit (disabled in test runs)
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      skip: () => env.NODE_ENV === 'test',
      standardHeaders: 'draft-8',
      legacyHeaders: false
    })
  );

  // Auth routes include /csrf, which issues the CSRF cookie for state-changing requests
  app.use('/api/auth', authRoutes);
  app.use(csrfGuard);

  // Protected & public domain routes
  app.use('/api/properties', propertyRoutes);
  app.use('/api/favorites', favoriteRoutes);
  app.use('/api/enquiries', enquiryRoutes);
  app.use('/api/uploads', uploadRoutes);
  app.use('/api/admin', adminRoutes);

  // 404 fallback and centralized JSON error handler
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
