import bcrypt from 'bcryptjs';
import { connectDatabase, dbState } from '../src/db.js';
import { model } from '../src/store.js';

const args = process.argv.slice(2);
const getValue = (flag, env) => {
  const index = args.indexOf(flag);
  return (index >= 0 ? args[index + 1] : null) || process.env[env] || '';
};

const email = getValue('--email', 'ADMIN_EMAIL').trim().toLowerCase();
const password = getValue('--password', 'ADMIN_PASSWORD');
const name = getValue('--name', 'ADMIN_NAME') || 'Administrateur';
const force = args.includes('--force');

if (!email || !password) {
  console.error('Usage : npm run create-admin -- --email admin@exemple.com --password "MotDePasseLong" [--name "Nom"] [--force]');
  console.error('Les variables ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME sont aussi acceptées.');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Le mot de passe doit contenir au moins 8 caractères.');
  process.exit(1);
}

await connectDatabase();
const Store = model('Admin');
const existing = await Store.countDocuments({});
if (existing > 0 && !force) {
  console.error('Un administrateur existe déjà. Utilisez --force pour en créer un second.');
  process.exit(1);
}
if (await Store.findOne({ email })) {
  console.error('Cet email existe déjà.');
  process.exit(1);
}

await Store.create({
  name, email,
  passwordHash: await bcrypt.hash(password, 12),
  role: 'admin', active: true,
});
console.log(`[OK] Administrateur ${email} créé.`);
if (!dbState.connected) console.warn('[ATTENTION] Stockage en mémoire : ce compte disparaîtra au redémarrage. Configurez MongoDB pour la production.');
process.exit(0);
