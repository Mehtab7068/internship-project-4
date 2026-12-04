import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import crypto from 'node:crypto';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const destroyPropertyImagesMock = vi.fn(async () => {});
const cloudinaryDestroyMock = vi.fn(async () => ({ result: 'ok' }));

vi.mock('../utils/cloudinary.js', () => ({
  isCloudinaryConfigured: () => true,
  destroyPropertyImages: (...args) => destroyPropertyImagesMock(...args),
  getCloudinary: () => ({
    uploader: {
      upload_stream: (options, callback) => {
        const stream = new PassThrough();
        stream.on('finish', () => {
          callback(null, {
            secure_url: `https://res.cloudinary.com/demo/image/upload/${options.folder}/${options.public_id}.png`,
            public_id: `${options.folder}/${options.public_id}`,
            width: 1200,
            height: 800
          });
        });
        return stream;
      },
      destroy: (...args) => cloudinaryDestroyMock(...args)
    }
  })
}));

import { createApp } from '../app.js';
import User from '../models/User.js';
import Property from '../models/Property.js';
import Enquiry from '../models/Enquiry.js';
import Favorite from '../models/Favorite.js';
import AuditLog from '../models/AuditLog.js';
import Settings from '../models/Settings.js';

const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

let mongo;
let app;

function extractCookieJar(setCookieHeaders = [], existing = {}) {
  const jar = { ...existing };
  for (const raw of setCookieHeaders) {
    const [pair] = raw.split(';');
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const val = pair.slice(eqIdx + 1).trim();
    if (!val || /Max-Age=0/i.test(raw)) delete jar[name];
    else jar[name] = val;
  }
  return jar;
}

