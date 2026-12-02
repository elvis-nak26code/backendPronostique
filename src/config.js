import dotenv from 'dotenv';
import crypto from 'node:crypto';

dotenv.config();

const number = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const jwtSecret = process.env.JWT_SECRET?.trim();

// En développement uniquement, une clé éphémère évite de bloquer le démarrage.
// Elle change à chaque redémarrage : les sessions sont donc invalidas.
if (!jwtSecret && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET doit être défini en production.');
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: number(process.env.PORT, 5000),
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  jwt: {
    secret: jwtSecret || crypto.randomBytes(48).toString('hex'),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    ephemeral: !jwtSecret,
  },
  mongoUri: process.env.MONGODB_URI || '',
  provider: (process.env.SPORTS_PROVIDER || 'demo').toLowerCase(),
  apiFootball: {
    key: process.env.API_FOOTBALL_KEY || '',
    baseUrl: process.env.API_FOOTBALL_BASE_URL || 'https://v3.football.api-sports.io',
    cacheTtl: number(process.env.API_CACHE_TTL_SECONDS, 60),
    dailyQuota: number(process.env.API_DAILY_QUOTA, 100),
  },
  syncIntervalMinutes: number(process.env.SYNC_INTERVAL_MINUTES, 2),
  standingsLimit: number(process.env.SYNC_STANDINGS_LIMIT, 2),
  seedDemo: process.env.SEED_DEMO === 'true' || (process.env.SEED_DEMO !== 'false' && process.env.NODE_ENV !== 'production'),
  demoAdmin: {
    email: process.env.DEMO_ADMIN_EMAIL || 'admin@elitepronos.demo',
    password: process.env.DEMO_ADMIN_PASSWORD || 'Admin1234!',
  },
  contactEmail: process.env.CONTACT_EMAIL || 'contact@elitepronos.example',
};

export const isProduction = config.env === 'production';
