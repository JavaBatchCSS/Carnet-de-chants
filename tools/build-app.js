// Construit les données de l'application web à partir des sources du carnet.
// Usage : node tools/build-app.js
// Sources : gas/Data*.html (paroles reconstruites d'après le PDF), public/audio-map.js (pistes),
//           data/audio-a-confirmer.json, data/histoires.json, data/partitions.json
// Sorties : data/carnet-data.js, sw.js (version du cache)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/^\uFEFF/, '');
const json = (f) => JSON.parse(read(f));

const win = {};
for (const f of ['DataSongs', 'DataPages', 'DataContent']) {
  const js = read(`gas/${f}.html`).replace(/^\s*<script>/i, '').replace(/<\/script>\s*$/i, '');
  new Function('window', js)(win);
}
for (const c of json('data/corrections.json').corrections) {
  const h = win.page_content_data[c.page] || '';
  if (!h.includes(c.avant)) { console.error(`correction introuvable, page ${c.page} : ${c.avant}`); process.exit(1); }
  win.page_content_data[c.page] = h.replace(c.avant, c.apres);
}
const audioWin = {};
new Function('window', read('public/audio-map.js'))(audioWin);
const audio = audioWin.audio_map_data;

const key = (page, title) => `${page}|${title}`;
const toConfirm = new Set(json('data/audio-a-confirmer.json').pistes.map((p) => key(p.page, p.titre)));
const histories = new Map(json('data/histoires.json').map((h) => [key(h.page, h.title), h]));
const scores = new Map(json('data/partitions.json').map((s) => [key(s.page, s.title), s]));

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e) => ENT[e]);
const toText = (h) => decode(h.replace(/<br\s*\/?>|<\/div>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{2,}/g, '\n').trim();
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Découpe une page en sections « chant » (certaines pages en contiennent deux).
function sectionsOf(html) {
  return [...html.matchAll(/<section class="song[^"]*">([\s\S]*?)<\/section>/g)].map((m) => {
    const t = m[1].match(/<div class="song-title">([\s\S]*?)<\/div>/);
    const body = m[1].replace(/<div class="song-head">[\s\S]*?<div class="song-actions"><\/div><\/div>/, '');
    return { title: t ? decode(t[1].replace(/<[^>]+>/g, '')).trim() : '', body };
  });
}

const problems = [];
const spare = new Map(json('data/audio-secours.json').pistes.map((t) => [key(t.page, t.titre), t.youtubeId]));
const ids = new Set();
const songs = win.songs_index_data.map((e) => {
  const page = e.page;
  const sections = sectionsOf(win.page_content_data[page] || '');
  const sec = sections.find((s) => s.title === e.title) || (sections.length === 1 ? sections[0] : null);
  const html = sec ? sec.body : win.page_content_data[page] || '';
  if (!sec) problems.push(`page ${page} : section « ${e.title} » introuvable`);
  let id = `${page}-${slug(e.title)}`;
  if (ids.has(id)) problems.push(`identifiant en double : ${id}`);
  ids.add(id);
  const track = (audio[page] || []).find((a) => a.title === e.title);
  const yt = track && /^[\w-]{11}$/.test(track.youtubeId) ? track.youtubeId : '';
  const song = { id, page, title: e.title, section: e.sectionName || 'Textes', html, text: toText(html) };
  if (yt) song.yt = yt;
  if (yt && spare.has(key(page, e.title))) song.alt = spare.get(key(page, e.title));
  if (yt && toConfirm.has(key(page, e.title))) song.check = true;
  const h = histories.get(key(page, e.title));
  if (h) song.history = { text: h.histoire, sources: h.sources || [] };
  const s = scores.get(key(page, e.title));
  if (s) song.score = { abc: read(`data/partitions/${s.file}`), source: s.source_url, licence: s.licence, note: s.note || '' };
  if ([1, 2, 3, 4, 6].includes(page)) song.center = true; // centrés et en italique dans le PDF
  return song;
});

// Chants annexes : ajoutés hors PDF, numérotés A1, A2… et rangés à la fin de leur partie.
const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lyricsHtml = (text) => text.trim().split(/\n\s*\n/).map((block) => {
  const lines = block.split('\n').map((l) => l.trim());
  if (/^refrain\s*:?/i.test(lines[0])) {
    const rest = [lines[0].replace(/^refrain\s*:?\s*/i, ''), ...lines.slice(1)].filter(Boolean);
    return `<div class="refrain"><div class="refrain-label">Refrain :</div>${rest.map(escHtml).join('<br>')}</div>`;
  }
  const m = lines[0].match(/^(\d+)\s*[.\-–]\s*/);
  if (m) lines[0] = lines[0].slice(m[0].length);
  return `<div class="verse${m ? '' : ' nonum'}">${m ? `<span class="verse-number">${m[1]}.</span>` : ''}${lines.map(escHtml).join('<br>')}</div>`;
}).join('');
for (const [i, a] of json('data/annexes.json').chants.entries()) {
  const label = `A${i + 1}`;
  if (!a.titre || !a.partie || !a.paroles) { console.error(`annexe ${label} : titre, partie et paroles sont obligatoires`); process.exit(1); }
  const html = `<div class="cols c2">${lyricsHtml(a.paroles)}</div>`;
  const song = { id: `${label.toLowerCase()}-${slug(a.titre)}`, page: label, annexe: true, title: a.titre, section: a.partie, html, text: toText(html) };
  if (/^[\w-]{11}$/.test(a.youtubeId || '')) song.yt = a.youtubeId;
  const last = songs.map((s) => s.section).lastIndexOf(a.partie);
  if (last < 0) { console.error(`annexe ${label} : partie inconnue « ${a.partie} »`); process.exit(1); }
  songs.splice(last + 1, 0, song);
}
for (const [name, map] of [['histoire', histories], ['piste de secours', spare], ['partition', scores]]) {
  for (const k of map.keys()) if (!songs.some((s) => key(s.page, s.title) === k)) problems.push(`${name} sans chant : ${k}`);
}
// Une piste dont le titre ne correspond à aucun chant de sa page serait perdue sans bruit.
for (const [page, tracks] of Object.entries(audio)) {
  for (const t of tracks) {
    if (/^[\w-]{11}$/.test(t.youtubeId) && !songs.some((s) => key(s.page, s.title) === key(page, t.title))) problems.push(`piste sans chant : page ${page} « ${t.title} »`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

const safe = (s) => s.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const out = `// Généré par tools/build-app.js — ne pas modifier à la main.\nwindow.CARNET=${safe(JSON.stringify({ songs }))};\n`;
fs.writeFileSync(path.join(root, 'data/carnet-data.js'), out);

// La version du cache hors connexion change dès qu'un fichier de l'application change.
const files = ['index.html', 'assets/style.css', 'assets/app.js', 'data/carnet-data.js', 'assets/vendor/abcjs-basic-min.js', 'manifest.webmanifest'];
const version = crypto.createHash('sha1').update(files.map(read).join('\0')).digest('hex').slice(0, 10);
fs.writeFileSync(path.join(root, 'sw.js'), read('tools/src/sw.js').replace('__VERSION__', version));

const n = (f) => songs.filter(f).length;
console.log(`${songs.length} chants · ${n((s) => s.yt)} avec audio · ${n((s) => s.score)} partitions · ${n((s) => s.history)} historiques`);
