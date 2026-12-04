import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

vi.mock('../utils/cloudinary.js', () => ({
  isCloudinaryConfigured: () => true,
  destroyPropertyImages: vi.fn(async () => {}),
  getCloudinary: () => ({
    uploader: {
      upload_stream: (options, callback) => {
        const stream = new PassThrough();
        stream.on('finish', () => {
          callback(null, {
            secure_url: `https://res.cloudinary.com/demo/image/upload/${options.folder}/${options.public_id}.png`,
            public_id: `${options.folder}/${options.public_id}`,
            width: 800,
            height: 600
          });
        });
        return stream;
      },
      destroy: vi.fn(async () => ({ result: 'ok' }))
    }
  })
}));

import { createApp } from '../app.js';
import User from '../models/User.js';
import Property from '../models/Property.js';

let mongo, app;
beforeAll(async()=>{mongo=await MongoMemoryServer.create();await mongoose.connect(mongo.getUri());app=createApp()});
afterAll(async()=>{await mongoose.disconnect();await mongo.stop()});

async function registerListingUser(email) {
  const registered=await request(app).post('/api/auth/register').send({name:'Listing User',email,phone:'9999999999',password:'Password123'});
  const csrf=await request(app).get('/api/auth/csrf');
  const cookies=[...registered.headers['set-cookie'],...csrf.headers['set-cookie']].map(cookie=>cookie.split(';',1)[0]).join('; ');
  return {cookies,csrfToken:csrf.body.data.csrfToken};
}

