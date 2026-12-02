import mongoose from 'mongoose';

const promotionSchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true },
  bookmaker: { type: String, required: true, trim: true },
  link: { type: String, required: true, trim: true },
  text: { type: String, default: '' },
  image: { type: String, default: '' },
  startDate: { type: Date, default: Date.now },
  endDate: { type: Date },
  active: { type: Boolean, default: true, index: true },
  createdBy: { type: String, default: '' },
}, { timestamps: true });

promotionSchema.index({ active: 1, startDate: 1, endDate: 1 });

export const Promotion = mongoose.model('Promotion', promotionSchema);
