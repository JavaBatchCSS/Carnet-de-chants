// Avis de la troupe (data/avis.txt) : une ligne « CARNET1 appareil {json} » par envoi.
// La note affichée est celle « du milieu » : le classement de départ compte pour 15 voix (un quart d'une troupe d'environ 60),
// chaque appareil pour 1. Il faut donc plus de 15 personnes d'accord pour faire basculer une note.
const DEPART = 15;

function lire(texte) {
  const appareils = new Map();   // le dernier envoi d'un appareil remplace les précédents
  for (const m of texte.matchAll(/^[ \t>]*CARNET1 ([a-f0-9]{32}) (\{.*\})[ \t\r]*$/gm)) {
    try { appareils.set(m[1], JSON.parse(m[2])); } catch { /* ligne abîmée : ignorée */ }
  }
  return [...appareils.values()];
}
function milieu(depart, avis, poids = DEPART) {
  const voix = [[depart, poids], ...avis.map((v) => [v, 1])].sort((a, b) => a[0] - b[0]);
  const moitie = voix.reduce((t, v) => t + v[1], 0) / 2;
  let cumul = 0, bas, haut;
  for (const [v, p] of voix) { cumul += p; if (bas === undefined && cumul >= moitie) bas = v; if (cumul > moitie) { haut = v; break; } }
  return Math.abs(bas - depart) <= Math.abs(haut - depart) ? bas : haut;   // à égalité, on reste près du départ
}
const entre = (v, max) => Number.isInteger(v) && v >= 1 && v <= max;

// Applique les avis aux chants : nouvelle fiche, nombre d'avis, et « Je connais » ([avec carnet, en groupe, par cœur]).
function appliquer(songs, texte) {
  const tous = lire(texte);
  for (const s of songs) {
    const connus = [0, 0, 0];
    for (const p of tous) { const n = p.c && p.c[s.id]; if (entre(n, 3)) connus[n - 1]++; }
    if (connus.some(Boolean)) s.connus = connus;
    if (!s.veillee) continue;
    const avis = tous.map((p) => p.a && p.a[s.id]).filter(Array.isArray);
    const note = (i, max) => milieu(s.veillee[i], avis.map((a) => a[i === 0 ? 0 : 1]).filter((v) => entre(v, max)));
    const nb = avis.filter((a) => entre(a[0], 10) || entre(a[1], 6)).length;
    if (nb) { s.veillee = [note(0, 10), s.veillee[1], note(2, 6)]; s.avis = nb; }
  }
}
// Contrôle du fichier reçu du site de la troupe : une ligne #, puis uniquement des lignes CARNET1 bien formées.
function valide(texte) {
  const [tete, ...lignes] = texte.replace(/\n$/, '').split('\n');
  const objet = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const cle = (k) => /^[0-9a-z-]{1,80}$/.test(k);
  const nombre = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  return texte.length < 5e6 && tete.startsWith('#') && lignes.every((l) => {
    const m = /^CARNET1 [a-f0-9]{32} (\{.*\})$/.exec(l);
    if (!m) return false;
    let o; try { o = JSON.parse(m[1]); } catch { return false; }
    return Object.keys(o).every((k) => (k === 'a' || k === 'c') && objet(o[k])) &&
      Object.entries(o.a || {}).every(([k, v]) => cle(k) && Array.isArray(v) && v.length === 2 && nombre(v[0], 0, 10) && nombre(v[1], 0, 6)) &&
      Object.entries(o.c || {}).every(([k, v]) => cle(k) && nombre(v, 1, 3));
  });
}
module.exports = { lire, milieu, appliquer, valide };

// node tools/avis.js fichier : remplace data/avis.txt par ce fichier s'il est correct, sinon garde l'ancien.
if (require.main === module) {
  const fs = require('fs'), path = require('path');
  const texte = fs.readFileSync(process.argv[2], 'utf8');
  if (!valide(texte)) { console.error('Avis reçus illisibles : ancien fichier gardé.'); process.exit(1); }
  fs.writeFileSync(path.join(__dirname, '../data/avis.txt'), texte);
}
