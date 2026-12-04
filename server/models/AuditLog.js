import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true },
  targetType: String,
  targetId: mongoose.Schema.Types.Mixed,
  meta: mongoose.Schema.Types.Mixed
}, { timestamps: true });
schema.index({ createdAt: -1 });
export default mongoose.model('AuditLog', schema);
