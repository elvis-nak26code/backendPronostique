import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';
import { config } from './config.js';
import { publicRouter } from './routes/public.js';
import { adminAuthRouter } from './routes/adminAuth.js';
import { adminCrudRouter } from './routes/adminCrud.js';
import { errorHandler, notFound } from './middleware.js';
import { dbState } from './db.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: false, // les images viennent de domaines tiers configurables
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || config.clientUrl.includes('*') || config.clientUrl.includes(origin)) return callback(null, true);
      return callback(new Error('Origine non autorisée par CORS.'));
    },
    credentials: false,
  }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 400,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message: 'Trop de requêtes, veuillez réessayer dans quelques instants.' },
  });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message: 'Trop de tentatives de connexion. Réessayez plus tard.' },
  });

  app.use('/api', apiLimiter);
  app.use(express.json({ limit: '1mb' }));
  app.use(mongoSanitize({ replaceWith: '_' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      status: 'ok',
      storage: dbState.connected ? 'mongodb' : 'memory',
      time: new Date().toISOString(),
    });
  });

  app.use('/api/admin/login', loginLimiter);
  app.use('/api/admin', adminAuthRouter, adminCrudRouter);
  app.use('/api', publicRouter);
  app.use('/api', notFound);
  app.use(errorHandler);

  return app;
}
