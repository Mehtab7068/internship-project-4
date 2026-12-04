import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  property: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  message: { type: String, required: true, maxlength: 500 },
  status: { type: String, enum: ['new', 'contacted', 'resolved'], default: 'new' },
  reference: { type: String, required: true, unique: true },
  ownerNotedAt: Date
}, { timestamps: true });
schema.index({ owner: 1, status: 1, createdAt: -1 });
schema.index({ sender: 1, createdAt: -1 });
schema.index({ property: 1, sender: 1, createdAt: -1 });
export default mongoose.model('Enquiry', schema);
