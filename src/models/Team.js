import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, lowercase: true },
  shortName: { type: String, default: '' },
  country: { type: String, default: '' },
  logo: { type: String, default: '' },
  sport: { type: String, default: 'football' },
  apiId: { type: Number, index: true, sparse: true },
}, { timestamps: true });

teamSchema.index({ name: 1, sport: 1 }, { unique: true });

export const Team = mongoose.model('Team', teamSchema);
