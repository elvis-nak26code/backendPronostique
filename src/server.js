import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { config } from './config.js';
import { connectDatabase, dbState } from './db.js';
import { model } from './store.js';
import { seedDemo } from '../scripts/seedDemo.js';
import { setSocket, syncMatches, startScheduler } from './services/sync.js';
import { liveData } from './services/providers/index.js';

await connectDatabase();

const matchCount = await model('Match').countDocuments({});
if (matchCount === 0 && (config.seedDemo || !dbState.connected)) {
  const result = await seedDemo();
  if (result.seeded) console.log(`[DEMO] Données fictives insérées : ${JSON.stringify(result.counts)}.`);
}

const app = createApp();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: config.clientUrl, methods: ['GET', 'POST'] },
});
setSocket(io);

io.on('connection', (socket) => {
  socket.emit('server:hello', { demo: !dbState.connected || !liveData, at: new Date().toISOString() });
});

server.listen(config.port, () => {
  console.log(`[API] ELITE PRONOS en écoute sur http://localhost:${config.port}`);
  if (!dbState.connected) console.warn('[DEMO] Stockage en mémoire : les données seront perdues au redémarrage.');
  if (!liveData) console.warn('[DEMO] Aucune clé API-Football : scores fictifs clairement signalés, aucune donnée réelle.');
  if (config.jwt.ephemeral) console.warn('[SÉCURITÉ] JWT_SECRET absent : clé éphémère (sessions invalidées au redémarrage).');
});

syncMatches().then((result) => {
  console.log(`[SYNC] ${JSON.stringify(result.lastCounts)}`);
  if (result.lastError) console.warn('[SYNC]', result.lastError);
}).catch((error) => console.warn('[SYNC] Échec :', error.message));
startScheduler();

const shutdown = async () => {
  console.log('[API] Arrêt en cours...');
  io.close();
  server.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
