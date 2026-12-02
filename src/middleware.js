import jwt from 'jsonwebtoken';
import validator from 'validator';
import { config } from './config.js';
import { model } from './store.js';

export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Authentification requise.'));
  try {
    req.admin = jwt.verify(token, config.jwt.secret);
    next();
  } catch {
    next(new HttpError(401, 'Session expirée ou invalide.'));
  }
}

/** Accès strictement réservé au propriétaire : rôle "admin" vérifié dans le jeton ET en base. */
export async function requireAdmin(req, res, next) {
  try {
    await new Promise((resolve, reject) => {
      requireAuth(req, res, (error) => (error ? reject(error) : resolve()));
    });
    if (req.admin?.role !== 'admin') {
      throw new HttpError(403, 'Accès réservé à l’administrateur.');
    }
    const admin = await model('Admin').findById(req.admin.id);
    if (!admin || !admin.active || admin.role !== 'admin') {
      throw new HttpError(403, 'Compte administrateur indisponible ou non autorisé.');
    }
    req.admin = { ...req.admin, name: admin.name, email: admin.email, role: admin.role };
    next();
  } catch (error) {
    next(error);
  }
}

export function notFound(_req, _res, next) {
  next(new HttpError(404, 'Ressource introuvable.'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  const status = err.status || (err.name === 'ValidationError' ? 400 : err.code === 11000 ? 409 : 500);
  let message = err.message || 'Erreur interne du serveur.';
  if (err.code === 11000) message = 'Une entrée avec cette valeur existe déjà.';
  if (err.name === 'CastError') message = 'Identifiant invalide.';
  if (status >= 500) console.error('[ERROR]', err);
  if (config.env === 'production' && status >= 500) message = 'Erreur interne du serveur.';
  res.status(status).json({
    success: false,
    message,
    ...(err.details ? { details: err.details } : {}),
  });
}

const cleanString = (value) => (typeof value === 'string' ? validator.escape(value.trim()) : value);

/** Validateur minimaliste : { champ: [{ required: true }, { isUrl: true }, { in: [...] }] } */
export function validate(schema) {
  return (req, _res, next) => {
    const source = { ...req.body };
    const errors = {};
    const result = {};
    for (const [field, rules] of Object.entries(schema)) {
      let value = source[field];
      const required = rules.some((r) => r.required);
      if (value === undefined || value === null || value === '') {
        if (required) errors[field] = 'Ce champ est obligatoire.';
        else if (rules.some((r) => r.default !== undefined)) value = rules.find((r) => r.default !== undefined).default;
        else continue;
      }
      if (typeof value === 'string' && !rules.some((r) => r.noEscape)) value = cleanString(value);
      for (const rule of rules) {
        if (rule.isEmail && !validator.isEmail(String(value))) errors[field] = 'Adresse e-mail invalide.';
        if (rule.isUrl && value && !validator.isURL(String(value), { require_protocol: true })) errors[field] = 'URL invalide (http:// ou https:// attendu).';
        if (rule.isDate && value && Number.isNaN(new Date(value).getTime())) errors[field] = 'Date invalide.';
        if (rule.minLength && String(value).length < rule.minLength) errors[field] = `Minimum ${rule.minLength} caractères.`;
        if (rule.maxLength && String(value).length > rule.maxLength) errors[field] = `Maximum ${rule.maxLength} caractères.`;
        if (rule.isNumeric && !validator.isNumeric(String(value))) errors[field] = 'Nombre invalide.';
        if (rule.isFloat && !validator.isFloat(String(value))) errors[field] = 'Nombre décimal invalide.';
        if (rule.in && !rule.in.includes(value)) errors[field] = `Valeur autorisée : ${rule.in.join(', ')}.`;
        if (rule.min !== undefined && Number(value) < rule.min) errors[field] = `Valeur minimale : ${rule.min}.`;
        if (rule.max !== undefined && Number(value) > rule.max) errors[field] = `Valeur maximale : ${rule.max}.`;
        if (rule.custom && !rule.custom(value, source)) errors[field] = rule.message || 'Valeur invalide.';
      }
      if (errors[field]) continue;
      if (ruleDate(rules)) value = new Date(value);
      if (ruleNumber(rules)) value = Number(value);
      result[field] = value;
    }
    if (Object.keys(errors).length) throw new HttpError(400, 'Données invalides.', errors);
    req.data = { ...req.body, ...result };
    next();
  };
}

const ruleDate = (rules) => rules.some((r) => r.isDate);
const ruleNumber = (rules) => rules.some((r) => r.isFloat || r.isNumeric || r.min !== undefined || r.max !== undefined);

export async function logActivity(req, action, entity, entityId = '', details = {}, level = 'info') {
  try {
    await model('ActivityLog').create({
      action,
      entity,
      entityId: String(entityId || ''),
      details,
      adminId: req?.admin?.id || '',
      adminName: req?.admin?.name || 'Système',
      ip: req?.ip || '',
      level,
    });
  } catch (error) {
    console.warn('[LOG] Impossible d\'écrire le journal :', error.message);
  }
}

export const pagination = (req) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 12));
  return { page, limit, skip: (page - 1) * limit };
};

export const pageMeta = (total, page, limit) => ({
  total,
  page,
  limit,
  pages: Math.max(1, Math.ceil(total / limit)),
});

export const toPlain = (doc) => {
  if (!doc) return null;
  const value = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  // JSON sérialise correctement les ObjectId MongoDB en chaînes hexadécimales.
  const plain = JSON.parse(JSON.stringify(value));
  const rawId = value._id ?? value.id ?? plain._id ?? plain.id;
  plain.id = rawId != null ? String(rawId) : '';
  delete plain._id;
  delete plain.__v;
  delete plain.passwordHash;
  delete plain.password;
  return plain;
};

export const toPlainList = (docs = []) => docs.map(toPlain);
