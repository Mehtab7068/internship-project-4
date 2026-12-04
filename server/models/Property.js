import mongoose from 'mongoose';

const imageSchema = new mongoose.Schema({
  url: String, publicId: String, width: Number, height: Number, alt: String, order: Number
}, { _id: false });

const propertySchema = new mongoose.Schema({
  title: { type: String, required: true, maxlength: 120, trim: true },
  slug: { type: String, unique: true, required: true },
  description: { type: String, required: true, minlength: 50, maxlength: 2000 },
  listingType: { type: String, enum: ['sale', 'rent'], required: true },
  category: { type: String, enum: ['apartment', 'independent-house', 'villa', 'plot', 'commercial'], required: true },
  price: { type: Number, required: true, min: 1 },
  rentDeposit: Number,
  pricePerSqft: Number,
  priceUnit: { type: String, enum: ['total', 'per-month'], default: 'total' },
  city: { type: String, required: true, trim: true },
  locality: { type: String, required: true, trim: true },
  address: String,
  location: { type: { type: String, enum: ['Point'] }, coordinates: [Number] },
  bedrooms: Number, bathrooms: Number, balconies: Number,
  carpetArea: Number, builtUpArea: Number,
  areaUnit: { type: String, enum: ['sqft', 'sqm'], default: 'sqft' },
  furnishing: { type: String, enum: ['unfurnished', 'semi-furnished', 'fully-furnished'] },
  availability: { type: String, enum: ['ready', 'under-construction'] },
  floor: Number, totalFloors: Number, parking: Number, propertyAge: String,
  amenities: [String],
  images: [imageSchema],
  coverImage: String,
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  contactName: String, contactPhone: String, contactEmail: String,
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'inactive', 'sold', 'rented', 'deleted'], default: 'pending' },
  rejectionReason: String,
  isFeatured: { type: Boolean, default: false },
  views: { type: Number, default: 0 },
  deletedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date
}, { timestamps: true });

propertySchema.index({ status: 1, deletedAt: 1, listingType: 1, city: 1, price: 1 });
propertySchema.index({ status: 1, deletedAt: 1, createdAt: -1 });
propertySchema.index({ status: 1, city: 1, locality: 1 });
propertySchema.index({ owner: 1, createdAt: -1 });
propertySchema.index({ title: 'text', locality: 'text', city: 'text' });
propertySchema.index({ location: '2dsphere' });

export default mongoose.model('Property', propertySchema);
