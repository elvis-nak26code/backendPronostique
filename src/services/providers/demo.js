import { model } from '../../store.js';

const dayKey = (date) => new Date(date).toISOString().slice(0, 10);

/**
 * Fournisseur de démonstration : il ne génère AUCUN score.
 * Il renvoie uniquement les rencontres fictives expressément insérées
 * par le script de seed, signalées par `source: 'demo'`.
 */
export const demoProvider = {
  name: 'demo',
  async getLive() {
    const all = await model('Match').find({ source: 'demo' });
    return all.filter((m) => ['1H', 'HT', '2H', 'ET', 'PEN', 'LIVE'].includes(m.status));
  },
  async getFixtures(date) {
    const all = await model('Match').find({ source: 'demo' });
    return all.filter((m) => dayKey(m.kickoff) === dayKey(date || new Date()));
  },
  async getResults(date) {
    const all = await model('Match').find({ source: 'demo' });
    return all.filter((m) => ['FT', 'ET', 'PEN'].includes(m.status) && (!date || dayKey(m.kickoff) === dayKey(date)));
  },
  async getStandings(competitionId) {
    const matches = await model('Match').find({ competitionId: String(competitionId || ''), source: 'demo' });
    if (!matches.length) return [];
    const table = new Map();
    for (const match of matches) {
      for (const [side, opp] of [['homeTeam', 'awayTeam'], ['awayTeam', 'homeTeam']]) {
        const team = match[side]?.name;
        if (!team) continue;
        const row = table.get(team) || { team: { name: team, logo: match[side]?.logo }, played: 0, win: 0, draw: 0, lose: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
        const gf = side === 'homeTeam' ? (match.score?.home ?? 0) : (match.score?.away ?? 0);
        const ga = side === 'homeTeam' ? (match.score?.away ?? 0) : (match.score?.home ?? 0);
        if (match.status === 'FT') {
          row.played += 1; row.goalsFor += gf; row.goalsAgainst += ga;
          if (gf > ga) { row.win += 1; row.points += 3; }
          else if (gf === ga) { row.draw += 1; row.points += 1; }
          else row.lose += 1;
        }
        table.set(team, row);
      }
    }
    return [...table.values()].sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst));
  },
  async getMatchDetails(id) {
    return model('Match').findOne({ apiId: String(id), source: 'demo' });
  },
  status() {
    return { provider: 'demo', configured: true, liveData: false, note: 'Données fictives de démonstration — aucune donnée réelle.' };
  },
};
