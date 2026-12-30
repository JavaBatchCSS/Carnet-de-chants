// Le script Google, avec de faux services.
const assert = require('assert'), crypto = require('crypto'), fs = require('fs'), vm = require('vm');
const lignes = [['date']];
const g = {
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'x' }) },
  SpreadsheetApp: { openById: () => ({ getSheetByName: () => ({ appendRow: (l) => lignes.push(l) }) }) },
  ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => JSON.parse(t) }) },
  Utilities: { computeHmacSha256Signature: (t, k) => [...crypto.createHmac('sha256', k).update(t).digest()].map((o) => (o << 24) >> 24) },
};
vm.createContext(g); vm.runInContext(fs.readFileSync('gas/Avis.gs', 'utf8'), g);
const post = (o) => g.doPost({ postData: { contents: JSON.stringify(o) } });
const moi = { nom: 'Le Goff', prenom: 'Éloïse', appareil: 'a'.repeat(32), a: { '82-santiano': [9, 6], 'x y': [1, 1] }, c: { '82-santiano': 3 } };
assert.equal(post(moi).ok, true);
assert.equal(post({ ...moi, prenom: '  ELOISE ', c: { '82-santiano': 2 } }).ok, true);
assert.equal(post({ ...moi, nom: '' }).ok, false);
assert.equal(lignes.length, 3, 'tout est gardé');
assert.equal(lignes[2][1], 'le-goff.eloise');
const txt = g.contenu(lignes.slice(1), 'sel');
const { lire } = require('../avis');
assert.deepEqual(lire(txt), [{ a: { '82-santiano': [9, 6] }, c: { '82-santiano': 2 } }], 'une personne = une réponse');
assert(!/goff|eloise/i.test(txt), 'aucun nom publié');
console.log('script avis OK');
