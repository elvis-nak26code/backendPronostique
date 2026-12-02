import mongoose from 'mongoose';

const sportSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  icon: { type: String, default: 'Trophy' },
  color: { type: String, default: '#22c55e' },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 },
}, { timestamps: true });

export const Sport = mongoose.model('Sport', sportSchema);
