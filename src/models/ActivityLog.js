import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema({
  action: { type: String, required: true, index: true },
  entity: { type: String, default: '' },
  entityId: { type: String, default: '' },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  adminId: { type: String, default: '' },
  adminName: { type: String, default: 'Système' },
  ip: { type: String, default: '' },
  level: { type: String, enum: ['info', 'warn', 'error'], default: 'info' },
}, { timestamps: true });

activityLogSchema.index({ createdAt: -1 });

export const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);
