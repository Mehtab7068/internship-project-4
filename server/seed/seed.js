import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Property from '../models/Property.js';
import Favorite from '../models/Favorite.js';
import Enquiry from '../models/Enquiry.js';
import Settings from '../models/Settings.js';
import { env } from '../config/env.js';

/**
 * Database Seed Script
 *
 * Populates demo accounts (1 admin, 1 buyer/user, 3 owners), 36 sample
 * properties across 6 Indian cities, 15 sample enquiries, and default settings.
 * Pass `--reset` to wipe existing collections before inserting fresh data.
 */
const reset = process.argv.includes('--reset');

if (env.ALLOW_SEED !== 'true') {
  throw new Error('Seeding is disabled because ALLOW_SEED is not true.');
}
if (!reset && process.env.NODE_ENV === 'production') {
  throw new Error('Set NODE_ENV=development or pass --reset explicitly.');
}

const CITIES = ['Noida', 'Lucknow', 'Delhi', 'Gurgaon', 'Bengaluru', 'Mumbai'];

const LOCALITIES_BY_CITY = {
  Noida: ['Sector 62', 'Sector 76', 'Noida Extension'],
  Lucknow: ['Gomti Nagar', 'Hazratganj', 'Indira Nagar'],
  Delhi: ['Dwarka', 'Saket', 'Greater Kailash'],
  Gurgaon: ['Golf Course Road', 'Sector 57', 'Sohna Road'],
  Bengaluru: ['Whitefield', 'Sarjapur Road', 'Indiranagar'],
  Mumbai: ['Andheri', 'Powai', 'Bandra']
};

const CATEGORIES = ['apartment', 'independent-house', 'villa', 'plot', 'commercial'];
const TITLE_PREFIXES = ['Sunlit', 'Modern', 'Garden', 'Premium', 'Urban', 'Elegant'];
const FURNISHINGS = ['unfurnished', 'semi-furnished', 'fully-furnished'];
const AMENITY_POOL = ['Parking', 'Lift', 'Power Backup', 'Security', 'Garden'];

const PHOTO_SETS = [
  [
    'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c',
    'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea',
    'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0'
  ],
  [
    'https://images.unsplash.com/photo-1600585154340-be6161a56a0c',
    'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d',
    'https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3'
  ],
  [
    'https://images.unsplash.com/photo-1600607688969-a5bfcd646154',
    'https://images.unsplash.com/photo-1600566752355-35792bedcfea',
    'https://images.unsplash.com/photo-1600585154526-990dced4db0d'
  ]
];

function formatCategoryLabel(category) {
  if (category === 'independent-house') return 'Independent House';
  if (category === 'plot') return 'Residential Plot';
  if (category === 'commercial') return 'Commercial Space';
  return category[0].toUpperCase() + category.slice(1);
}

function getRejectionReason(index) {
  if (index === 30) return 'Please update the property details and add clearer exterior photographs.';
  if (index === 31) return 'The submitted price range appears inconsistent with the listed area.';
  return undefined;
}

function buildSampleProperty(index, owners) {
  const city = CITIES[index % CITIES.length];
  const category = CATEGORIES[index % CATEGORIES.length];
  const listingType = index % 5 === 0 ? 'rent' : 'sale';
  const locality = LOCALITIES_BY_CITY[city][index % 3];
  const photos = PHOTO_SETS[index % PHOTO_SETS.length];
  const owner = owners[index % owners.length];

  const isPlot = category === 'plot';
  const isCommercial = category === 'commercial';

  const price =
    listingType === 'rent'
      ? [18000, 65000, 95000, 125000, 350000][index % 5]
      : [1800000, 6500000, 9500000, 18500000, 45000000, 120000000][index % 6];

  const bedrooms = isPlot || isCommercial ? undefined : (index % 5) + 1;
  const area = isPlot
    ? [120, 240, 360, 500][index % 4]
    : [900, 1250, 1680, 2200, 3200][index % 5];

  let status = 'inactive';
  if (index < 28) status = 'approved';
  else if (index === 28 || index === 29) status = 'pending';
  else if (index === 30 || index === 31) status = 'rejected';

  const title = `${TITLE_PREFIXES[index % 6]} ${formatCategoryLabel(category)} in ${locality}`;
  const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  return {
    title,
    slug: `${slugBase}-${index + 100}`,
    description:
      `A thoughtfully presented ${category.replace('-', ' ')} in ${locality}, ${city}. ` +
      `The layout offers natural light, practical spaces and easy access to daily amenities, ` +
      `transport and neighborhood essentials. Ideal for buyers seeking a considered address in a well-connected part of ${city}.`,
    listingType,
    category,
    price,
    priceUnit: listingType === 'rent' ? 'per-month' : 'total',
    rentDeposit: listingType === 'rent' ? price * 2 : undefined,
    city,
    locality,
    address: `${locality}, ${city}`,
    bedrooms,
    bathrooms: isPlot || isCommercial ? undefined : Math.max(1, bedrooms - 1),
    balconies: isPlot || isCommercial ? undefined : index % 3,
    carpetArea: area - 100,
    builtUpArea: area,
    areaUnit: 'sqft',
    furnishing: FURNISHINGS[index % 3],
    availability: index % 4 === 0 ? 'under-construction' : 'ready',
    floor: isPlot ? undefined : (index % 12) + 1,
    totalFloors: isPlot ? undefined : 14,
    parking: isPlot ? 2 : (index % 4) + 1,
    propertyAge: index % 3 === 0 ? 'New construction' : `${(index % 12) + 1} years`,
    amenities: AMENITY_POOL.slice(0, (index % 4) + 2),
    images: photos.map((url, photoIndex) => ({
      url: `${url}?auto=format&fit=crop&w=1600&q=82`,
      publicId: `homora/seed/property-${index}-${photoIndex}`,
      width: 1600,
      height: 1067,
      alt: `${title}, ${photoIndex === 0 ? 'exterior view' : 'living space'}`,
      order: photoIndex
    })),
    coverImage: `${photos[0]}?auto=format&fit=crop&w=1600&q=82`,
    owner: owner._id,
    contactName: owner.name,
    contactPhone: owner.phone,
    contactEmail: owner.email,
    status,
    rejectionReason: getRejectionReason(index),
    isFeatured: index < 12 && index % 6 === 0,
    views: (index * 17) % 240
  };
}

