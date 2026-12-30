// Construit les données de l'application web à partir des sources du carnet.
// Usage : node tools/build-app.js
// Sources : gas/Data*.html (paroles reconstruites d'après le PDF), public/audio-map.js (pistes),
//           data/structure.json (parties, pages à plusieurs chants, pages sans chant),
//           data/{audio-a-confirmer,audio-secours,audio-mp3,histoires,partitions,annexes,corrections}.json
// Sorties : data/carnet-data.js, sw.js (version du cache)
const fs = require('fs');
const { stack, blocksOf } = require('./couplets');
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

const scoreLinks = new Map(json('data/partitions-liens.json').liens.map((s) => [key(s.page, s.titre), s]));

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
// Histoire, partition ou lien vers une partition, rangés par page et titre (« 143 bis » pour un chant ajouté).
function extras(song) {
  const k = key(song.page, song.title);
  const h = histories.get(k);
  if (h) song.history = { text: h.histoire, sources: h.sources || [] };
  const s = scores.get(k);
  // Une partition est soit une mélodie dessinée par l'application (file), soit une image d'une partition libre (images).
  if (s) song.score = { ...(s.images ? { images: s.images.map((f) => { if (!fs.existsSync(path.join(root, 'data/partitions', f))) problems.push(`image absente : ${f}`); return `data/partitions/${f}`; }) } : { abc: read(`data/partitions/${s.file}`) }), source: s.source_url, licence: s.licence, note: s.note || '' };
  if (song.score && song.score.abc) {
    // « cover » : ce qui est déjà sous les notes et qu'on n'écrit pas une seconde fois ; « verse » : le couplet noté.
    const c = stack(song.score.abc, song.html);
    (s.couvre || []).forEach((i) => { if (!c.inScore.includes(i)) c.inScore.push(i); });   // blocs signalés à la main
    Object.assign(song.score, { cover: c.inScore, verse: c.verse, verses: blocksOf(song.html).filter((b) => b.kind === 'verse').length });
  }
  const l = scoreLinks.get(k);
  if (l && !s) song.scoreLink = { url: l.url, nom: l.nom };
}

const structure = json('data/structure.json');
const partOf = (page) => structure.parties.filter(([p]) => p <= page).map(([, name]) => name).pop() || 'Textes';
// Une page qui réunit plusieurs chants sous un titre commun devient plusieurs chants.
const index = win.songs_index_data.flatMap((e) => {
  const cut = structure.decoupages.find((d) => d.page === e.page && d.ensemble === e.title);
  if (!cut) return [e];
  const blocks = win.page_content_data[e.page].match(/<div class="verse nonum">[\s\S]*?<\/div>/g) || [];
  const used = cut.chants.flatMap((c) => c.blocs);
  if (used.length !== blocks.length || new Set(used).size !== blocks.length) problems.push(`page ${e.page} : ${blocks.length} couplets, ${used.length} répartis`);
  return cut.chants.map((c) => ({ page: e.page, title: c.titre, group: cut.ensemble, html: `<div class="cols c2">${c.blocs.map((b) => blocks[b]).join('')}</div>` }));
});
const mp3s = new Map(json('data/audio-mp3.json').pistes.map((t) => [key(t.page, t.titre), t.fichier]));
const excerpts = new Map(json('data/audio-mp3.json').pistes.filter((t) => t.extrait).map((t) => [key(t.page, t.titre), t.extrait]));
const mp3Path = (file) => {
  const f = `data/audio/${file}`;
  if (!fs.existsSync(path.join(root, f))) problems.push(`fichier audio absent : ${f}`);
  return f.split('/').map(encodeURIComponent).join('/');
};
const songs = index.map((e) => {
  const page = e.page;
  const sections = e.html ? [{ title: e.title, body: e.html }] : sectionsOf(win.page_content_data[page] || '');
  const sec = sections.find((s) => s.title === e.title) || (sections.length === 1 ? sections[0] : null);
  const html = sec ? sec.body : win.page_content_data[page] || '';
  if (!sec) problems.push(`page ${page} : section « ${e.title} » introuvable`);
  let id = `${page}-${slug(e.title)}`;
  if (ids.has(id)) problems.push(`identifiant en double : ${id}`);
  ids.add(id);
  const track = (audio[page] || []).find((a) => a.title === e.title);
  const yt = track && /^[\w-]{11}$/.test(track.youtubeId) ? track.youtubeId : '';
  const song = { id, page: String(page), base: page, title: e.title, section: partOf(page), html, text: toText(html) };
  if (e.group) song.group = e.group;
  if (mp3s.has(key(page, e.title))) {
    song.mp3 = mp3Path(mp3s.get(key(page, e.title)));
    if (excerpts.has(key(page, e.title))) song.excerpt = excerpts.get(key(page, e.title));
  }
  if (yt) song.yt = yt;
  if (yt && spare.has(key(page, e.title))) song.alt = spare.get(key(page, e.title));
  if (yt && toConfirm.has(key(page, e.title))) song.check = true;
  extras(song);
  if ([1, 2, 3, 4, 6].includes(page)) song.center = true; // centrés et en italique dans le PDF
  return song;
});

