import mongoose from 'mongoose';

const selectionSchema = new mongoose.Schema({
  matchId: { type: String, default: '' },
  homeTeam: { type: String, required: true },
  awayTeam: { type: String, required: true },
  competition: { type: String, default: '' },
  matchDate: { type: Date },
  betType: { type: String, required: true },
  selection: { type: String, required: true },
  odds: { type: Number, required: true, min: 1.01, max: 1000 },
  status: { type: String, enum: ['pending', 'won', 'lost', 'cancelled'], default: 'pending' },
}, { _id: true });

const couponSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, index: true },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  category: { type: String, enum: ['daily', 'vip', 'free', 'archive'], default: 'daily', index: true },
  selections: { type: [selectionSchema], default: [] },
  totalOdds: { type: Number, default: 1, min: 1 },
  expiresAt: { type: Date },
  status: { type: String, enum: ['pending', 'won', 'lost', 'cancelled'], default: 'pending', index: true },
  published: { type: Boolean, default: false, index: true },
  publishedAt: { type: Date },
  createdBy: { type: String, default: '' },
}, { timestamps: true });

couponSchema.index({ published: 1, createdAt: -1 });

export const Coupon = mongoose.model('Coupon', couponSchema);