describe('HOMORA API',()=>{
  it('returns public property pagination envelope',async()=>{
    const response=await request(app).get('/api/properties');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.meta).toHaveProperty('total');
  });
  it('rejects unauthenticated admin access',async()=>{
    const response=await request(app).get('/api/admin/dashboard');
    expect(response.status).toBe(401);
  });
  it('registers a user and never accepts a client role',async()=>{
    const response=await request(app).post('/api/auth/register').send({name:'Test User',email:'test@homora.dev',phone:'+91 9999999999',password:'Password123',role:'admin'});
    expect(response.status).toBe(201);
    expect(response.body.data.role).toBe('user');
    expect(response.body.data.phone).toBe('+919999999999');
  });
  it('explains password requirements when registration password is weak',async()=>{
    const response=await request(app).post('/api/auth/register').send({name:'Test User',email:'weak-password@homora.dev',phone:'9999999999',password:'password'});
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/at least 8 characters.*letter.*number/i);
  });
  it('rejects invalid Indian mobile numbers during registration',async()=>{
    const response=await request(app).post('/api/auth/register').send({name:'Test User',email:'invalid-phone@homora.dev',phone:'12345',password:'Password123'});
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/valid Indian mobile number/i);
  });
  it('creates a property listing with complete details',async()=>{
    const {cookies,csrfToken}=await registerListingUser('listing-create@homora.dev');
    const response=await request(app).post('/api/properties').set('Cookie',cookies).set('X-CSRF-Token',csrfToken).send({
      title:'Bright apartment in Noida',
      description:'A spacious and well-maintained apartment close to shops, transit, schools, and everyday amenities.',
      listingType:'sale',category:'apartment',price:5000000,city:'Noida',locality:'Sector 62'
    });
    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe('pending');
  });
  it('explains which required property detail is invalid',async()=>{
    const {cookies,csrfToken}=await registerListingUser('listing-invalid@homora.dev');
    const response=await request(app).post('/api/properties').set('Cookie',cookies).set('X-CSRF-Token',csrfToken).send({
      title:'Bright apartment in Noida',description:'Too short',listingType:'sale',category:'apartment',price:5000000,city:'Noida',locality:'Sector 62'
    });
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/description must be at least 50 characters/i);
  });
  it('rejects unknown sort fields',async()=>{
    const response=await request(app).get('/api/properties?sort=password');
    expect(response.status).toBe(400);
  });
  it('rejects unauthorized owner property mutations',async()=>{
    const property=await Property.create({title:'QA Property',slug:'qa-property-'+Date.now(),description:'A sufficiently detailed property description for QA testing.',listingType:'sale',category:'apartment',price:1000000,city:'Noida',locality:'Sector 62',owner:new (mongoose.Types.ObjectId)(),status:'approved'});
    const response=await request(app).put('/api/properties/'+property._id).send({title:'Unauthorized'});
    expect([401,403,404]).toContain(response.status);
  });
  it('returns public properties without private owner contact fields',async()=>{
    const owner=await User.create({name:'Private Owner',email:'private-owner-'+Date.now()+'@homora.dev',passwordHash:'hash',role:'owner'});
    await Property.create({title:'Privacy Test',slug:'privacy-test-'+Date.now(),description:'A sufficiently detailed property description for privacy testing.',listingType:'sale',category:'apartment',price:1000000,city:'Noida',locality:'Sector 62',owner:owner._id,status:'approved',contactPhone:'+91 9999999999',contactEmail:'owner-private@homora.dev'});
    const response=await request(app).get('/api/properties');
    expect(response.status).toBe(200);
    expect(JSON.stringify(response.body)).not.toContain('owner-private@homora.dev');
  });
  it('supports pagination, keyword search q, and trailing-comma bhk filters safely',async()=>{
    const owner=await User.create({name:'Search Owner',email:'search-owner-'+Date.now()+'@homora.dev',passwordHash:'hash',role:'owner'});
    await Promise.all([
      Property.create({title:'Garden Villa A',slug:'garden-villa-a-'+Date.now(),description:'A sufficiently detailed property description for pagination and search tests.',listingType:'sale',category:'villa',price:8500000,city:'Lucknow',locality:'Gomti Nagar',bedrooms:3,owner:owner._id,status:'approved'}),
      Property.create({title:'Studio Unit B',slug:'studio-unit-b-'+Date.now(),description:'A sufficiently detailed property description for zero-bedroom studio tests.',listingType:'rent',category:'apartment',price:18000,city:'Lucknow',locality:'Gomti Nagar',bedrooms:0,owner:owner._id,status:'approved'})
    ]);
    const page2=await request(app).get('/api/properties?limit=1&page=2');
    expect(page2.status).toBe(200);
    expect(page2.body.meta.page).toBe(2);
    expect(page2.body.data.length).toBe(1);

    const bhkSearch=await request(app).get('/api/properties?q=Gomti%20Nagar&bhk=3,');
    expect(bhkSearch.status).toBe(200);
    expect(bhkSearch.body.data.length).toBe(1);
    expect(bhkSearch.body.data[0].title).toBe('Garden Villa A');
  });
  it('never leaks private owner contact fields in favorites and blocks favoriting pending listings',async()=>{
    const owner=await User.create({name:'Fav Owner',email:'fav-owner-'+Date.now()+'@homora.dev',passwordHash:'hash',role:'owner'});
    const approved=await Property.create({title:'Approved Fav Home',slug:'approved-fav-'+Date.now(),description:'A sufficiently detailed property description for favorite privacy tests.',listingType:'sale',category:'apartment',price:4200000,city:'Noida',locality:'Sector 76',owner:owner._id,status:'approved',contactPhone:'+91 9888888888',contactEmail:'fav-secret@homora.dev',address:'Flat 404 Secret Tower'});
    const pending=await Property.create({title:'Pending Fav Home',slug:'pending-fav-'+Date.now(),description:'A sufficiently detailed property description for pending favorite tests.',listingType:'sale',category:'apartment',price:4200000,city:'Noida',locality:'Sector 76',owner:owner._id,status:'pending'});
    const {cookies,csrfToken}=await registerListingUser('fav-reader@homora.dev');

    const badFav=await request(app).post(`/api/favorites/${pending._id}`).set('Cookie',cookies).set('X-CSRF-Token',csrfToken);
    expect(badFav.status).toBe(404);

    const goodFav=await request(app).post(`/api/favorites/${approved._id}`).set('Cookie',cookies).set('X-CSRF-Token',csrfToken);
    expect(goodFav.status).toBe(201);

    const list=await request(app).get('/api/favorites').set('Cookie',cookies);
    expect(list.status).toBe(200);
    expect(list.body.data.length).toBe(1);
    expect(JSON.stringify(list.body)).not.toContain('fav-secret@homora.dev');
    expect(JSON.stringify(list.body)).not.toContain('9888888888');
    expect(JSON.stringify(list.body)).not.toContain('Secret Tower');
  });
  it('prevents owners from self-approving pending or rejected properties via availability endpoint',async()=>{
    const {cookies,csrfToken}=await registerListingUser('owner-self-approve@homora.dev');
    const created=await request(app).post('/api/properties').set('Cookie',cookies).set('X-CSRF-Token',csrfToken).send({
      title:'Moderation Guard Flat',
      description:'A spacious apartment listing awaiting moderator approval before going live.',
      listingType:'sale',category:'apartment',price:5500000,city:'Noida',locality:'Sector 62',bedrooms:0,location:{}
    });
    expect(created.status).toBe(201);
    expect(created.body.data.bedrooms).toBe(0);

    await User.updateOne({email:'owner-self-approve@homora.dev'},{role:'owner'});
    const bypassAttempt=await request(app).patch(`/api/properties/${created.body.data._id}/availability`).set('Cookie',cookies).set('X-CSRF-Token',csrfToken).send({status:'approved'});
    expect(bypassAttempt.status).toBe(422);

    await Property.updateOne({_id:created.body.data._id},{status:'approved'});
    const pauseAttempt=await request(app).patch(`/api/properties/${created.body.data._id}/availability`).set('Cookie',cookies).set('X-CSRF-Token',csrfToken).send({status:'inactive'});
    expect(pauseAttempt.status).toBe(200);
    expect(pauseAttempt.body.data.status).toBe('inactive');
  });
  it('handles non-string login payloads, logout without active access token, and escaped admin search regexes',async()=>{
    const badLogin=await request(app).post('/api/auth/login').send({email:{bad:1},password:12345});
    expect(badLogin.status).toBe(401);

    const logoutRes=await request(app).post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.data.loggedOut).toBe(true);

    const {cookies}=await registerListingUser('admin-search@homora.dev');
    await User.updateOne({email:'admin-search@homora.dev'},{role:'admin'});
    const [uRes,pRes,eRes]=await Promise.all([
      request(app).get('/api/admin/users?search=[').set('Cookie',cookies),
      request(app).get('/api/admin/properties?search=(').set('Cookie',cookies),
      request(app).get('/api/admin/enquiries?search=[invalid').set('Cookie',cookies)
    ]);
    expect(uRes.status).toBe(200);
    expect(pRes.status).toBe(200);
    expect(eRes.status).toBe(200);
  });
  it('allows authenticated users to upload valid images, blocks cross-user deletes, and validates listing image URLs',async()=>{
    const validPng=Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082','hex');
    const unauth=await request(app).post('/api/uploads/images');
    expect([401,403]).toContain(unauth.status);

    const {cookies,csrfToken}=await registerListingUser('uploader@homora.dev');
    const uploader=await User.findOne({email:'uploader@homora.dev'});

    const spoofed=await request(app).post('/api/uploads/images').set('Cookie',cookies).set('X-CSRF-Token',csrfToken).attach('images',Buffer.from('not-an-image'),{filename:'fake.png',contentType:'image/png'});
    expect(spoofed.status).toBe(415);

    const uploaded=await request(app).post('/api/uploads/images').set('Cookie',cookies).set('X-CSRF-Token',csrfToken).attach('images',validPng,{filename:'room.png',contentType:'image/png'});
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.data.length).toBe(1);
    expect(uploaded.body.data[0].publicId).toContain(String(uploader._id));

    const crossDelete=await request(app).delete('/api/uploads/images/homora/000000000000000000000001/property-other').set('Cookie',cookies).set('X-CSRF-Token',csrfToken);
    expect(crossDelete.status).toBe(403);

    const ownDelete=await request(app).delete(`/api/uploads/images/${uploaded.body.data[0].publicId}`).set('Cookie',cookies).set('X-CSRF-Token',csrfToken);
    expect(ownDelete.status).toBe(200);

    const badImgListing=await request(app).post('/api/properties').set('Cookie',cookies).set('X-CSRF-Token',csrfToken).send({
      title:'Bad Image URL Listing',
      description:'A spacious apartment listing with an unsafe image URL that should fail.',
      listingType:'sale',category:'apartment',price:4500000,city:'Noida',locality:'Sector 62',
      images:[{url:'javascript:alert(1)'}]
    });
    expect(badImgListing.status).toBe(400);

    const createdWithImages=await request(app).post('/api/properties').set('Cookie',cookies).set('X-CSRF-Token',csrfToken).send({
      title:'Listing With Uploaded Photo',
      description:'A spacious apartment listing submitted with a verified uploaded photograph.',
      listingType:'sale',category:'apartment',price:4500000,city:'Noida',locality:'Sector 62',
      images:[uploaded.body.data[0]]
    });
    expect(createdWithImages.status).toBe(201);
    expect(createdWithImages.body.data.coverImage).toBe(uploaded.body.data[0].url);
    expect(createdWithImages.body.data.status).toBe('pending');
  });
});
