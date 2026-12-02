import { Router } from 'express';
import crypto from 'node:crypto';
import validator from 'validator';
import bcrypt from 'bcryptjs';
import { model } from '../store.js';
import { requireAdmin, asyncHandler, HttpError, pagination, pageMeta, toPlain, toPlainList, logActivity } from '../middleware.js';

export const adminCrudRouter = Router();
adminCrudRouter.use(requireAdmin);

const RESOURCES = ['predictions', 'coupons', 'promotions', 'competitions', 'sports', 'admins', 'settings'];
const MODEL_NAME = {
  predictions: 'Prediction', coupons: 'Coupon', promotions: 'Promotion',
  competitions: 'Competition', sports: 'Sport', admins: 'Admin', settings: 'Setting',
};

const fail = (field, message) => { throw new HttpError(400, 'Données invalides.', { [field]: message }); };
const clean = (value, max = 500) => validator.escape(String(value ?? '').trim()).slice(0, max);
const str = (data, key, { required = false, max = 500, fallback = '' } = {}) => {
  const raw = data[key];
  if (raw === undefined || raw === null || raw === '') {
    if (required) fail(key, 'Ce champ est obligatoire.');
    return fallback;
  }
  return clean(raw, max);
};
const num = (data, key, { required = false, min = -Infinity, max = Infinity, fallback = 0 } = {}) => {
  if (data[key] === undefined || data[key] === null || data[key] === '') {
    if (required) fail(key, 'Ce champ est obligatoire.');
    return fallback;
  }
  const value = Number(data[key]);
  if (!Number.isFinite(value)) fail(key, 'Nombre invalide.');
  if (value < min || value > max) fail(key, `Valeur comprise entre ${min} et ${max} attendue.`);
  return value;
};
const bool = (data, key, fallback = false) => {
  if (data[key] === undefined) return fallback;
  return data[key] === true || data[key] === 'true' || data[key] === 1 || data[key] === '1';
};
const dateOrNull = (data, key, required = false) => {
  if (!data[key]) { if (required) fail(key, 'Date obligatoire.'); return null; }
  const d = new Date(data[key]);
  if (Number.isNaN(d.getTime())) fail(key, 'Date invalide.');
  return d;
};
const enumVal = (data, key, values, fallback = values[0]) => {
  if (!data[key]) return fallback;
  if (!values.includes(data[key])) fail(key, `Valeurs possibles : ${values.join(', ')}.`);
  return data[key];
};
const urlVal = (data, key, required = false) => {
  const value = String(data[key] || '').trim();
  if (!value) { if (required) fail(key, 'URL obligatoire.'); return ''; }
  if (!validator.isURL(value, { require_protocol: true })) fail(key, 'URL invalide (https:// attendu).');
  return value;
};
const slugify = (value) => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function uniqueCode(prefix) {
  let code;
  let tries = 0;
  do {
    code = `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    tries += 1;
  } while (await model('Coupon').findOne({ code }) && tries < 10);
  return code;
}

function normalizePrediction(data, existing, req) {
  const published = bool(data, 'published', existing?.published ?? false);
  const out = {
    homeTeam: str(data, 'homeTeam', { required: true, max: 100 }),
    awayTeam: str(data, 'awayTeam', { required: true, max: 100 }),
    competition: str(data, 'competition', { required: true, max: 120 }),
    sport: str(data, 'sport', { fallback: 'football', max: 40 }),
    matchDate: dateOrNull(data, 'matchDate', true),
    betType: str(data, 'betType', { required: true, max: 120 }),
    selection: str(data, 'selection', { required: true, max: 120 }),
    odds: num(data, 'odds', { required: true, min: 1.01, max: 1000 }),
    confidence: num(data, 'confidence', { min: 1, max: 100, fallback: 70 }),
    analysis: str(data, 'analysis', { max: 4000 }),
    explanation: str(data, 'explanation', { max: 4000 }),
    status: enumVal(data, 'status', ['pending', 'won', 'lost', 'cancelled', 'postponed'], existing?.status || 'pending'),
    category: enumVal(data, 'category', ['free', 'vip', 'daily', 'premium'], existing?.category || 'free'),
    featured: bool(data, 'featured', existing?.featured ?? false),
    published,
    publishedAt: published ? (existing?.publishedAt || dateOrNull(data, 'publishedAt') || new Date()) : null,
    homeLogo: urlVal(data, 'homeLogo') || str(data, 'homeLogo', { max: 500 }),
    awayLogo: urlVal(data, 'awayLogo') || str(data, 'awayLogo', { max: 500 }),
    competitionLogo: urlVal(data, 'competitionLogo') || str(data, 'competitionLogo', { max: 500 }),
    matchId: str(data, 'matchId', { max: 100 }),
  };
  if (!existing) out.createdBy = req.admin?.name || 'admin';
  return out;
}

function normalizeCoupon(data, existing, req) {
  const selectionsRaw = Array.isArray(data.selections) ? data.selections : existing?.selections || [];
  if (!selectionsRaw.length) fail('selections', 'Ajoutez au moins une sélection.');
  const selections = selectionsRaw.map((s, index) => {
    if (!s?.homeTeam || !s?.awayTeam || !s?.betType || !s?.selection) fail('selections', `Sélection ${index + 1} incomplète.`);
    const odds = Number(s.odds);
    if (!Number.isFinite(odds) || odds < 1.01 || odds > 1000) fail('selections', `Cote invalide pour la sélection ${index + 1}.`);
    return {
      ...(s._id ? { _id: s._id } : {}),
      matchId: str(s, 'matchId', { max: 100 }),
      homeTeam: clean(s.homeTeam, 100), awayTeam: clean(s.awayTeam, 100),
      competition: clean(s.competition || '', 120),
      matchDate: s.matchDate ? dateOrNull(s, 'matchDate') : null,
      betType: clean(s.betType, 120), selection: clean(s.selection, 120),
      odds,
      status: enumVal(s, 'status', ['pending', 'won', 'lost', 'cancelled'], 'pending'),
    };
  });
  const totalOdds = Math.round(selections.reduce((product, s) => product * s.odds, 1) * 1000) / 1000;
  const published = bool(data, 'published', existing?.published ?? false);
  const out = {
    title: str(data, 'title', { required: true, max: 160 }),
    description: str(data, 'description', { max: 2000 }),
    code: data.code ? clean(data.code, 40).toUpperCase() : (existing?.code || ''),
    category: enumVal(data, 'category', ['daily', 'vip', 'free', 'archive'], existing?.category || 'daily'),
    selections, totalOdds,
    expiresAt: dateOrNull(data, 'expiresAt'),
    status: enumVal(data, 'status', ['pending', 'won', 'lost', 'cancelled'], existing?.status || 'pending'),
    published,
    publishedAt: published ? (existing?.publishedAt || new Date()) : null,
  };
  if (!existing) out.createdBy = req.admin?.name || 'admin';
  return out;
}

function normalizePromotion(data, existing, req) {
  const out = {
    label: str(data, 'label', { required: true, max: 120 }),
    code: str(data, 'code', { required: true, max: 40 }).toUpperCase(),
    bookmaker: str(data, 'bookmaker', { required: true, max: 120 }),
    link: urlVal(data, 'link', true),
    text: str(data, 'text', { max: 2000 }),
    image: urlVal(data, 'image'),
    startDate: dateOrNull(data, 'startDate') || new Date(),
    endDate: dateOrNull(data, 'endDate'),
    active: bool(data, 'active', true),
  };
  if (out.endDate && out.startDate && new Date(out.endDate) < new Date(out.startDate)) fail('endDate', 'La date de fin doit être postérieure à la date de début.');
  if (!existing) out.createdBy = req.admin?.name || 'admin';
  return out;
}

function normalizeCompetition(data, existing) {
  const name = str(data, 'name', { required: true, max: 120 });
  return {
    name,
    slug: str(data, 'slug', { fallback: existing?.slug || slugify(name), max: 120 }) || slugify(name),
    sport: str(data, 'sport', { fallback: 'football', max: 40 }),
    country: str(data, 'country', { max: 80 }),
    logo: urlVal(data, 'logo') || str(data, 'logo', { max: 500 }),
    season: str(data, 'season', { max: 40 }),
    apiId: data.apiId ? num(data, 'apiId', { min: 1 }) : null,
    popular: bool(data, 'popular'),
    active: bool(data, 'active', true),
    order: num(data, 'order', { fallback: 0 }),
  };
}

function normalizeSport(data, existing) {
  const name = str(data, 'name', { required: true, max: 80 });
  return {
    name,
    slug: str(data, 'slug', { fallback: existing?.slug || slugify(name), max: 80 }) || slugify(name),
    icon: str(data, 'icon', { fallback: 'Trophy', max: 40 }),
    color: /^#[0-9a-fA-F]{6}$/.test(String(data.color || '')) ? data.color : '#22c55e',
    active: bool(data, 'active', true),
    order: num(data, 'order', { fallback: 0 }),
  };
}

function normalizeSetting(data) {
  if (!data.key) fail('key', 'Clé obligatoire.');
  if (data.value === undefined) fail('value', 'Valeur obligatoire.');
  return {
    key: slugify(data.key).replace(/-/g, ''),
    value: typeof data.value === 'string' ? clean(data.value, 8000) : data.value,
    description: str(data, 'description', { max: 500 }),
    group: str(data, 'group', { fallback: 'general', max: 40 }),
  };
}

async function normalizeAdmin(data, existing, req) {
  const out = {
    name: str(data, 'name', { required: true, max: 80 }),
    email: String(data.email || '').trim().toLowerCase(),
    role: 'admin',
    active: bool(data, 'active', true),
  };
  if (!validator.isEmail(out.email)) fail('email', 'Adresse e-mail invalide.');
  if (data.password) {
    if (String(data.password).length < 8) fail('password', 'Minimum 8 caractères.');
    out.passwordHash = await bcrypt.hash(String(data.password), 12);
  } else if (!existing) fail('password', 'Mot de passe obligatoire.');
  return out;
}

const NORMALIZERS = {
  predictions: normalizePrediction,
  coupons: normalizeCoupon,
  promotions: normalizePromotion,
  competitions: normalizeCompetition,
  sports: normalizeSport,
  settings: normalizeSetting,
  admins: normalizeAdmin,
};

function listQuery(resource, req) {
  const query = {};
  if (req.query.status && req.query.status !== 'all') query.status = String(req.query.status);
  if (req.query.category && req.query.category !== 'all') query.category = String(req.query.category);
  if (req.query.sport && req.query.sport !== 'all') query.sport = String(req.query.sport);
  if (req.query.search) {
    const regex = { $regex: validator.escape(String(req.query.search)), $options: 'i' };
    if (resource === 'predictions') query.$or = [{ homeTeam: regex }, { awayTeam: regex }, { competition: regex }];
    else if (resource === 'coupons') query.$or = [{ title: regex }, { code: regex }];
    else if (resource === 'competitions' || resource === 'sports') query.name = regex;
    else if (resource === 'admins') query.email = regex;
  }
  return query;
}

const SORTS = {
  predictions: { createdAt: -1 }, coupons: { createdAt: -1 }, promotions: { createdAt: -1 },
  competitions: { order: 1, name: 1 }, sports: { order: 1, name: 1 },
  admins: { createdAt: -1 }, settings: { group: 1, key: 1 },
};

adminCrudRouter.get('/:resource', asyncHandler(async (req, res) => {
  const resource = req.params.resource;
  if (!RESOURCES.includes(resource)) throw new HttpError(404, 'Ressource inconnue.');
  const { page, limit, skip } = pagination(req);
  const query = listQuery(resource, req);
  const [items, total] = await Promise.all([
    model(MODEL_NAME[resource]).find(query).sort(SORTS[resource]).skip(skip).limit(limit),
    model(MODEL_NAME[resource]).countDocuments(query),
  ]);
  res.json({ success: true, items: toPlainList(items), meta: pageMeta(total, page, limit) });
}));

adminCrudRouter.get('/:resource/:id', asyncHandler(async (req, res) => {
  const resource = req.params.resource;
  if (!RESOURCES.includes(resource)) throw new HttpError(404, 'Ressource inconnue.');
  const item = await model(MODEL_NAME[resource]).findById(req.params.id);
  if (!item) throw new HttpError(404, 'Élément introuvable.');
  res.json({ success: true, item: toPlain(item) });
}));

adminCrudRouter.post('/:resource', asyncHandler(async (req, res) => {
  const resource = req.params.resource;
  if (!RESOURCES.includes(resource)) throw new HttpError(404, 'Ressource inconnue.');
  const Store = model(MODEL_NAME[resource]);
  let data = req.body || {};
  if (resource === 'coupons' && !data.code) data = { ...data, code: await uniqueCode('EP') };
  if (resource === 'admins') {
    const count = await Store.countDocuments({ active: true });
    if (count === 0 && !data.email) fail('email', 'Email obligatoire.');
  }
  const normalized = await NORMALIZERS[resource](data, null, req);
  if (resource === 'admins' && await Store.findOne({ email: normalized.email })) throw new HttpError(409, 'Cet email est déjà utilisé.');
  if (resource === 'coupons' && await Store.findOne({ code: normalized.code })) normalized.code = await uniqueCode('EP');
  if (resource === 'settings' && await Store.findOne({ key: normalized.key })) throw new HttpError(409, 'Cette clé existe déjà.');
  const created = await Store.create(normalized);
  await logActivity(req, 'create', resource, toPlain(created).id, { title: created.title || created.name || created.key || created.code });
  res.status(201).json({ success: true, item: toPlain(created), message: 'Créé avec succès.' });
}));

adminCrudRouter.put('/:resource/:id', asyncHandler(async (req, res) => {
  const resource = req.params.resource;
  if (!RESOURCES.includes(resource)) throw new HttpError(404, 'Ressource inconnue.');
  const Store = model(MODEL_NAME[resource]);
  const existing = await Store.findById(req.params.id);
  if (!existing) throw new HttpError(404, 'Élément introuvable.');
  const normalized = await NORMALIZERS[resource](req.body || {}, existing, req);
  if (resource === 'admins') {
    if (normalized.active === false && String(existing._id || existing.id) === String(req.admin.id)) fail('active', 'Vous ne pouvez pas désactiver votre propre compte.');
    const duplicate = await Store.findOne({ email: normalized.email });
    if (duplicate && String(duplicate._id || duplicate.id) !== String(existing._id || existing.id)) throw new HttpError(409, 'Cet email est déjà utilisé.');
  }
  const updated = await Store.findByIdAndUpdate(req.params.id, { $set: normalized });
  await logActivity(req, 'update', resource, toPlain(updated).id, { title: updated.title || updated.name || updated.key || updated.code });
  res.json({ success: true, item: toPlain(updated), message: 'Modifications enregistrées.' });
}));

adminCrudRouter.delete('/:resource/:id', asyncHandler(async (req, res) => {
  const resource = req.params.resource;
  if (!RESOURCES.includes(resource)) throw new HttpError(404, 'Ressource inconnue.');
  const Store = model(MODEL_NAME[resource]);
  const existing = await Store.findById(req.params.id);
  if (!existing) throw new HttpError(404, 'Élément introuvable.');
  if (resource === 'admins') {
    if (String(existing._id || existing.id) === String(req.admin.id)) fail('admin', 'Vous ne pouvez pas supprimer votre propre compte.');
    const active = await Store.countDocuments({ active: true });
    if (existing.active && active <= 1) fail('admin', 'Au moins un administrateur actif est requis.');
  }
  await Store.findByIdAndDelete(req.params.id);
  await logActivity(req, 'delete', resource, toPlain(existing).id, { title: existing.title || existing.name || existing.key || existing.code });
  res.json({ success: true, message: 'Élément supprimé.' });
}));
