import { model } from '../store.js';

const settle = (status) => status === 'won' || status === 'lost';
const monthKey = (date) => new Date(date).toISOString().slice(0, 7);
const weekKey = (date) => {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

function summarize(items, oddsField) {
  const won = items.filter((i) => i.status === 'won');
  const lost = items.filter((i) => i.status === 'lost');
  const cancelled = items.filter((i) => ['cancelled', 'postponed'].includes(i.status));
  const pending = items.filter((i) => i.status === 'pending');
  const settled = [...won, ...lost];
  const profitUnits = won.reduce((sum, i) => sum + (Number(i[oddsField]) - 1), 0) - lost.length;
  return {
    total: items.length,
    won: won.length,
    lost: lost.length,
    cancelled: cancelled.length,
    pending: pending.length,
    settled: settled.length,
    winRate: settled.length ? Math.round((won.length / settled.length) * 1000) / 10 : 0,
    // Rentabilité en unités mise = 1 : (somme des gains nets - mises perdantes) / nombre de paris réglés.
    roi: settled.length ? Math.round((profitUnits / settled.length) * 1000) / 10 : 0,
    profitUnits: Math.round(profitUnits * 100) / 100,
  };
}

function grouped(items, keyFn, limit = 8) {
  const map = new Map();
  for (const item of items) {
    if (!settle(item.status)) continue;
    const key = keyFn(item);
    const row = map.get(key) || { key, total: 0, won: 0, lost: 0 };
    row.total += 1;
    if (item.status === 'won') row.won += 1;
    else row.lost += 1;
    map.set(key, row);
  }
  return [...map.values()]
    .sort((a, b) => String(a.key).localeCompare(String(b.key)))
    .slice(-limit)
    .map((row) => ({ ...row, winRate: row.total ? Math.round((row.won / row.total) * 1000) / 10 : 0 }));
}

export async function computeStats() {
  const [predictions, coupons] = await Promise.all([
    model('Prediction').find({}),
    model('Coupon').find({}),
  ]);

  const p = predictions.map((x) => (typeof x.toObject === 'function' ? x.toObject() : x));
  const c = coupons.map((x) => (typeof x.toObject === 'function' ? x.toObject() : x));
  const dateOf = (item) => item.publishedAt || item.createdAt || item.matchDate || item.expiresAt;

  return {
    predictions: {
      ...summarize(p, 'odds'),
      byMonth: grouped(p, (i) => monthKey(dateOf(i)), 8),
      byWeek: grouped(p, (i) => weekKey(dateOf(i)), 8),
      byCompetition: grouped(p, (i) => i.competition || 'Autre', 8).sort((a, b) => b.total - a.total),
      byBetType: grouped(p, (i) => i.betType || 'Autre', 8).sort((a, b) => b.total - a.total),
    },
    coupons: {
      ...summarize(c, 'totalOdds'),
      byMonth: grouped(c, (i) => monthKey(dateOf(i)), 8),
      byWeek: grouped(c, (i) => weekKey(dateOf(i)), 8),
      byCompetition: grouped(c, (i) => i.selections?.[0]?.competition || 'Multiple', 8),
      byBetType: grouped(c, (i) => i.category || 'Autre', 8),
    },
    generatedAt: new Date().toISOString(),
  };
}
