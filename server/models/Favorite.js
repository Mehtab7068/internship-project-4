import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  property: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true }
}, { timestamps: true });
schema.index({ user: 1, property: 1 }, { unique: true });
schema.index({ user: 1, createdAt: -1 });
export default mongoose.model('Favorite', schema);
