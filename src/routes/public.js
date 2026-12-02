import { Router } from 'express';
import { model, clone } from '../store.js';
import { dbState } from '../db.js';
import { liveData, providerStatus } from '../services/providers/index.js';
import { syncStatus } from '../services/sync.js';
import { asyncHandler, HttpError, pagination, pageMeta, toPlain, toPlainList, validate } from '../middleware.js';
import { config } from '../config.js';

export const publicRouter = Router();

const LIVE = ['1H', 'HT', '2H', 'ET', 'PEN', 'LIVE'];
const FINISHED = ['FT', 'AET', 'PEN', 'FT_PEN'];
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function setting(key, fallback = '') {
  const doc = await model('Setting').findOne({ key });
  return doc?.value ?? fallback;
}

publicRouter.get('/config', asyncHandler(async (_req, res) => {
  const keys = ['siteName', 'heroTitle', 'heroSubtitle', 'vipEnabled', 'couponsEnabled', 'refreshSeconds', 'responsibleGaming', 'legalNotice', 'contactEmail'];
  const stored = await model('Setting').find({ key: { $in: keys } });
  const values = Object.fromEntries(stored.map((s) => [s.key, s.value]));
  const promotion = await model('Promotion').findOne({ active: true });
  const now = new Date();
  const activePromotion = promotion && (!promotion.startDate || new Date(promotion.startDate) <= now)
    && (!promotion.endDate || new Date(promotion.endDate) >= now) ? toPlain(promotion) : null;

  res.json({
    success: true,
    config: {
      siteName: values.siteName || 'ELITE PRONOS',
      heroTitle: values.heroTitle || 'Le pronostic, élevé au rang de discipline.',
      heroSubtitle: values.heroSubtitle || '',
      vipEnabled: values.vipEnabled !== false,
      couponsEnabled: values.couponsEnabled !== false,
      refreshSeconds: Number(values.refreshSeconds) || 30,
      responsibleGaming: values.responsibleGaming || '',
      legalNotice: values.legalNotice || '',
      contactEmail: values.contactEmail || config.contactEmail,
      demoMode: !dbState.connected || !liveData,
      storage: dbState.connected ? 'mongodb' : 'memory',
      liveData,
      provider: providerStatus(),
      promotion: activePromotion,
      sync: syncStatus(),
    },
  });
}));

publicRouter.get('/sports', asyncHandler(async (_req, res) => {
  const sports = await model('Sport').find({ active: true }).sort({ order: 1, name: 1 });
  res.json({ success: true, items: toPlainList(sports) });
}));

publicRouter.get('/competitions', asyncHandler(async (req, res) => {
  const query = { active: true };
  if (req.query.sport) query.sport = String(req.query.sport);
  if (req.query.popular === 'true') query.popular = true;
  const items = await model('Competition').find(query).sort({ popular: -1, order: 1 }).limit(Number(req.query.limit) || 50);
  res.json({ success: true, items: toPlainList(items) });
}));

publicRouter.get('/teams', asyncHandler(async (req, res) => {
  const query = {};
  if (req.query.sport) query.sport = String(req.query.sport);
  if (req.query.search) query.name = { $regex: escapeRegex(req.query.search), $options: 'i' };
  const items = await model('Team').find(query).sort({ name: 1 }).limit(50);
  res.json({ success: true, items: toPlainList(items) });
}));

function dateRange(value) {
  if (!value || value === 'all') return null;
  const now = new Date();
  const base = new Date(now);
  base.setHours(0, 0, 0, 0);
  if (value === 'today') return { gte: base, lt: new Date(base.getTime() + 86400000) };
  if (value === 'tomorrow') return { gte: new Date(base.getTime() + 86400000), lt: new Date(base.getTime() + 172800000) };
  if (value === 'yesterday') return { gte: new Date(base.getTime() - 86400000), lt: base };
  if (value === 'week') return { gte: base, lt: new Date(base.getTime() + 7 * 86400000) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    const start = new Date(`${value}T00:00:00`);
    if (!Number.isNaN(start.getTime())) return { gte: start, lt: new Date(start.getTime() + 86400000) };
  }
  return null;
}

function matchQuery(req, preset) {
  const query = {};
  const now = new Date();
  if (preset === 'live') query.status = { $in: LIVE };
  if (preset === 'upcoming') {
    query.status = 'NS';
    query.kickoff = { $gte: new Date(now.getTime() - 3600000) };
  }
  if (preset === 'results') query.status = { $in: FINISHED };
  if (preset === 'calendar') query.kickoff = { $gte: new Date(now.setHours(0, 0, 0, 0)) };

  if (req.query.status && req.query.status !== 'all' && !preset) {
    const s = String(req.query.status);
    if (s === 'live') query.status = { $in: LIVE };
    else if (s === 'finished') query.status = { $in: FINISHED };
    else if (s === 'upcoming') query.status = 'NS';
    else query.status = s.toUpperCase();
  }
  const range = dateRange(req.query.date);
  if (range && !preset) query.kickoff = { $gte: range.gte, $lt: range.lt };
  if (req.query.sport) query.sport = String(req.query.sport);
  if (req.query.competition) query.competition = { $regex: escapeRegex(req.query.competition), $options: 'i' };
  if (req.query.team) {
    query.$or = [
      { 'homeTeam.name': { $regex: escapeRegex(req.query.team), $options: 'i' } },
      { 'awayTeam.name': { $regex: escapeRegex(req.query.team), $options: 'i' } },
    ];
  }
  return query;
}

