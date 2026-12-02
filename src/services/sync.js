import { config } from '../config.js';
import { model } from '../store.js';
import { provider, liveData } from './providers/index.js';
import { invalidate } from './cache.js';
import { logActivity } from '../middleware.js';

const state = {
  lastSyncAt: null,
  lastDurationMs: 0,
  lastCounts: { live: 0, fixtures: 0, results: 0, details: 0 },
  lastError: null,
  running: false,
};

let io = null;
export const setSocket = (socket) => { io = socket; };
export const emit = (event, payload) => { io?.emit(event, payload); };

async function upsertMatches(matches) {
  const valid = matches.filter((item) => (
    item.apiId && item.kickoff && !Number.isNaN(new Date(item.kickoff).getTime())
  ));
  if (!valid.length) return { created: 0, updated: 0 };

  const Match = model('Match');

  // MongoDB : écritures groupées par lots pour éviter des milliers d'allers-retours.
  if (typeof Match.bulkWrite === 'function') {
    const now = new Date();
    let created = 0;
    let updated = 0;
    for (let index = 0; index < valid.length; index += 500) {
      const chunk = valid.slice(index, index + 500).map((item) => ({
        updateOne: {
          filter: { apiId: String(item.apiId) },
          update: {
            $set: { ...item, apiId: String(item.apiId), lastUpdated: item.lastUpdated || now },
            $setOnInsert: { createdAt: now },
          },
          upsert: true,
        },
      }));
      const result = await Match.bulkWrite(chunk, { ordered: false });
      created += result.upsertedCount || 0;
      updated += result.modifiedCount || 0;
    }
    return { created, updated };
  }

  // Stockage mémoire : même logique, sans bulkWrite.
  let created = 0;
  let updated = 0;
  for (const item of valid) {
    const existing = await Match.findOne({ apiId: String(item.apiId) });
    if (existing) {
      await Match.findOneAndUpdate({ apiId: String(item.apiId) }, { $set: item });
      updated += 1;
    } else {
      await Match.create({ ...item, apiId: String(item.apiId) });
      created += 1;
    }
  }
  return { created, updated };
}

export async function syncMatches(req = null, { details = true } = {}) {
  if (state.running) return { ...state, skipped: true };
  state.running = true;
  const started = Date.now();
  try {
    const today = new Date();
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);

    const [live, fixturesToday, fixturesTomorrow, results] = await Promise.all([
      provider.getLive().catch((e) => { state.lastError = e.message; return []; }),
      provider.getFixtures(today).catch((e) => { state.lastError = e.message; return []; }),
      provider.getFixtures(tomorrow).catch((e) => { state.lastError = e.message; return []; }),
      provider.getResults(yesterday).catch((e) => { state.lastError = e.message; return []; }),
    ]);

    const all = [...live, ...fixturesToday, ...fixturesTomorrow, ...results];
    const unique = [...new Map(all.map((m) => [String(m.apiId), m])).values()];
    const { created, updated } = liveData ? await upsertMatches(unique) : { created: 0, updated: 0 };

    let detailsCount = 0;
    if (liveData && details && live.length) {
      const Match = model('Match');
      const refreshable = await Match.find({ apiId: { $in: live.map((m) => String(m.apiId)) } })
        .sort({ lastUpdated: 1 }).limit(3);
      for (const match of refreshable) {
        try {
          const detail = await provider.getMatchDetails(match.apiId);
          if (detail) {
            await Match.findOneAndUpdate({ apiId: String(match.apiId) }, {
              $set: {
                statistics: detail.statistics || {},
                events: detail.events || [],
                lineups: detail.lineups || {},
                referee: detail.referee || '',
                lastUpdated: new Date(),
              },
            });
            detailsCount += 1;
          }
        } catch (error) {
          state.lastError = error.message;
        }
      }
    }

    let standingsCount = 0;
    if (liveData && config.standingsLimit > 0) {
      const leagueIds = [...new Set(unique.map((m) => String(m.competitionId || '')).filter(Boolean))].slice(0, config.standingsLimit);
      for (const leagueId of leagueIds) {
        try {
          const rows = await provider.getStandings(leagueId, new Date().getFullYear());
          if (!rows.length) continue;
          const affected = await model('Match').find({ competitionId: leagueId });
          for (const match of affected) {
            await model('Match').findOneAndUpdate({ apiId: String(match.apiId) }, { $set: { standings: rows } });
          }
          standingsCount += 1;
        } catch (error) {
          state.lastError = error.message;
        }
      }
    }

    invalidate('provider:');
    state.lastSyncAt = new Date();
    state.lastDurationMs = Date.now() - started;
    state.lastCounts = { live: live.length, fixtures: fixturesToday.length + fixturesTomorrow.length, results: results.length, details: detailsCount, standings: standingsCount, created, updated };
    emit('matches:updated', { at: state.lastSyncAt, counts: state.lastCounts });
    if (req && (created || updated)) {
      await logActivity(req, 'sync', 'Match', '', state.lastCounts);
    }
    return { success: true, ...state };
  } catch (error) {
    state.lastError = error.message;
    state.lastSyncAt = new Date();
    await logActivity(req, 'sync_error', 'Match', '', { error: error.message }, 'error');
    throw error;
  } finally {
    state.running = false;
  }
}

export const syncStatus = () => ({ ...state, liveData, intervalMinutes: config.syncIntervalMinutes });

export function startScheduler() {
  const interval = Math.max(1, config.syncIntervalMinutes) * 60 * 1000;
  const timer = setInterval(() => {
    syncMatches(null).catch((e) => console.warn('[SYNC]', e.message));
  }, interval);
  timer.unref();
  console.log(`[SYNC] Actualisation automatique toutes les ${config.syncIntervalMinutes} min.`);
  return timer;
}
