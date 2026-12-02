import { config } from '../../config.js';
import { cached } from '../cache.js';

const counters = { requestsToday: 0, date: new Date().toDateString(), errors: 0, lastError: null };

function checkQuota() {
  if (counters.date !== new Date().toDateString()) {
    counters.date = new Date().toDateString();
    counters.requestsToday = 0;
  }
  if (counters.requestsToday >= config.apiFootball.dailyQuota) {
    throw new Error('Quota quotidien de l\'API atteint — aucune requête supplémentaire effectuée.');
  }
}

async function request(path, params = {}) {
  if (!config.apiFootball.key) throw new Error('Clé API-Football absente.');
  checkQuota();
  const url = new URL(path, `${config.apiFootball.baseUrl}/`);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  });
  counters.requestsToday += 1;
  const response = await fetch(url, {
    headers: { 'x-apisports-key': config.apiFootball.key },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`API-Football HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.errors?.length) throw new Error(Object.values(payload.errors)[0]);
  return payload.response;
}

const isoDay = (date) => new Date(date).toISOString().slice(0, 10);

function mapFixture(fixture) {
  const t = fixture.teams || {};
  const g = fixture.goals || {};
  const status = fixture.fixture?.status || {};
  return {
    apiId: String(fixture.fixture?.id),
    source: 'api',
    sport: 'football',
    competition: fixture.league?.name || '',
    competitionId: String(fixture.league?.id || ''),
    competitionLogo: fixture.league?.logo || '',
    homeTeam: { id: String(t.home?.id || ''), name: t.home?.name || 'À définir', logo: t.home?.logo || '', shortName: t.home?.name?.slice(0, 3).toUpperCase() },
    awayTeam: { id: String(t.away?.id || ''), name: t.away?.name || 'À définir', logo: t.away?.logo || '', shortName: t.away?.name?.slice(0, 3).toUpperCase() },
    kickoff: new Date(fixture.fixture?.date),
    status: status.short || 'NS',
    statusLong: status.long || '',
    minute: status.elapsed || null,
    score: { home: g.home ?? null, away: g.away ?? null },
    venue: fixture.fixture?.venue?.name || '',
    round: fixture.league?.round || '',
    odds: {},
    statistics: {},
    events: [],
    lineups: {},
    lastUpdated: new Date(),
  };
}

export const apiFootballProvider = {
  name: 'api-football',
  async getLive() {
    try {
      const data = await cached('af:live', config.apiFootball.cacheTtl, () => request('/fixtures', { live: 'all' }));
      return data.map(mapFixture);
    } catch (error) {
      counters.errors += 1;
      counters.lastError = error.message;
      throw error;
    }
  },
  async getFixtures(date) {
    const day = isoDay(date || Date.now());
    const data = await cached(`af:fixtures:${day}`, Math.max(config.apiFootball.cacheTtl, 300), () => request('/fixtures', { date: day }));
    return data.map(mapFixture);
  },
  async getResults(date) {
    const day = isoDay(date || Date.now());
    const data = await cached(`af:results:${day}`, Math.max(config.apiFootball.cacheTtl, 600), () => request('/fixtures', { date: day, status: 'FT' }));
    return data.map(mapFixture);
  },
  async getStandings(leagueId, season) {
    if (!leagueId) return [];
    const data = await cached(`af:standings:${leagueId}:${season}`, 3600, () => request('/standings', { league: leagueId, season }));
    return data[0]?.standings?.[0] || [];
  },
  async getMatchDetails(fixtureId) {
    const [data] = await cached(`af:fixture:${fixtureId}`, 120, () => request('/fixtures', { id: fixtureId }));
    if (!data) return null;
    const base = mapFixture(data);
    return {
      ...base,
      referee: data.fixture?.referee || '',
      odds: {},
      statistics: data.statistics?.[0]?.statistics?.reduce((acc, s) => ({ ...acc, [s.type]: { home: s.home, away: s.away } }), {}) || {},
      events: (data.events || []).map((e) => ({
        minute: e.time?.elapsed, team: e.team?.name, type: e.type,
        player: e.player?.name, detail: e.detail,
      })),
      lineups: data.lineups || {},
    };
  },
  status() {
    if (counters.date !== new Date().toDateString()) {
      counters.date = new Date().toDateString();
      counters.requestsToday = 0;
    }
    return {
      provider: 'api-football',
      configured: Boolean(config.apiFootball.key),
      requestsToday: counters.requestsToday,
      dailyQuota: config.apiFootball.dailyQuota,
      errors: counters.errors,
      lastError: counters.lastError,
    };
  },
};
