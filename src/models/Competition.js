import mongoose from 'mongoose';

const competitionSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  sportId: { type: mongoose.Schema.Types.ObjectId, ref: 'Sport' },
  sport: { type: String, default: 'football' },
  country: { type: String, default: '' },
  logo: { type: String, default: '' },
  season: { type: String, default: '' },
  apiId: { type: Number, index: true, sparse: true },
  popular: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 },
}, { timestamps: true });

competitionSchema.index({ sport: 1, popular: -1 });

export const Competition = mongoose.model('Competition', competitionSchema);
