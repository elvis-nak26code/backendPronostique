import mongoose from 'mongoose';

const predictionSchema = new mongoose.Schema({
  homeTeam: { type: String, required: true, trim: true },
  awayTeam: { type: String, required: true, trim: true },
  homeLogo: { type: String, default: '' },
  awayLogo: { type: String, default: '' },
  competition: { type: String, required: true, trim: true },
  competitionLogo: { type: String, default: '' },
  sport: { type: String, default: 'football', index: true },
  matchDate: { type: Date, required: true, index: true },
  matchId: { type: String, default: '' },
  betType: { type: String, required: true, trim: true },
  selection: { type: String, required: true, trim: true },
  odds: { type: Number, required: true, min: 1.01, max: 1000 },
  confidence: { type: Number, min: 1, max: 100, default: 70 },
  analysis: { type: String, default: '' },
  explanation: { type: String, default: '' },
  status: {
    type: String,
    enum: ['pending', 'won', 'lost', 'cancelled', 'postponed'],
    default: 'pending',
    index: true,
  },
  category: {
    type: String,
    enum: ['free', 'vip', 'daily', 'premium'],
    default: 'free',
    index: true,
  },
  published: { type: Boolean, default: false, index: true },
  publishedAt: { type: Date },
  featured: { type: Boolean, default: false },
  createdBy: { type: String, default: '' },
}, { timestamps: true });

predictionSchema.index({ published: 1, publishedAt: -1 });
predictionSchema.index({ competition: 1, status: 1 });

export const Prediction = mongoose.model('Prediction', predictionSchema);
