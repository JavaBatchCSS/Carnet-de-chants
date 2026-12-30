// Serveur des statistiques, avec une base en mémoire. node --experimental-sqlite tools/tests/stats.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import w from '../../stats/worker.js';

const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync('stats/schema.sql', 'utf8'));
const DB = { prepare: sql => { let a = []; const q = { bind: (...x) => (a = x, q), all: async () => ({ results: db.prepare(sql).all(named(a)) }), first: async () => db.prepare(sql).get(named(a)), run: async () => db.prepare(sql).run(named(a)) }; return q; } };
const named = a => Object.fromEntries(a.map((v, i) => ['?' + (i + 1), v]));
const env = { DB, SECRET: 'essai', ORIGINE: 'https://ex.test' };
const id = n => n.toString(16).padStart(32, '0');
const vote = (appareil, niveau, chant = '82-santiano', ip = '1.1.1.1', origine = env.ORIGINE) =>
  w.fetch(new Request('https://s.test/connu', { method: 'POST', headers: { Origin: origine, 'CF-Connecting-IP': ip }, body: JSON.stringify({ appareil, chant, niveau }) }), env);
const stats = async () => (await (await w.fetch(new Request('https://s.test/stats'), env)).json()).chants;

await vote(id(1), 3); await vote(id(1), 3); await vote(id(1), 2);
assert.deepEqual(await stats(), { '82-santiano': [0, 1, 0] }, 'un appareil = une réponse');
await vote(id(1), 0); assert.deepEqual(await stats(), {}, 'réponse retirée');
assert.equal((await vote(id(2), 3, '82-santiano', '1.1.1.1', 'https://autre.test')).status, 403);
assert.equal((await vote('abc', 3)).status, 400);
assert.equal((await vote(id(2), 9)).status, 400);
let refus = 0; for (let i = 10; i < 70; i++) if ((await vote(id(i), 3, '31-youkaidi', '2.2.2.2')).status === 429) refus++;
assert.equal((await stats())['31-youkaidi'][2], 40, 'un réseau est limité'); assert(refus > 0);
await vote(id(99), 3, '31-youkaidi', '3.3.3.3'); assert.equal((await stats())['31-youkaidi'][2], 41, 'un autre réseau compte');
console.log('statistiques OK');