async function listMatches(req, res, preset) {
  const { page, limit, skip } = pagination(req);
  const query = matchQuery(req, preset);
  const sort = preset === 'results' ? { kickoff: -1 } : { kickoff: 1 };
  const [items, total] = await Promise.all([
    model('Match').find(query).sort(sort).skip(skip).limit(limit),
    model('Match').countDocuments(query),
  ]);
  res.json({ success: true, items: toPlainList(items), meta: pageMeta(total, page, limit) });
}

publicRouter.get('/matches', asyncHandler((req, res) => listMatches(req, res)));
publicRouter.get('/matches/live', asyncHandler((req, res) => listMatches(req, res, 'live')));
publicRouter.get('/matches/upcoming', asyncHandler((req, res) => listMatches(req, res, 'upcoming')));
publicRouter.get('/matches/results', asyncHandler((req, res) => listMatches(req, res, 'results')));
publicRouter.get('/matches/calendar', asyncHandler((req, res) => listMatches(req, res, 'calendar')));

publicRouter.get('/matches/:id', asyncHandler(async (req, res) => {
  const match = await model('Match').findOne({ $or: [{ apiId: req.params.id }, { _id: req.params.id }] });
  if (!match) throw new HttpError(404, 'Match introuvable.');
  res.json({ success: true, item: toPlain(match) });
}));

publicRouter.get('/predictions', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req);
  const query = { published: true };
  if (req.query.category && req.query.category !== 'all') query.category = String(req.query.category);
  if (req.query.status && req.query.status !== 'all') query.status = String(req.query.status);
  if (req.query.sport && req.query.sport !== 'all') query.sport = String(req.query.sport);
  if (req.query.featured === 'true') query.featured = true;
  if (req.query.team) query.$or = [
    { homeTeam: { $regex: escapeRegex(req.query.team), $options: 'i' } },
    { awayTeam: { $regex: escapeRegex(req.query.team), $options: 'i' } },
  ];
  const [items, total] = await Promise.all([
    model('Prediction').find(query).sort({ publishedAt: -1, createdAt: -1 }).skip(skip).limit(limit),
    model('Prediction').countDocuments(query),
  ]);
  res.json({ success: true, items: toPlainList(items), meta: pageMeta(total, page, limit) });
}));

publicRouter.get('/predictions/:id', asyncHandler(async (req, res) => {
  const item = await model('Prediction').findById(req.params.id);
  if (!item || !item.published) throw new HttpError(404, 'Pronostic introuvable.');
  res.json({ success: true, item: toPlain(item) });
}));

publicRouter.get('/coupons', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req);
  const query = { published: true };
  if (req.query.category && req.query.category !== 'all') query.category = String(req.query.category);
  if (req.query.status && req.query.status !== 'all') query.status = String(req.query.status);
  const [items, total] = await Promise.all([
    model('Coupon').find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    model('Coupon').countDocuments(query),
  ]);
  res.json({ success: true, items: toPlainList(items), meta: pageMeta(total, page, limit) });
}));

publicRouter.get('/coupons/:id', asyncHandler(async (req, res) => {
  const item = await model('Coupon').findById(req.params.id);
  if (!item || !item.published) throw new HttpError(404, 'Coupon introuvable.');
  res.json({ success: true, item: toPlain(item) });
}));

publicRouter.get('/stats/overview', asyncHandler(async (_req, res) => {
  const { computeStats } = await import('../services/stats.js');
  const stats = await computeStats();
  res.json({ success: true, stats, demoMode: !dbState.connected || !liveData });
}));

publicRouter.get('/promotions/active', asyncHandler(async (_req, res) => {
  const now = new Date();
  const items = await model('Promotion').find({ active: true });
  const active = items.filter((p) => (!p.startDate || new Date(p.startDate) <= now) && (!p.endDate || new Date(p.endDate) >= now));
  res.json({ success: true, item: active.length ? toPlain(active[0]) : null, items: toPlainList(active) });
}));

publicRouter.post('/contact', validate({
  name: [{ required: true, minLength: 2, maxLength: 80 }],
  email: [{ required: true, isEmail: true }],
  subject: [{ maxLength: 120 }],
  message: [{ required: true, minLength: 10, maxLength: 3000 }],
}), asyncHandler(async (req, res) => {
  const { logActivity } = await import('../middleware.js');
  await logActivity(req, 'contact', 'Contact', '', clone(req.data), 'info');
  res.status(201).json({ success: true, message: 'Votre message a bien été enregistré. Nous vous répondrons dès que possible.' });
}));

export { setting };