// Chants annexes : ajoutés hors PDF, rangés juste après une page du carnet (« 143 bis », « 143 ter »…), sans changer la pagination.
const SUFFIX = ['bis', 'ter', 'quater', 'quinquies', 'sexies', 'septies', 'octies', 'nonies', 'decies'];
const roman = (n) => [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce((out, [v, r]) => { while (n >= v) { out += r; n -= v; } return out; }, '');
const suffix = (rank) => SUFFIX[rank] || roman(rank + 2);   // après « decies » (10e) viennent XI, XII…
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
const added = {};
for (const a of json('data/annexes.json').chants) {
  if (!a.titre || !(a.paroles || a.lienParoles) || !Number.isInteger(a.apres) || a.apres < 1 || a.apres > 230) { console.error(`annexe « ${a.titre || '?'} » : titre, paroles (ou lienParoles) et apres (page 1 à 230) sont obligatoires`); process.exit(1); }
  const rank = added[a.apres] = (added[a.apres] ?? -1) + 1;
  const page = `${a.apres} ${suffix(rank)}`;
  const link = a.lienParoles;
  const html = a.paroles ? `<div class="cols c2">${lyricsHtml(a.paroles)}</div>`
    : `<div class="linked"><p>Ce chant de ${escHtml(a.auteur || 'son auteur')} est protégé : ses paroles ne peuvent pas être recopiées ici.</p><a class="btn" target="_blank" rel="noopener" href="${escHtml(link.url)}">${escHtml(link.nom)}</a></div>`;
  const song = { id: `${slug(page)}-${slug(a.titre)}`, page, base: a.apres, annexe: true, title: a.titre, section: partOf(a.apres), html, text: a.paroles ? toText(html) : '' };
  if (/^[\w-]{11}$/.test(a.youtubeId || '')) song.yt = a.youtubeId;
  if (a.secours) song.alt = a.secours;
  if (a.histoire) song.history = { text: a.histoire, sources: a.sources || [] };
  if (a.mp3) song.mp3 = mp3Path(a.mp3);
  if (a.confirmer) song.check = true;
  extras(song);
  songs.splice(songs.findLastIndex((s) => s.base <= a.apres) + 1, 0, song);
}
// Accolades « } bis » du carnet : les vers qu'elles entourent sont réunis, et le « (bis) » recopié à la fin du vers disparaît.
const rx = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const a of json('data/accolades.json').accolades) {
  const line = (t) => `${rx(t)}(?:\\s*\\((?:bis|BIS|Bis)\\))?`;
  const re = new RegExp(`(${a.vers.map(line).join('\\s*<br\\s*/?>\\s*')})(?:\\s*<br\\s*/?>)?`);
  const song = songs.find((s) => key(s.page, s.title) === key(a.page, a.titre) && re.test(s.html));
  if (!song) { problems.push(`accolade sans vers : page ${a.page} « ${a.vers[0]} »`); continue; }
  song.html = song.html.replace(re, (m, lines) => `<span class="brace"><span>${lines.replace(/\s*\(bis\)/gi, '')}</span><b>bis</b></span>`);
}
// Fiche « veillée » : intensité de 1 à 10 et moment sur la courbe.
const veillee = json('data/veillee.json').chants;
for (const k of Object.keys(veillee)) if (!songs.some((s) => `${s.page}|${s.title}` === k)) problems.push(`veillée sans chant : ${k}`);
for (const s of songs) if (veillee[`${s.page}|${s.title}`]) s.veillee = veillee[`${s.page}|${s.title}`];
require('./avis').appliquer(songs, fs.readFileSync(path.join(root, 'data/avis.txt'), 'utf8'));
for (const [name, map] of [['mp3', mp3s], ['histoire', histories], ['piste de secours', spare], ['partition', scores], ['lien de partition', scoreLinks]]) {
  for (const k of map.keys()) if (!songs.some((s) => key(s.page, s.title) === k)) problems.push(`${name} sans chant : ${k}`);
}
// Une piste dont le titre ne correspond à aucun chant de sa page serait perdue sans bruit.
for (const [page, tracks] of Object.entries(audio)) {
  for (const t of tracks) {
    if (/^[\w-]{11}$/.test(t.youtubeId) && !songs.some((s) => key(s.page, s.title) === key(page, t.title))) problems.push(`piste sans chant : page ${page} « ${t.title} »`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

// Pages du PDF sans chant (couverture, titres de partie, tables) : elles n'existent que dans le carnet papier.
const pages = structure.sansChant.map(([base, title]) => ({ id: `page-${base}`, page: base > 0 ? String(base) : '', base, title, plain: true, section: base < 1 ? 'Ouverture' : base > 230 ? 'Tables' : partOf(title === 'Illustration' ? base : base + 1), html: '', text: '' }));

const safe = (s) => s.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const out = `// Généré par tools/build-app.js — ne pas modifier à la main.\nwindow.CARNET=${safe(JSON.stringify({ songs, pages }))};\n`;
fs.writeFileSync(path.join(root, 'data/carnet-data.js'), out);

// La version du cache hors connexion change dès qu'un fichier de l'application change.
const files = ['index.html', 'assets/style.css', 'assets/app.js', 'data/carnet-data.js', 'assets/vendor/abcjs-basic-min.js', 'manifest.webmanifest'];
const version = crypto.createHash('sha1').update(files.map(read).join('\0')).digest('hex').slice(0, 10);
fs.writeFileSync(path.join(root, 'sw.js'), read('tools/src/sw.js').replace('__VERSION__', version));

const n = (f) => songs.filter(f).length;
console.log(`${songs.length} chants · ${n((s) => s.yt || s.mp3)} avec audio · ${n((s) => s.score)} partitions · ${n((s) => s.history)} historiques`);
