import mongoose from 'mongoose';

const matchSchema = new mongoose.Schema({
  // Identifiant fourni par le provider : clé de déduplication
  apiId: { type: String, required: true, unique: true, index: true },
  source: { type: String, enum: ['api', 'demo'], default: 'demo' },
  sport: { type: String, default: 'football', index: true },
  competition: { type: String, default: '' },
  competitionId: { type: String, default: '' },
  competitionLogo: { type: String, default: '' },
  homeTeam: {
    id: String, name: { type: String, required: true }, logo: String, shortName: String,
  },
  awayTeam: {
    id: String, name: { type: String, required: true }, logo: String, shortName: String,
  },
  kickoff: { type: Date, required: true, index: true },
  status: { type: String, default: 'NS', index: true }, // NS, 1H, HT, 2H, FT, ET, PEN, POSTP, CANC, SUSP
  statusLong: { type: String, default: '' },
  minute: { type: Number },
  score: {
    home: { type: Number, default: null },
    away: { type: Number, default: null },
    homePenalty: { type: Number, default: null },
    awayPenalty: { type: Number, default: null },
  },
  venue: { type: String, default: '' },
  round: { type: String, default: '' },
  referee: { type: String, default: '' },
  odds: { type: mongoose.Schema.Types.Mixed, default: {} },
  statistics: { type: mongoose.Schema.Types.Mixed, default: {} },
  events: { type: [mongoose.Schema.Types.Mixed], default: [] },
  lineups: { type: mongoose.Schema.Types.Mixed, default: {} },
  standings: { type: [mongoose.Schema.Types.Mixed], default: [] },
  lastUpdated: { type: Date, default: Date.now },
}, { timestamps: true });

matchSchema.index({ kickoff: 1, status: 1 });
matchSchema.index({ competition: 1, kickoff: 1 });

export const Match = mongoose.model('Match', matchSchema);