async function connectDatabase() {
  try {
    await mongoose.connect(env.MONGODB_URI);
  } catch (error) {
    if (env.MONGODB_URI !== 'mongodb://127.0.0.1:27017/homora') {
      throw error;
    }
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const memory = await MongoMemoryServer.create();
    await mongoose.connect(memory.getUri());
  }
}

async function run() {
  await connectDatabase();

  if (reset) {
    await Promise.all([
      User.deleteMany({}),
      Property.deleteMany({}),
      Favorite.deleteMany({}),
      Enquiry.deleteMany({}),
      Settings.deleteMany({})
    ]);
  }

  // Upsert demo accounts (password comes from SEED_PASSWORD env variable)
  const passwordHash = await bcrypt.hash(env.SEED_PASSWORD, 12);
  await User.findOneAndUpdate(
    { email: 'admin@homora.dev' },
    {
      name: 'HOMORA Admin',
      email: 'admin@homora.dev',
      phone: '+91 9000000001',
      passwordHash,
      role: 'admin',
      isActive: true
    },
    { upsert: true, new: true }
  );

  const demoUser = await User.findOneAndUpdate(
    { email: 'user@homora.dev' },
    {
      name: 'Aarav Sharma',
      email: 'user@homora.dev',
      phone: '+91 9000000002',
      passwordHash,
      role: 'user',
      isActive: true
    },
    { upsert: true, new: true }
  );

  const owners = [];
  for (let i = 1; i <= 3; i++) {
    const owner = await User.findOneAndUpdate(
      { email: `owner${i}@homora.dev` },
      {
        name: `HOMORA Owner ${i}`,
        email: `owner${i}@homora.dev`,
        phone: `+91 900000000${i + 2}`,
        passwordHash,
        role: 'owner',
        isActive: true
      },
      { upsert: true, new: true }
    );
    owners.push(owner);
  }

  // Platform settings defaults
  await Settings.findOneAndUpdate({ key: 'featuredLimit' }, { value: 8 }, { upsert: true });
  await Settings.findOneAndUpdate(
    { key: 'support' },
    { value: { email: 'hello@homora.dev', phone: '+91 80000 00000' } },
    { upsert: true }
  );
  await Settings.findOneAndUpdate({ key: 'maintenanceMode' }, { value: false }, { upsert: true });

  // Insert 36 sample listings across moderation statuses
  const propertyDocs = Array.from({ length: 36 }, (_, i) => buildSampleProperty(i, owners));
  await Property.deleteMany(reset ? { _id: { $exists: true } } : {});
  await Property.insertMany(propertyDocs);

  // Insert 15 sample enquiries on approved properties
  const approved = await Property.find({ status: 'approved' }).limit(15);
  await Enquiry.deleteMany({});
  for (let i = 0; i < 15; i++) {
    const property = approved[i];
    const sender = i % 2 ? demoUser : owners[(i + 1) % 3];
    await Enquiry.create({
      property: property._id,
      sender: sender._id,
      owner: property.owner,
      name: sender.name,
      email: sender.email,
      phone: sender.phone,
      message: `I am interested in ${property.title}. Please share the next available time for a viewing.`,
      status: ['new', 'contacted', 'resolved'][i % 3],
      reference: `HM-${String(1000 + i)}`
    });
  }

  // Pre-save 4 favorites for the demo buyer account
  await Favorite.deleteMany({ user: demoUser._id });
  await Favorite.insertMany(
    approved.slice(0, 4).map((property) => ({ user: demoUser._id, property: property._id }))
  );

  console.log('Seed complete: 5 accounts, 36 properties, 15 enquiries, demo favorites.');
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
