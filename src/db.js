import mongoose from 'mongoose';
import { config, isProduction } from './config.js';

export const dbState = { connected: false, error: null };

/**
 * Connexion MongoDB tolérante : l'API reste fonctionnelle avec un stockage
 * en mémoire si aucune URI n'est fournie ou si le serveur est injoignable.
 * Le mode est toujours signalé au frontend via /api/config.
 */
export async function connectDatabase() {
  if (!config.mongoUri) {
    dbState.error = 'MONGODB_URI absente — stockage en mémoire (mode démonstration).';
    return false;
  }

  mongoose.set('strictQuery', true);
  try {
    await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: isProduction ? 10000 : 3000,
      maxPoolSize: 10,
    });
    dbState.connected = true;
    dbState.error = null;
    console.log('[DB] MongoDB connectée.');
    return true;
  } catch (error) {
    dbState.connected = false;
    dbState.error = error.message;
    console.warn(`[DB] MongoDB indisponible (${error.message}) — bascule en stockage mémoire.`);
    return false;
  }
}

export async function closeDatabase() {
  if (dbState.connected) await mongoose.disconnect();
}
