import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { model } from '../store.js';
import { dbState } from '../db.js';
import { requireAdmin, asyncHandler, HttpError, pagination, pageMeta, toPlain, toPlainList, logActivity, validate } from '../middleware.js';
import { computeStats } from '../services/stats.js';
import { syncMatches, syncStatus } from '../services/sync.js';
import { providerStatus } from '../services/providers/index.js';

export const adminAuthRouter = Router();

adminAuthRouter.post('/login', validate({
  email: [{ required: true, isEmail: true }],
  password: [{ required: true, minLength: 6 }],
}), asyncHandler(async (req, res) => {
  const email = String(req.data.email).toLowerCase();
  const admin = await model('Admin').findOne({ email, active: true, role: 'admin' }).select('+passwordHash');
  if (!admin || !admin.passwordHash || !(await bcrypt.compare(req.data.password, admin.passwordHash))) {
    await logActivity(req, 'login_failed', 'Admin', email, { email }, 'warn');
    throw new HttpError(401, 'Identifiants incorrects.');
  }
  const plain = toPlain(admin);
  await model('Admin').findByIdAndUpdate(admin._id || admin.id, { $set: { lastLoginAt: new Date() } });
  await logActivity(req, 'login', 'Admin', plain.id, { email });
  const token = jwt.sign(
    { id: plain.id, name: plain.name, email: plain.email, role: plain.role },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn },
  );
  res.json({ success: true, token, admin: plain });
}));

adminAuthRouter.use(requireAdmin);

adminAuthRouter.get('/me', asyncHandler(async (req, res) => {
  const admin = await model('Admin').findById(req.admin.id);
  if (!admin || !admin.active || admin.role !== 'admin') throw new HttpError(403, 'Compte administrateur désactivé ou non autorisé.');
  res.json({ success: true, admin: toPlain(admin) });
}));

adminAuthRouter.get('/dashboard', asyncHandler(async (_req, res) => {
  const [predictions, coupons, promotions, logs, stats] = await Promise.all([
    model('Prediction').find({}),
    model('Coupon').find({}),
    model('Promotion').find({ active: true }),
    model('ActivityLog').find({}).sort({ createdAt: -1 }).limit(8),
    computeStats(),
  ]);
  const pending = predictions.filter((p) => p.status === 'pending').length;
  const activeCoupons = coupons.filter((c) => c.published && c.status === 'pending').length;
  res.json({
    success: true,
    dashboard: {
      totals: {
        predictions: predictions.length,
        pending,
        won: stats.predictions.won,
        lost: stats.predictions.lost,
        coupons: coupons.length,
        activeCoupons,
        promotions: promotions.length,
        winRate: stats.predictions.winRate,
        roi: stats.predictions.roi,
      },
      performance: stats.predictions.byMonth.slice(-6),
      recentActivity: toPlainList(logs),
    },
  });
}));

adminAuthRouter.get('/stats', asyncHandler(async (_req, res) => {
  res.json({ success: true, stats: await computeStats() });
}));

adminAuthRouter.get('/history', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req);
  const type = req.query.type === 'coupons' ? 'Coupon' : 'Prediction';
  const query = type === 'Coupon' ? { status: { $in: ['won', 'lost', 'cancelled'] } } : { status: { $in: ['won', 'lost', 'cancelled', 'postponed'] } };
  const [items, total] = await Promise.all([
    model(type).find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    model(type).countDocuments(query),
  ]);
  res.json({ success: true, items: toPlainList(items), meta: pageMeta(total, page, limit) });
}));

adminAuthRouter.get('/matches', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req);
  const query = {};
  if (req.query.search) query.$or = [
    { 'homeTeam.name': { $regex: req.query.search, $options: 'i' } },
    { 'awayTeam.name': { $regex: req.query.search, $options: 'i' } },
    { competition: { $regex: req.query.search, $options: 'i' } },
  ];
  if (req.query.status && req.query.status !== 'all') query.status = String(req.query.status).toUpperCase();
  const [items, total] = await Promise.all([
    model('Match').find(query).sort({ kickoff: -1 }).skip(skip).limit(limit),
    model('Match').countDocuments(query),
  ]);
  res.json({ success: true, items: toPlainList(items), meta: pageMeta(total, page, limit) });
}));

adminAuthRouter.get('/logs', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req);
  const query = {};
  if (req.query.action && req.query.action !== 'all') query.action = String(req.query.action);
  const [items, total] = await Promise.all([
    model('ActivityLog').find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    model('ActivityLog').countDocuments(query),
  ]);
  res.json({ success: true, items: toPlainList(items), meta: pageMeta(total, page, limit) });
}));

adminAuthRouter.get('/api-status', asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    status: {
      ...providerStatus(),
      ...syncStatus(),
      apiKeyConfigured: Boolean(config.apiFootball.key),
      storage: dbState.connected ? 'mongodb' : 'memory',
      mongoError: dbState.error,
      cacheTtl: config.apiFootball.cacheTtl,
    },
  });
}));

adminAuthRouter.post('/sync', asyncHandler(async (req, res) => {
  const result = await syncMatches(req, { details: true });
  res.json({ success: true, result });
}));

adminAuthRouter.put('/settings/bulk', asyncHandler(async (req, res) => {
  const entries = Array.isArray(req.body?.settings) ? req.body.settings : [];
  for (const entry of entries) {
    if (!entry?.key || entry.value === undefined) continue;
    const existing = await model('Setting').findOne({ key: String(entry.key) });
    if (existing) await model('Setting').findByIdAndUpdate(existing._id || existing.id, { $set: { value: entry.value } });
    else await model('Setting').create({ key: String(entry.key), value: entry.value, group: entry.group || 'general' });
  }
  await logActivity(req, 'update', 'Setting', '', { keys: entries.map((e) => e.key) });
  res.json({ success: true, message: 'Paramètres enregistrés.' });
}));