function cookieHeader(jar) {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function createAuthedClient({ name, email, phone = '9876543210', password = 'Password123', role }) {
  const reg = await request(app).post('/api/auth/register').send({ name, email, phone, password });
  expect(reg.status).toBe(201);
  if (role && role !== 'user') {
    await User.updateOne({ email: email.toLowerCase() }, { role });
  }
  const login = await request(app).post('/api/auth/login').send({ email, password });
  expect(login.status).toBe(200);
  const csrf = await request(app).get('/api/auth/csrf');
  expect(csrf.status).toBe(200);
  const jar = extractCookieJar([...(login.headers['set-cookie'] || []), ...(csrf.headers['set-cookie'] || [])]);
  return {
    user: login.body.data,
    jar,
    csrfToken: csrf.body.data.csrfToken
  };
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe('HOMORA End-to-End Flows', () => {
  describe('Auth, Token Rotation, Password Reset, Suspension & Role Sync', () => {
    it('completes register -> login -> CSRF -> /me -> refresh rotation -> logout -> forgot/reset password', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Priya Nair',
        email: 'priya.auth@homora.dev',
        phone: '+91 9811122233',
        password: 'Password123',
        role: 'admin'
      });
      expect(reg.status).toBe(201);
      expect(reg.body.data.role).toBe('user');

      const dup = await request(app).post('/api/auth/register').send({
        name: 'Priya Duplicate',
        email: 'PRIYA.AUTH@homora.dev',
        phone: '9811122233',
        password: 'Password123'
      });
      expect(dup.status).toBe(409);

      const csrfRes = await request(app).get('/api/auth/csrf');
      expect(csrfRes.status).toBe(200);
      const csrfToken = csrfRes.body.data.csrfToken;
      let jar = extractCookieJar([...(reg.headers['set-cookie'] || []), ...(csrfRes.headers['set-cookie'] || [])]);

      const noCsrf = await request(app).post('/api/properties').set('Cookie', cookieHeader(jar)).send({ title: 'Blocked' });
      expect(noCsrf.status).toBe(403);
      expect(noCsrf.body.error.code).toBe('CSRF_ERROR');

      const meRes = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(jar));
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.email).toBe('priya.auth@homora.dev');

      // Verify Helmet CSP & CORS origin allowlist headers
      const corsAllowed = await request(app).get('/api/properties').set('Origin', 'http://localhost:5173');
      expect(corsAllowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(corsAllowed.headers['content-security-policy']).toContain("default-src 'self'");
      const corsBlocked = await request(app).get('/api/properties').set('Origin', 'https://evil.example');
      expect(corsBlocked.headers['access-control-allow-origin']).toBeUndefined();

      // Verify empty/no-body POST does not crash with 500
      const emptyPost = await request(app)
        .post('/api/properties')
        .set('Cookie', cookieHeader(jar))
        .set('X-CSRF-Token', csrfToken);
      expect(emptyPost.status).toBe(400);

      const firstRefreshCookie = jar.homora_refresh;
      const refreshRes = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(jar));
      expect(refreshRes.status).toBe(200);
      jar = extractCookieJar(refreshRes.headers['set-cookie'], jar);
      expect(jar.homora_refresh).toBeTruthy();

      // Replaying old refresh token must fail after rotation
      const replayRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `homora_refresh=${firstRefreshCookie}`);
      expect(replayRes.status).toBe(401);

      const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(jar));
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.data.loggedOut).toBe(true);

      // Refresh after logout must fail because refreshTokenHash was unset
      const refreshAfterLogout = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `homora_refresh=${jar.homora_refresh}`);
      expect(refreshAfterLogout.status).toBe(401);

      // Forgot password & reset password
      const forgotRes = await request(app).post('/api/auth/forgot-password').send({ email: 'priya.auth@homora.dev' });
      expect(forgotRes.status).toBe(200);

      const rawResetToken = 'manual-reset-token-' + crypto.randomBytes(8).toString('hex');
      const resetHash = crypto.createHash('sha256').update(rawResetToken).digest('hex');
      await User.updateOne(
        { email: 'priya.auth@homora.dev' },
        { passwordResetTokenHash: resetHash, passwordResetExpiresAt: new Date(Date.now() + 10 * 60 * 1000) }
      );

      const weakReset = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawResetToken, password: 'short' });
      expect(weakReset.status).toBe(400);

      const resetRes = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawResetToken, password: 'NewPassword456' });
      expect(resetRes.status).toBe(200);

      const oldLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'priya.auth@homora.dev', password: 'Password123' });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'priya.auth@homora.dev', password: 'NewPassword456' });
      expect(newLogin.status).toBe(200);
    });

    it('rejects suspended users across login, /me, refresh, and forgot-password', async () => {
      const client = await createAuthedClient({ name: 'Suspended User', email: 'suspended@homora.dev' });
      await User.updateOne({ email: 'suspended@homora.dev' }, { isActive: false });

      const me = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(client.jar));
      expect(me.status).toBe(401);

      const refresh = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(client.jar));
      expect(refresh.status).toBe(401);

      const login = await request(app).post('/api/auth/login').send({ email: 'suspended@homora.dev', password: 'Password123' });
      expect(login.status).toBe(401);

      await request(app).post('/api/auth/forgot-password').send({ email: 'suspended@homora.dev' });
      const userDoc = await User.findOne({ email: 'suspended@homora.dev' }).select('+passwordResetTokenHash');
      expect(userDoc.passwordResetTokenHash).toBeUndefined();
    });
  });

  describe('Public Properties: Search, Filters, Sorting, Detail, Views & Privacy', () => {
    let seedOwner;
    let propA;
    let propB;
    let propC;
    let pendingProp;

    beforeAll(async () => {
      await Property.deleteMany({});
      seedOwner = await User.create({ name: 'Public Catalog Owner', email: 'catalog-owner@homora.dev', passwordHash: 'hash', role: 'owner' });
      propA = await Property.create({
        title: 'Sunlit Villa in Gomti Nagar',
        slug: 'sunlit-villa-gomti-' + Date.now(),
        description: 'A spacious sunlit luxury villa with landscaped garden, modular kitchen and private terrace.',
        listingType: 'sale',
        category: 'villa',
        price: 18500000,
        city: 'Lucknow',
        locality: 'Gomti Nagar',
        address: 'Plot 7 Secret Enclave',
        bedrooms: 5,
        bathrooms: 5,
        builtUpArea: 3200,
        furnishing: 'fully-furnished',
        availability: 'ready',
        amenities: ['Parking', 'Garden', 'Security'],
        isFeatured: true,
        status: 'approved',
        owner: seedOwner._id,
        contactName: 'Hidden Owner A',
        contactPhone: '+91 9999900001',
        contactEmail: 'hidden-a@homora.dev'
      });
      propB = await Property.create({
        title: 'Modern Apartment in Sector 62',
        slug: 'modern-apt-sec62-' + Date.now(),
        description: 'A comfortable modern two-bedroom apartment close to metro transit and office parks.',
        listingType: 'rent',
        category: 'apartment',
        price: 28000,
        priceUnit: 'per-month',
        rentDeposit: 56000,
        city: 'Noida',
        locality: 'Sector 62',
        bedrooms: 2,
        bathrooms: 2,
        builtUpArea: 1150,
        furnishing: 'semi-furnished',
        availability: 'under-construction',
        amenities: ['Parking', 'Lift'],
        isFeatured: true,
        status: 'approved',
        owner: seedOwner._id
      });
      propC = await Property.create({
        title: 'Commercial Studio in Whitefield',
        slug: 'comm-whitefield-' + Date.now(),
        description: 'Flexible commercial office space located on the main avenue with high footfall and power backup.',
        listingType: 'sale',
        category: 'commercial',
        price: 7500000,
        city: 'Bengaluru',
        locality: 'Whitefield',
        bedrooms: 1,
        bathrooms: 1,
        builtUpArea: 1800,
        furnishing: 'unfurnished',
        availability: 'ready',
        amenities: ['Parking', 'Power Backup'],
        isFeatured: false,
        status: 'approved',
        owner: seedOwner._id
      });
      pendingProp = await Property.create({
        title: 'Hidden Pending Home',
        slug: 'hidden-pending-' + Date.now(),
        description: 'A pending property listing that should never appear in public endpoints or facets.',
        listingType: 'sale',
        category: 'plot',
        price: 4500000,
        city: 'Mumbai',
        locality: 'Bandra',
        builtUpArea: 1400,
        status: 'pending',
        isFeatured: true,
        owner: seedOwner._id
      });
    });

    it('supports /featured, /facets, /suggest safely without leaking non-approved data', async () => {
      const feat = await request(app).get('/api/properties/featured');
      expect(feat.status).toBe(200);
      expect(feat.body.data.map((p) => p._id)).toContain(String(propA._id));
      expect(feat.body.data.map((p) => p._id)).not.toContain(String(pendingProp._id));
      expect(JSON.stringify(feat.body)).not.toContain('hidden-a@homora.dev');

      const facets = await request(app).get('/api/properties/facets');
      expect(facets.status).toBe(200);
      expect(facets.body.data.cities.map((c) => c._id)).not.toContain('Mumbai');

      const suggest = await request(app).get('/api/properties/suggest?q=Gomti');
      expect(suggest.status).toBe(200);
      expect(suggest.body.data).toContain('Lucknow');

      // 50-char special-regex stress test on /suggest
      const evilSuggest = await request(app).get('/api/properties/suggest?q=' + encodeURIComponent('$'.repeat(60)));
      expect(evilSuggest.status).toBe(200);
    });

    it('filters by all query parameters, sorts, validates invalid ranges, and omits private fields on detail', async () => {
      const f1 = await request(app).get('/api/properties?listingType=sale&category=villa&city=Lucknow&locality=Gomti&minPrice=10000000&maxPrice=25000000&minArea=2000&maxArea=4000&bhk=5&furnishing=fully-furnished&availability=ready&amenities=Parking,Garden');
      expect(f1.status).toBe(200);
      expect(f1.body.data.length).toBe(1);
      expect(f1.body.data[0]._id).toBe(String(propA._id));

      const sortPriceAsc = await request(app).get('/api/properties?sort=price-asc');
      expect(sortPriceAsc.status).toBe(200);
      expect(sortPriceAsc.body.data.map((p) => p._id)).toEqual([String(propB._id), String(propC._id), String(propA._id)]);

      const sortAreaDesc = await request(app).get('/api/properties?sort=area-desc');
      expect(sortAreaDesc.status).toBe(200);
      expect(sortAreaDesc.body.data[0]._id).toBe(String(propA._id));

      const badRange = await request(app).get('/api/properties?minPrice=500000&maxPrice=100000');
      expect(badRange.status).toBe(400);

      const badArea = await request(app).get('/api/properties?minArea=3000&maxArea=1000');
      expect(badArea.status).toBe(400);

      const badFurnishing = await request(app).get('/api/properties?furnishing=broken');
      expect(badFurnishing.status).toBe(400);

      const badAvailability = await request(app).get('/api/properties?availability=broken');
      expect(badAvailability.status).toBe(400);

      // Detail by ID and Slug increments views and omits private contact fields
      const byId = await request(app).get(`/api/properties/${propA._id}`);
      expect(byId.status).toBe(200);
      expect(byId.body.data.views).toBe(1);
      expect(byId.body.data.contactEmail).toBeUndefined();
      expect(byId.body.data.contactPhone).toBeUndefined();
      expect(byId.body.data.address).toBeUndefined();

      const bySlug = await request(app).get(`/api/properties/${propA.slug}`);
      expect(bySlug.status).toBe(200);
      expect(bySlug.body.data.views).toBe(2);

      const pendingDetail = await request(app).get(`/api/properties/${pendingProp._id}`);
      expect(pendingDetail.status).toBe(404);
    });
  });

  describe('Favorites & Enquiries Lifecycle', () => {
    let buyerClient;
    let ownerClient;
    let otherOwnerClient;
    let listedProp;

    beforeAll(async () => {
      buyerClient = await createAuthedClient({ name: 'Buyer One', email: 'buyer1@homora.dev' });
      ownerClient = await createAuthedClient({ name: 'Seller One', email: 'seller1@homora.dev', role: 'owner' });
      otherOwnerClient = await createAuthedClient({ name: 'Seller Two', email: 'seller2@homora.dev', role: 'owner' });

      listedProp = await Property.create({
        title: 'Fav & Enquiry Apartment',
        slug: 'fav-enq-apt-' + Date.now(),
        description: 'Bright corner apartment with unobstructed park views and dedicated basement parking.',
        listingType: 'sale',
        category: 'apartment',
        price: 6200000,
        city: 'Noida',
        locality: 'Sector 76',
        address: 'Flat 901 Private Wing',
        contactPhone: '+91 9810000009',
        contactEmail: 'seller1-private@homora.dev',
        status: 'approved',
        owner: ownerClient.user.id
      });
    });

    it('adds, lists with pagination, checks /ids, and removes favorites', async () => {
      const add1 = await request(app)
        .post(`/api/favorites/${listedProp._id}`)
        .set('Cookie', cookieHeader(buyerClient.jar))
        .set('X-CSRF-Token', buyerClient.csrfToken);
      expect(add1.status).toBe(201);

      // Idempotent re-add returns 200
      const addAgain = await request(app)
        .post(`/api/favorites/${listedProp._id}`)
        .set('Cookie', cookieHeader(buyerClient.jar))
        .set('X-CSRF-Token', buyerClient.csrfToken);
      expect(addAgain.status).toBe(200);

      // Create 12 more approved favorites to verify pagination
      const extraProps = await Property.insertMany(
        Array.from({ length: 12 }, (_, idx) => ({
          title: `Extra Fav Home ${idx + 1}`,
          slug: `extra-fav-home-${idx}-${Date.now()}`,
          description: 'Well-ventilated residence in a gated community with round-the-clock security.',
          listingType: 'sale',
          category: 'apartment',
          price: 4000000 + idx * 100000,
          city: 'Noida',
          locality: 'Sector 62',
          status: 'approved',
          owner: ownerClient.user.id
        }))
      );
      await Favorite.insertMany(extraProps.map((p) => ({ user: buyerClient.user.id, property: p._id })));

      const idsRes = await request(app).get('/api/favorites/ids').set('Cookie', cookieHeader(buyerClient.jar));
      expect(idsRes.status).toBe(200);
      expect(idsRes.body.data.length).toBe(13);

      const page1 = await request(app).get('/api/favorites?page=1').set('Cookie', cookieHeader(buyerClient.jar));
      expect(page1.status).toBe(200);
      expect(page1.body.data.length).toBe(12);
      expect(page1.body.meta.totalPages).toBe(2);
      expect(JSON.stringify(page1.body)).not.toContain('seller1-private@homora.dev');

      const page2 = await request(app).get('/api/favorites?page=2').set('Cookie', cookieHeader(buyerClient.jar));
      expect(page2.status).toBe(200);
      expect(page2.body.data.length).toBe(1);

      const delRes = await request(app)
        .delete(`/api/favorites/${listedProp._id}`)
        .set('Cookie', cookieHeader(buyerClient.jar))
        .set('X-CSRF-Token', buyerClient.csrfToken);
      expect(delRes.status).toBe(200);
      expect(delRes.body.data.saved).toBe(false);
    });

    it('enforces self-enquiry 422 guard, 24h duplicate guard, status transitions, and IDOR protection', async () => {
      // Self-enquiry blocked with 422
      const selfEnq = await request(app)
        .post('/api/enquiries')
        .set('Cookie', cookieHeader(ownerClient.jar))
        .set('X-CSRF-Token', ownerClient.csrfToken)
        .send({
          propertyId: listedProp._id,
          name: 'Seller One',
          email: 'seller1@homora.dev',
          phone: '9876543210',
          message: 'Testing self enquiry block.'
        });
      expect(selfEnq.status).toBe(422);

      // Buyer creates enquiry
      const createEnq = await request(app)
        .post('/api/enquiries')
        .set('Cookie', cookieHeader(buyerClient.jar))
        .set('X-CSRF-Token', buyerClient.csrfToken)
        .send({
          propertyId: listedProp._id,
          name: 'Buyer One',
          email: 'buyer1@homora.dev',
          phone: '9876543210',
          message: 'Interested in scheduling a Saturday morning visit.'
        });
      expect(createEnq.status).toBe(201);
      expect(createEnq.body.data.reference).toMatch(/^HM-/);

      // Duplicate open enquiry within 24h blocked with 409
      const dupEnq = await request(app)
        .post('/api/enquiries')
        .set('Cookie', cookieHeader(buyerClient.jar))
        .set('X-CSRF-Token', buyerClient.csrfToken)
        .send({
          propertyId: listedProp._id,
          name: 'Buyer One',
          email: 'buyer1@homora.dev',
          phone: '9876543210',
          message: 'Duplicate follow up.'
        });
      expect(dupEnq.status).toBe(409);

      const myEnq = await request(app).get('/api/enquiries/my-enquiries').set('Cookie', cookieHeader(buyerClient.jar));
      expect(myEnq.status).toBe(200);
      expect(myEnq.body.data.length).toBe(1);

      // Buyer cannot view /received
      const forbiddenReceived = await request(app).get('/api/enquiries/received').set('Cookie', cookieHeader(buyerClient.jar));
      expect(forbiddenReceived.status).toBe(403);

      const received = await request(app).get('/api/enquiries/received').set('Cookie', cookieHeader(ownerClient.jar));
      expect(received.status).toBe(200);
      expect(received.body.data.length).toBe(1);
      const enquiryId = received.body.data[0]._id;

      // Cross-owner IDOR blocked
      const idorUpdate = await request(app)
        .patch(`/api/enquiries/${enquiryId}/status`)
        .set('Cookie', cookieHeader(otherOwnerClient.jar))
        .set('X-CSRF-Token', otherOwnerClient.csrfToken)
        .send({ status: 'contacted' });
      expect(idorUpdate.status).toBe(404);

      // Owner transitions new -> contacted -> resolved
      const contacted = await request(app)
        .patch(`/api/enquiries/${enquiryId}/status`)
        .set('Cookie', cookieHeader(ownerClient.jar))
        .set('X-CSRF-Token', ownerClient.csrfToken)
        .send({ status: 'contacted' });
      expect(contacted.status).toBe(200);
      expect(contacted.body.data.ownerNotedAt).toBeTruthy();

      const resolved = await request(app)
        .patch(`/api/enquiries/${enquiryId}/status`)
        .set('Cookie', cookieHeader(ownerClient.jar))
        .set('X-CSRF-Token', ownerClient.csrfToken)
        .send({ status: 'resolved' });
      expect(resolved.status).toBe(200);
      expect(resolved.body.data.status).toBe('resolved');

      // Once resolved, buyer may send a fresh enquiry
      const afterResolved = await request(app)
        .post('/api/enquiries')
        .set('Cookie', cookieHeader(buyerClient.jar))
        .set('X-CSRF-Token', buyerClient.csrfToken)
        .send({
          propertyId: listedProp._id,
          name: 'Buyer One',
          email: 'buyer1@homora.dev',
          phone: '9876543210',
          message: 'Sending a new enquiry after resolution.'
        });
      expect(afterResolved.status).toBe(201);
    });
  });

  describe('Uploads, Submission, Role Upgrade Sync, Owner Edit/Resubmit & Admin Controls', () => {
    let userClient;
    let otherClient;
    let adminClient;
    let secondAdminClient;

    beforeAll(async () => {
      userClient = await createAuthedClient({ name: 'Aspiring Owner', email: 'aspiring@homora.dev' });
      otherClient = await createAuthedClient({ name: 'Other Owner', email: 'other-owner@homora.dev', role: 'owner' });
      adminClient = await createAuthedClient({ name: 'Main Admin', email: 'main-admin@homora.dev', role: 'admin' });
      secondAdminClient = await createAuthedClient({ name: 'Backup Admin', email: 'backup-admin@homora.dev', role: 'admin' });
    });

    it('validates upload limits (size > 5MB, count > 12, MIME/magic) and path traversal', async () => {
      const oversized = Buffer.alloc(5 * 1024 * 1024 + 10, 0x41);
      const sizeRes = await request(app)
        .post('/api/uploads/images')
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken)
        .attach('images', oversized, { filename: 'huge.png', contentType: 'image/png' });
      expect(sizeRes.status).toBe(413);

      let req13 = request(app)
        .post('/api/uploads/images')
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken);
      for (let i = 0; i < 13; i++) {
        req13 = req13.attach('images', VALID_PNG, { filename: `p${i}.png`, contentType: 'image/png' });
      }
      const countRes = await req13;
      expect(countRes.status).toBe(400);

      const mimeRes = await request(app)
        .post('/api/uploads/images')
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken)
        .attach('images', Buffer.from('hello'), { filename: 'doc.txt', contentType: 'text/plain' });
      expect(mimeRes.status).toBe(415);

      const traversalRes = await request(app)
        .delete('/api/uploads/images/homora%2F..%2Fsecret')
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken);
      expect(traversalRes.status).toBe(400);
    });

    it('executes full user submission -> admin reject -> admin approve (role sync!) -> owner edit/resubmit -> availability -> delete', async () => {
      const uploadRes = await request(app)
        .post('/api/uploads/images')
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken)
        .attach('images', VALID_PNG, { filename: 'front.png', contentType: 'image/png' });
      expect(uploadRes.status).toBe(201);
      const photo = uploadRes.body.data[0];

      // Regular user submits listing
      const createRes = await request(app)
        .post('/api/properties')
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken)
        .send({
          title: 'Aspiring Owner Penthouse',
          description: 'A beautifully lit penthouse residence featuring dual balconies, wooden flooring, and serene views.',
          listingType: 'sale',
          category: 'apartment',
          price: 9000000,
          city: 'Noida',
          locality: 'Sector 62',
          bedrooms: 3,
          bathrooms: 3,
          builtUpArea: 1800,
          furnishing: 'semi-furnished',
          availability: 'ready',
          images: [photo],
          isFeatured: true // regular user cannot self-feature
        });
      expect(createRes.status).toBe(201);
      const propId = createRes.body.data._id;
      expect(createRes.body.data.status).toBe('pending');
      expect(createRes.body.data.isFeatured).toBe(false);
      expect(createRes.body.data.pricePerSqft).toBe(5000);

      // Admin reject requires non-empty reason
      const badReject = await request(app)
        .patch(`/api/admin/properties/${propId}/status`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ status: 'rejected', rejectionReason: '   ' });
      expect(badReject.status).toBe(400);

      const rejectRes = await request(app)
        .patch(`/api/admin/properties/${propId}/status`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ status: 'rejected', rejectionReason: 'Please include floor plan dimensions.' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe('rejected');

      // Admin approves -> upgrades user to owner AND preserves refresh token
      const approveRes = await request(app)
        .patch(`/api/admin/properties/${propId}/status`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ status: 'approved' });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('approved');
      expect(approveRes.body.data.rejectionReason).toBeUndefined();

      // Synchronized /me and /auth/refresh immediately show role: 'owner'
      const syncedMe = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(userClient.jar));
      expect(syncedMe.status).toBe(200);
      expect(syncedMe.body.data.role).toBe('owner');

      const syncedRefresh = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(userClient.jar));
      expect(syncedRefresh.status).toBe(200);
      expect(syncedRefresh.body.data.role).toBe('owner');
      userClient.jar = extractCookieJar(syncedRefresh.headers['set-cookie'], userClient.jar);

      // Owner dashboard endpoints now work
      const myProps = await request(app).get('/api/properties/owner/my-properties').set('Cookie', cookieHeader(userClient.jar));
      expect(myProps.status).toBe(200);
      expect(myProps.body.data.some((p) => p._id === propId)).toBe(true);

      const singleOwned = await request(app).get(`/api/properties/owner/${propId}`).set('Cookie', cookieHeader(userClient.jar));
      expect(singleOwned.status).toBe(200);

      // Cross-owner cannot view or edit this listing
      const crossView = await request(app).get(`/api/properties/owner/${propId}`).set('Cookie', cookieHeader(otherClient.jar));
      expect(crossView.status).toBe(404);

      // Owner edits listing: removes images, clears bedrooms, switches to rent -> resets status to pending!
      const editRes = await request(app)
        .put(`/api/properties/${propId}`)
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken)
        .send({
          title: 'Updated Rental Studio',
          listingType: 'rent',
          price: 45000,
          bedrooms: null,
          images: [],
          coverImage: '',
          status: 'approved', // ignored for owner
          isFeatured: true // ignored for owner
        });
      expect(editRes.status).toBe(200);
      expect(editRes.body.data.status).toBe('pending');
      expect(editRes.body.data.priceUnit).toBe('per-month');
      expect(editRes.body.data.coverImage).toBeUndefined();
      expect(editRes.body.data.bedrooms).toBeUndefined();
      expect(editRes.body.data.isFeatured).toBe(false);

      // Re-approve, then test availability transitions + soft delete
      await request(app)
        .patch(`/api/admin/properties/${propId}/status`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ status: 'approved' });

      const rentedRes = await request(app)
        .patch(`/api/properties/${propId}/availability`)
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken)
        .send({ status: 'rented' });
      expect(rentedRes.status).toBe(200);
      expect(rentedRes.body.data.status).toBe('rented');

      const delRes = await request(app)
        .delete(`/api/properties/${propId}`)
        .set('Cookie', cookieHeader(userClient.jar))
        .set('X-CSRF-Token', userClient.csrfToken);
      expect(delRes.status).toBe(200);
      const deletedDoc = await Property.findById(propId);
      expect(deletedDoc.status).toBe('deleted');
      expect(deletedDoc.deletedAt).toBeTruthy();
    });

    it('covers full admin dashboard, users, last-admin/self protection, properties edit, enquiries CSV, settings & audit logs', async () => {
      // Admin dashboard
      const dash = await request(app).get('/api/admin/dashboard').set('Cookie', cookieHeader(adminClient.jar));
      expect(dash.status).toBe(200);
      expect(dash.body.data.stats).toHaveProperty('users');
      expect(dash.body.data.charts).toHaveProperty('categoryDistribution');

      // Users list, detail & protections
      const usersList = await request(app).get('/api/admin/users?limit=-5&role=admin').set('Cookie', cookieHeader(adminClient.jar));
      expect(usersList.status).toBe(200);
      expect(usersList.body.meta.limit).toBe(1);

      const userDetail = await request(app).get(`/api/admin/users/${userClient.user.id}`).set('Cookie', cookieHeader(adminClient.jar));
      expect(userDetail.status).toBe(200);
      expect(userDetail.body.data).toHaveProperty('listingCount');

      // Self-suspend & self-demote blocked
      const selfSuspend = await request(app)
        .patch(`/api/admin/users/${adminClient.user.id}`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ isActive: false });
      expect(selfSuspend.status).toBe(422);

      const selfDemote = await request(app)
        .patch(`/api/admin/users/${adminClient.user.id}`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ role: 'user' });
      expect(selfDemote.status).toBe(422);

      // Demote secondAdmin so mainAdmin becomes the last active admin
      const demoteBackup = await request(app)
        .patch(`/api/admin/users/${secondAdminClient.user.id}`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ role: 'user' });
      expect(demoteBackup.status).toBe(200);

      // Re-promote secondAdmin, then have secondAdmin try to suspend mainAdmin vs demote
      await User.updateOne({ _id: secondAdminClient.user.id }, { role: 'admin', isActive: false });
      // Now mainAdmin is the only active admin; secondAdmin (suspended) cannot act, and even if another active admin check ran directly:
      const suspendedAdminCheck = await request(app).get('/api/admin/dashboard').set('Cookie', cookieHeader(secondAdminClient.jar));
      expect(suspendedAdminCheck.status).toBe(401);

      // Test last-active-admin guard when activeAdminCount <= 1
      await User.updateOne({ _id: secondAdminClient.user.id }, { isActive: false });
      const demoteSuspendedAdmin = await request(app)
        .patch(`/api/admin/users/${secondAdminClient.user.id}`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ role: 'owner' });
      expect(demoteSuspendedAdmin.status).toBe(200);

      // Verify explicit 422 when removing the sole remaining active admin
      await User.updateOne({ _id: secondAdminClient.user.id }, { role: 'admin', isActive: true });
      const countSpy = vi.spyOn(User, 'countDocuments').mockResolvedValueOnce(1);
      const lastAdminBlocked = await request(app)
        .patch(`/api/admin/users/${secondAdminClient.user.id}`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ isActive: false });
      countSpy.mockRestore();
      expect(lastAdminBlocked.status).toBe(422);
      expect(lastAdminBlocked.body.error.message).toMatch(/last active administrator/i);

      // Admin property edit & validation
      const adminProp = await Property.create({
        title: 'Admin Editable Home',
        slug: 'admin-edit-' + Date.now(),
        description: 'A spacious residence managed through administrative editorial quality review.',
        listingType: 'sale',
        category: 'villa',
        price: 12000000,
        city: 'Delhi',
        locality: 'Saket',
        builtUpArea: 2400,
        status: 'approved',
        owner: otherClient.user.id
      });

      const badAdminEdit = await request(app)
        .put(`/api/admin/properties/${adminProp._id}`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ images: [{ url: 'javascript:alert(1)' }] });
      expect(badAdminEdit.status).toBe(400);

      const goodAdminEdit = await request(app)
        .put(`/api/admin/properties/${adminProp._id}`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ listingType: 'rent', price: 90000, isFeatured: true });
      expect(goodAdminEdit.status).toBe(200);
      expect(goodAdminEdit.body.data.priceUnit).toBe('per-month');
      expect(goodAdminEdit.body.data.isFeatured).toBe(true);

      // Admin enquiries filter & CSV export formula guard
      await Enquiry.create({
        property: adminProp._id,
        sender: userClient.user.id,
        owner: otherClient.user.id,
        name: '=CMD("calc")',
        email: 'csv-test@homora.dev',
        phone: '9876543210',
        message: 'CSV injection guard test',
        reference: 'HM-CSV1234'
      });

      const todayStr = new Date().toISOString().slice(0, 10);
      const enqList = await request(app)
        .get(`/api/admin/enquiries?from=${todayStr}&to=${todayStr}&search=CSV1234`)
        .set('Cookie', cookieHeader(adminClient.jar));
      expect(enqList.status).toBe(200);
      expect(enqList.body.data.length).toBe(1);

      const csvRes = await request(app)
        .get('/api/admin/enquiries/export.csv')
        .set('Cookie', cookieHeader(adminClient.jar));
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text).toContain(`"'=CMD(""calc"")"`);

      // Settings & Categories GET/PUT
      const putSettings = await request(app)
        .put('/api/admin/settings')
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ featuredLimit: 1, maintenanceMode: false });
      expect(putSettings.status).toBe(200);

      const featLimited = await request(app).get('/api/properties/featured');
      expect(featLimited.status).toBe(200);
      expect(featLimited.body.data.length).toBe(1);

      await Settings.findOneAndUpdate({ key: 'featuredLimit' }, { value: 8 }, { upsert: true });

      const putCats = await request(app)
        .put('/api/admin/categories')
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken)
        .send({ categories: ['Apartment', 'Villa'], amenities: ['Parking', 'Garden'] });
      expect(putCats.status).toBe(200);
      expect(putCats.body.data.categories).toEqual(['Apartment', 'Villa']);

      const getCats = await request(app).get('/api/admin/categories').set('Cookie', cookieHeader(adminClient.jar));
      expect(getCats.status).toBe(200);
      expect(getCats.body.data.amenities).toEqual(['Parking', 'Garden']);

      // Audit logs
      const logs = await request(app).get('/api/admin/audit-logs').set('Cookie', cookieHeader(adminClient.jar));
      expect(logs.status).toBe(200);
      expect(logs.body.data.length).toBeGreaterThan(0);
      expect(await AuditLog.countDocuments()).toBeGreaterThan(0);

      // Admin delete property
      const adminDel = await request(app)
        .delete(`/api/admin/properties/${adminProp._id}`)
        .set('Cookie', cookieHeader(adminClient.jar))
        .set('X-CSRF-Token', adminClient.csrfToken);
      expect(adminDel.status).toBe(200);
    });
  });
});
