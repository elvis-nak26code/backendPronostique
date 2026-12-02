import mongoose from 'mongoose';

const settingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, lowercase: true, trim: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  description: { type: String, default: '' },
  group: { type: String, default: 'general' },
}, { timestamps: true });

export const Setting = mongoose.model('Setting', settingSchema);
