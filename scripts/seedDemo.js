import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { connectDatabase } from '../src/db.js';
import { model } from '../src/store.js';
import { config } from '../src/config.js';
import { logActivity } from '../src/middleware.js';

const dayStart = (offset = 0) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
};
const at = (offset, hour, minute = 0) => {
  const d = dayStart(offset);
  d.setHours(hour, minute, 0, 0);
  return d;
};
const daysAgo = (n, hour = 18) => {
  const d = dayStart(-n);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const logo = (label, color = '#16a34a') => {
  const initials = label.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${color}"/><text x="32" y="41" font-family="Arial,sans-serif" font-size="24" font-weight="bold" fill="#fff" text-anchor="middle">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const sports = [
  { name: 'Football', slug: 'football', icon: 'Trophy', color: '#22c55e', order: 1, active: true },
  { name: 'Basketball', slug: 'basketball', icon: 'CircleDot', color: '#f59e0b', order: 2, active: true },
  { name: 'Tennis', slug: 'tennis', icon: 'Activity', color: '#38bdf8', order: 3, active: true },
];

const competitions = [
  { name: 'Ligue Élite', slug: 'ligue-elite', sport: 'football', country: 'France', logo: logo('LE', '#22c55e'), popular: true, active: true, order: 1, season: '2025-2026' },
  { name: 'Coupe Continentale', slug: 'coupe-continentale', sport: 'football', country: 'Europe', logo: logo('CC', '#6366f1'), popular: true, active: true, order: 2, season: '2025-2026' },
  { name: 'Premier Demo League', slug: 'premier-demo-league', sport: 'football', country: 'Angleterre', logo: logo('PD', '#ef4444'), popular: true, active: true, order: 3, season: '2025-2026' },
  { name: 'Ligue Basketball Pro', slug: 'ligue-basketball-pro', sport: 'basketball', country: 'France', logo: logo('BP', '#f59e0b'), popular: false, active: true, order: 4, season: '2025-2026' },
  { name: 'Open de Démonstration', slug: 'open-demo', sport: 'tennis', country: 'International', logo: logo('OD', '#38bdf8'), popular: false, active: true, order: 5, season: '2026' },
];

const teams = [
  ['Rangers d’Aurore', 'football', '#22c55e'], ['FC Nordique', 'football', '#0ea5e9'],
  ['Atlética Vertige', 'football', '#a855f7'], ['Olympique Solaire', 'football', '#f59e0b'],
  ['Union des Ports', 'football', '#ef4444'], ['AS Montagne', 'football', '#14b8a6'],
  ['Étoile d’Or', 'football', '#eab308'], ['Brigade Céleste', 'football', '#3b82f6'],
  ['Titans Cosmiques', 'basketball', '#f97316'], ['Lynx Urbains', 'basketball', '#8b5cf6'],
  ['Ace Nova', 'tennis', '#06b6d4'], ['Blaze Royal', 'tennis', '#ec4899'],
].map(([name, sport, color]) => ({ name, slug: name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-'), sport, logo: logo(name, color), shortName: name.slice(0, 3).toUpperCase(), country: 'Démo' }));

const t = (name) => {
  const found = teams.find((x) => x.name === name);
  return { id: found.slug, name: found.name, logo: found.logo, shortName: found.shortName };
};

const fixtures = [
  // Live (scores fictifs, uniquement en mode démo)
  ['demo-live-1', 'Rangers d’Aurore', 'FC Nordique', 'Ligue Élite', 'ligue-elite', 0, 22, 0, '1H', 34, 1, 0],
  ['demo-live-2', 'Atlética Vertige', 'Olympique Solaire', 'Coupe Continentale', 'coupe-continentale', 0, 21, 30, '2H', 68, 2, 1],
  // Aujourd'hui
  ['demo-today-1', 'Union des Ports', 'AS Montagne', 'Ligue Élite', 'ligue-elite', 0, 17, 0, 'NS', null, null, null],
  ['demo-today-2', 'Étoile d’Or', 'Brigade Céleste', 'Premier Demo League', 'premier-demo-league', 0, 19, 45, 'NS', null, null, null],
  ['demo-today-3', 'Rangers d’Aurore', 'Atlética Vertige', 'Coupe Continentale', 'coupe-continentale', 0, 20, 0, 'NS', null, null, null],
  ['demo-today-4', 'Titans Cosmiques', 'Lynx Urbains', 'Ligue Basketball Pro', 'ligue-basketball-pro', 0, 20, 30, 'NS', null, null, null],
  // Demain
  ['demo-tomorrow-1', 'FC Nordique', 'Union des Ports', 'Ligue Élite', 'ligue-elite', 1, 15, 0, 'NS', null, null, null],
  ['demo-tomorrow-2', 'AS Montagne', 'Étoile d’Or', 'Premier Demo League', 'premier-demo-league', 1, 17, 0, 'NS', null, null, null],
  ['demo-tomorrow-3', 'Brigade Céleste', 'Rangers d’Aurore', 'Coupe Continentale', 'coupe-continentale', 1, 19, 0, 'NS', null, null, null],
  ['demo-tomorrow-4', 'Ace Nova', 'Blaze Royal', 'Open de Démonstration', 'open-demo', 1, 14, 0, 'NS', null, null, null],
  // Résultats
  ['demo-result-1', 'Olympique Solaire', 'AS Montagne', 'Ligue Élite', 'ligue-elite', -1, 20, 0, 'FT', 90, 2, 1],
  ['demo-result-2', 'Brigade Céleste', 'Union des Ports', 'Premier Demo League', 'premier-demo-league', -1, 18, 0, 'FT', 90, 0, 0],
  ['demo-result-3', 'Étoile d’Or', 'FC Nordique', 'Coupe Continentale', 'coupe-continentale', -1, 21, 0, 'FT', 90, 3, 2],
  ['demo-result-4', 'Atlética Vertige', 'Rangers d’Aurore', 'Ligue Élite', 'ligue-elite', -2, 19, 30, 'FT', 90, 1, 1],
  ['demo-result-5', 'Lynx Urbains', 'Titans Cosmiques', 'Ligue Basketball Pro', 'ligue-basketball-pro', -2, 20, 0, 'FT', 90, 88, 92],
];

function demoStandings(slug) {
  const table = new Map();
  for (const [, home, away, , matchSlug, , , , status, , hs, as] of fixtures) {
    if (matchSlug !== slug || status !== 'FT') continue;
    for (const [side, other] of [['home', away], ['away', home]]) {
      const team = side === 'home' ? home : away;
      const gf = side === 'home' ? hs : as;
      const ga = side === 'home' ? as : hs;
      const row = table.get(team) || { team: { name: team, logo: t(team)?.logo }, played: 0, win: 0, draw: 0, lose: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
      row.played += 1; row.goalsFor += gf; row.goalsAgainst += ga;
      if (gf > ga) { row.win += 1; row.points += 3; }
      else if (gf === ga) { row.draw += 1; row.points += 1; }
      else row.lose += 1;
      table.set(team, row);
    }
  }
  return [...table.values()].sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst));
}

const matches = fixtures.map(([apiId, home, away, competition, slug, dayOffset, hour, min, status, minute, hs, as]) => {
  const comp = competitions.find((c) => c.slug === slug);
  return {
    apiId, source: 'demo', sport: comp.sport, competition, competitionId: slug, competitionLogo: comp.logo,
    homeTeam: t(home), awayTeam: t(away),
    kickoff: status === 'FT' ? daysAgo(-dayOffset, hour) : at(dayOffset, hour, min),
    status, statusLong: status === 'FT' ? 'Terminé' : status === 'NS' ? 'À venir' : 'En direct',
    minute, score: { home: hs, away: as }, venue: 'Stade Démo', round: 'Journée 1',
    events: status === 'FT' ? [{ minute: 23, team: home, type: 'Goal', player: 'Joueur Démo' }] : [],
    statistics: status === 'FT' ? { 'Possession %': { home: 54, away: 46 }, 'Tirs cadrés': { home: 6, away: 4 } } : {},
    standings: demoStandings(slug),
    lastUpdated: new Date(),
  };
});

const predictionSeeds = [
  ['Rangers d’Aurore', 'FC Nordique', 'Ligue Élite', 0, 'Victoire domicile', '1', 1.85, 82, 'pending', 'free', true, 'Les locaux restent sur trois succès de suite à domicile.', 'Une cote encore intéressante compte tenu de la dynamique des deux équipes.', 21],
  ['Étoile d’Or', 'Brigade Céleste', 'Premier Demo League', 0, 'Plus de 2,5 buts', 'Over 2.5', 1.95, 74, 'pending', 'daily', true, 'Les deux équipes marquent régulièrement cette saison.', 'Le rythme de jeu laisse entrevoir un match ouvert.', 19],
  ['Atlética Vertige', 'Olympique Solaire', 'Coupe Continentale', 0, 'Les deux équipes marquent', 'BTTS Oui', 1.75, 68, 'pending', 'vip', false, 'Défenses perméables en déplacement.', 'Sélection robuste pour une combinaison.', 18],
  ['Union des Ports', 'AS Montagne', 'Ligue Élite', 0, 'Double chance', '1X', 1.55, 78, 'pending', 'premium', false, 'L’US est invaincue sur ses cinq derniers matches.', 'Sélection prudente pour équilibrer un coupon.', 17],
  ['Olympique Solaire', 'AS Montagne', 'Ligue Élite', -1, 'Victoire domicile', '1', 2.10, 80, 'won', 'free', false, 'Dominance nette au milieu de terrain.', 'Victoire 2-1, pronostic validé.', 18],
  ['Brigade Céleste', 'Union des Ports', 'Premier Demo League', -1, 'Moins de 2,5 buts', 'Under 2.5', 1.65, 72, 'won', 'daily', false, 'Deux équipes prudentes dans les grands matches.', 'Match nul 0-0, pronostic gagnant.', 18],
  ['Étoile d’Or', 'FC Nordique', 'Coupe Continentale', -1, 'Victoire extérieure', '2', 2.35, 61, 'lost', 'vip', false, 'Les visiteurs avaient de belles opportunités.', 'Défaite 3-2 malgré une domination stérile.', 18],
  ['Atlética Vertige', 'Rangers d’Aurore', 'Ligue Élite', -2, 'Double chance', '1X', 1.58, 76, 'won', 'free', false, 'Série positive de l’Atlética à réception.', 'Match nul 1-1 validé.', 18],
  ['Titans Cosmiques', 'Lynx Urbains', 'Ligue Basketball Pro', -2, 'Handicap', '-4.5', 1.90, 65, 'won', 'premium', false, 'Écart de niveau net dans les cinq derniers matches.', 'Victoire 92-88 avec handicap couvert.', 18],
  ['FC Nordique', 'Union des Ports', 'Ligue Élite', -3, 'Victoire domicile', '1', 1.72, 70, 'lost', 'free', false, 'Avantages statistiques pour les locaux.', 'Surprise 1-2 en fin de match.', 18],
  ['AS Montagne', 'Étoile d’Or', 'Premier Demo League', -4, 'Plus de 2,5 buts', 'Over 2.5', 1.83, 71, 'won', 'daily', false, 'Défenses très exposées sur les coups de pied arrêtés.', 'Quatre buts, pronostic validé.', 18],
  ['Brigade Céleste', 'Rangers d’Aurore', 'Coupe Continentale', -5, 'Victoire domicile', '1', 1.98, 64, 'cancelled', 'vip', false, 'Pronostic publié avant un report de rencontre.', 'Rencontre reportée, mise à zéro du pronostic.', 18],
  ['Lynx Urbains', 'Titans Cosmiques', 'Ligue Basketball Pro', -6, 'Moins de 170 points', 'Under 170.5', 1.88, 67, 'lost', 'free', false, 'Rythme défensif attendu dans cette affiche.', 'Score final 178-172, pronostic perdu.', 18],
  ['Union des Ports', 'Brigade Céleste', 'Ligue Élite', -7, 'Double chance', 'X2', 1.62, 73, 'postponed', 'free', false, 'Équipe visiteuse en forme.', 'Match reporté pour raison calendaire.', 18],
];

const predictions = predictionSeeds.map(([home, away, comp, days, betType, selection, odds, confidence, status, category, featured, analysis, explanation, hour], index) => {
  const published = daysAgo(Math.max(-days, 0), Math.min(hour, 12));
  return {
    homeTeam: home, awayTeam: away, competition: comp,
    homeLogo: t(home)?.logo || '', awayLogo: t(away)?.logo || '',
    competitionLogo: competitions.find((c) => c.name === comp)?.logo || '',
    sport: competitions.find((c) => c.name === comp)?.sport || 'football',
    matchDate: days <= 0 ? at(days, hour) : daysAgo(days, hour),
    betType, selection, odds, confidence, status, category,
    analysis, explanation,
    published: true, publishedAt: published,
    featured: Boolean(featured),
    createdBy: 'admin-demo',
    createdAt: published,
  };
});

const couponSeeds = [
  ['ELITE-DEMO-A1', 'Coupon du jour — 3 sélections', 'Une combinaison équilibrée pour la journée.', 'daily', 'pending', 5.42, 0, [
    ['Rangers d’Aurore', 'FC Nordique', 'Ligue Élite', 'Victoire domicile', '1', 1.85, 0, 21],
    ['Étoile d’Or', 'Brigade Céleste', 'Premier Demo League', 'Plus de 2,5 buts', 'Over 2.5', 1.95, 0, 19],
    ['Union des Ports', 'AS Montagne', 'Ligue Élite', 'Double chance', '1X', 1.50, 0, 17],
  ]],
  ['VIP-DEMO-B2', 'Coupon VIP — grosse cote', 'Sélection réservée aux abonnés VIP.', 'vip', 'pending', 7.13, 0, [
    ['Atlética Vertige', 'Olympique Solaire', 'Coupe Continentale', 'BTTS', 'Oui', 1.75, 0, 18],
    ['Titans Cosmiques', 'Lynx Urbains', 'Ligue Basketball Pro', 'Handicap', '-4.5', 1.90, 0, 20],
    ['Brigade Céleste', 'Rangers d’Aurore', 'Coupe Continentale', 'Victoire domicile', '1', 2.15, 1, 19],
  ]],
  ['FREE-DEMO-C3', 'Coupon gratuit — 2 sélections', 'Deux matches, une cote raisonnable.', 'free', 'pending', 3.02, 0, [
    ['FC Nordique', 'Union des Ports', 'Ligue Élite', 'Double chance', '1X', 1.55, 1, 15],
    ['AS Montagne', 'Étoile d’Or', 'Premier Demo League', 'Moins de 3,5 buts', 'Under 3.5', 1.95, 1, 17],
  ]],
  ['WIN-DEMO-D4', 'Coupon gagnant — hier', 'Combinaison validée.', 'archive', 'won', 4.24, -1, [
    ['Olympique Solaire', 'AS Montagne', 'Ligue Élite', 'Victoire domicile', '1', 2.10, -1, 20],
    ['Brigade Céleste', 'Union des Ports', 'Premier Demo League', 'Under 2.5', 'Under 2.5', 1.65, -1, 18],
    ['Étoile d’Or', 'FC Nordique', 'Coupe Continentale', 'Over 2.5', 'Over 2.5', 1.22, -1, 21],
  ]],
  ['LOST-DEMO-E5', 'Coupon du week-end', 'Combinaison perdue, historisé.', 'archive', 'lost', 3.45, -3, [
    ['FC Nordique', 'Union des Ports', 'Ligue Élite', 'Victoire domicile', '1', 1.72, -3, 20],
    ['Lynx Urbains', 'Titans Cosmiques', 'Ligue Basketball Pro', 'Under 170.5', 'Under 170.5', 1.88, -2, 20],
    ['Atlética Vertige', 'Rangers d’Aurore', 'Ligue Élite', '1X', '1X', 1.07, -2, 19],
  ]],
  ['VIP-DEMO-F6', 'Coupon VIP premium', 'Sélection à forte valeur.', 'vip', 'won', 6.18, -4, [
    ['AS Montagne', 'Étoile d’Or', 'Premier Demo League', 'Over 2.5', 'Over 2.5', 1.83, -4, 18],
    ['Union des Ports', 'Brigade Céleste', 'Ligue Élite', 'X2', 'X2', 1.62, -4, 20],
    ['Titans Cosmiques', 'Lynx Urbains', 'Ligue Basketball Pro', 'Victoire domicile', '1', 2.09, -4, 20],
  ]],
];

const coupons = couponSeeds.map(([code, title, description, category, status, totalOdds, dayOffset, selections]) => {
  const created = dayOffset <= 0 ? at(dayOffset, 8) : daysAgo(-dayOffset, 8);
  return {
    code, title, description, category, status, totalOdds,
    selections: selections.map(([home, away, comp, betType, selectionName, odds, dateOffset, hour]) => ({
      matchId: '', homeTeam: home, awayTeam: away, competition: comp,
      matchDate: dateOffset <= 0 ? at(dateOffset, hour) : daysAgo(-dateOffset, hour),
      betType, selection: selectionName, odds,
      status: status === 'won' ? 'won' : status === 'lost' ? 'lost' : 'pending',
    })),
    expiresAt: at(dayOffset === 0 ? 1 : dayOffset + 1, 23, 59),
    published: true, publishedAt: created, createdAt: created,
    createdBy: 'admin-demo',
  };
});

const promotion = {
  label: 'Offre de bienvenue démo',
  code: 'ELITE10',
  bookmaker: 'Arena Bet (partenaire fictif)',
  link: 'https://example.com/elite-pronos',
  text: 'Utilisez le code ELITE10 lors de votre inscription pour découvrir l’offre de bienvenue du partenaire.',
  image: '', startDate: dayStart(-7), endDate: dayStart(60), active: true, createdBy: 'admin-demo',
};

const settings = [
  { key: 'siteName', value: 'ELITE PRONOS', description: 'Nom affiché dans l’interface', group: 'general' },
  { key: 'heroTitle', value: 'Le pronostic, élevé au rang de discipline.', description: 'Titre de la bannière d’accueil', group: 'home' },
  { key: 'heroSubtitle', value: 'Analyse, données et transparence. Retrouvez chaque jour les pronostics et coupons de la rédaction.', description: 'Sous-titre de la bannière', group: 'home' },
  { key: 'vipEnabled', value: true, description: 'Active la section VIP sur le site public', group: 'features' },
  { key: 'couponsEnabled', value: true, description: 'Active la rubrique coupons', group: 'features' },
  { key: 'refreshSeconds', value: 30, description: 'Fréquence d’actualisation des scores côté client', group: 'api' },
  { key: 'responsibleGaming', value: 'Jeu responsable : les pronostics sont des opinions, pas des garanties. Réservé aux personnes majeures. Ne misez jamais plus que ce que vous pouvez vous permettre de perdre.', description: 'Message de jeu responsable', group: 'legal' },
  { key: 'legalNotice', value: 'ELITE PRONOS est un service de publication et de consultation de pronostics sportifs. La plateforme n’accepte aucun dépôt, retrait ou mise d’argent et ne propose pas de paris.', description: 'Mentions légales', group: 'legal' },
  { key: 'contactEmail', value: config.contactEmail, description: 'Adresse de contact publique', group: 'general' },
];

export async function seedDemo({ force = false } = {}) {
  const Match = model('Match');
  const existing = await Match.countDocuments({});
  if (existing > 0 && !force) return { seeded: false, reason: 'Des matchs existent déjà.' };

  for (const item of sports) if (!(await model('Sport').findOne({ slug: item.slug }))) await model('Sport').create(item);
  for (const item of competitions) if (!(await model('Competition').findOne({ slug: item.slug }))) await model('Competition').create(item);
  for (const item of teams) if (!(await model('Team').findOne({ name: item.name }))) await model('Team').create(item);
  for (const item of matches) if (!(await Match.findOne({ apiId: item.apiId }))) await Match.create(item);
  for (const item of predictions) if (!(await model('Prediction').findOne({ homeTeam: item.homeTeam, awayTeam: item.awayTeam, matchDate: item.matchDate }))) await model('Prediction').create(item);
  for (const item of coupons) if (!(await model('Coupon').findOne({ code: item.code }))) await model('Coupon').create(item);
  if (!(await model('Promotion').findOne({ code: promotion.code }))) await model('Promotion').create(promotion);
  for (const item of settings) if (!(await model('Setting').findOne({ key: item.key }))) await model('Setting').create(item);

  const adminEmail = config.demoAdmin.email.toLowerCase();
  if (!(await model('Admin').findOne({ email: adminEmail }))) {
    await model('Admin').create({
      name: 'Administrateur Démo',
      email: adminEmail,
      passwordHash: await bcrypt.hash(config.demoAdmin.password, 10),
      role: 'admin', active: true,
    });
  }
  await logActivity(null, 'seed', 'Demo', '', { source: 'demo-fictif' });
  return { seeded: true, counts: { sports: sports.length, competitions: competitions.length, teams: teams.length, matches: matches.length, predictions: predictions.length, coupons: coupons.length } };
}

// Exécution directe : npm run seed-demo
if (process.argv[1] && process.argv[1].endsWith('seedDemo.js')) {
  const connected = await connectDatabase();
  const result = await seedDemo({ force: process.argv.includes('--force') });
  console.log('[SEED]', result, connected ? '(MongoDB)' : '(mémoire — non persistant)');
  process.exit(0);
}
