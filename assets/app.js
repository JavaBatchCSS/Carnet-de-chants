(function () {
'use strict';

var SONGS = (window.CARNET && window.CARNET.songs) || [];
// PAPER : les mêmes chants, plus les pages sans chant (couverture, titres de partie, tables), pour le carnet papier.
var PAPER = SONGS.concat((window.CARNET && window.CARNET.pages) || []).sort(function (a, b) { return a.base - b.base; });
var byId = {};
PAPER.forEach(function (s, i) { s.i = i; byId[s.id] = s; });
// Retrouve un chant même si son adresse a changé : identifiant, sinon premier chant de la même page.
function resolve(id) {
  if (byId[id]) return byId[id];
  var page = parseInt(id, 10);
  return page ? SONGS.filter(function (s) { return s.base === page; })[0] || null : null;
}
var $ = function (id) { return document.getElementById(id); };
var view = $('view'), list = $('list'), chips = $('chips'), q = $('q');

var store = {
  get: function (k, d) { try { var v = localStorage.getItem('carnet.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem('carnet.' + k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } }
};
var favs = new Set(store.get('favoris', []).map(function (id) { return (resolve(id) || {}).id; }).filter(Boolean));
var KNOW = ['Je ne le connais pas', 'Avec le carnet', 'En groupe, sans carnet', 'Par cœur, tout seul'];
var known = store.get('connus', {});   // { id du chant : 1, 2 ou 3 }
var sort = store.get('tri', { by: '', tone: '', know: '' });
var checks = store.get('pistes', {});
// Adresse du site de la troupe qui reçoit les avis (vide : envoi désactivé).
var AVIS_URL = 'https://script.google.com/macros/s/AKfycbw2ZbmN4o1EO5kfj5MLHtzgPXwTEWYU1s3n37ew2WzuGEDtRcXn-jXjxEbi2U0cUI-z/exec';
var who = store.get('moi', { nom: '', prenom: '' });
var mine = store.get('avis', {});       // mon avis : { id du chant : [intensité, paroles] }, 0 = comme affiché   // { id: { ok: true|false, yt: 'nouvel identifiant' } }
var prefs = store.get('reglages', {});
var state = { nav: 'chants', section: '', song: null, transpose: 0, zoom: 1, paper: store.get('papier', false) };

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function icon(n) { return '<svg class="ic" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
function norm(s) { return s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\boh\b/g, 'o').trim(); }
PAPER.forEach(function (s) { s.nt = norm(s.title + (s.group ? ' ' + s.group : '')); s.nx = norm(s.text); s.wt = s.nt.split(' '); s.wx = s.nx.split(' '); });

var toastTimer;
function toast(msg) {
  var t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 4000);
}
// Pistes que YouTube refuse sur cet appareil (les droits varient selon le pays) : on passe alors à la piste de secours.
var refused = store.get('refus', {});
function ytOf(s) { var c = s && checks[s.id]; return (c && c.yt) || (s && s.alt && refused[s.yt] && s.alt) || (s && s.yt) || ''; }
// La piste d'un chant : un MP3 du carnet s'il existe (jamais de publicité), sinon YouTube.
function trackOf(s) { return (s && s.mp3) || ytOf(s); }
function isMp3(v) { return !!v && v.indexOf('/') > 0; }
function setRefused(v, yes) { if (yes) refused[v] = 1; else delete refused[v]; store.set('refus', refused); }
function phone() { return window.matchMedia('(max-width:719px),(max-height:500px) and (max-width:959px)').matches; }

/* ---------- Liste et recherche ---------- */

function pool() { return state.paper ? PAPER : SONGS; }
function home() { return state.nav === 'favoris' ? '#/favoris' : state.paper ? '#/carnet' : '#/chants'; }
function href(s) { return (state.paper ? '#/carnet/' : '#/chant/') + s.id; }

function renderChips() {
  var sections = [];
  pool().forEach(function (s) { if (sections.indexOf(s.section) < 0) sections.push(s.section); });
  if (sections.indexOf(state.section) < 0) state.section = '';
  chips.innerHTML = [''].concat(sections).map(function (n) {
    return '<button type="button" class="chip" data-section="' + esc(n) + '" aria-pressed="' + (state.section === n) + '">' + esc(n || 'Tous') + '</button>';
  }).join('');
}

// Nombre de fautes entre deux mots (lettre en trop, manquante, changée, ou deux lettres inversées), arrêté à max + 1.
function typos(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  var prev2, prev = [], cur, i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    cur = [i]; var best = i;
    for (j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}
// Le mot tapé w ressemble-t-il au mot t du carnet ? On compare aussi au début de t, car on cherche souvent avant d'avoir fini de taper.
function exact(w, t) { return t.indexOf(w) === 0 || (w.length > 3 && t.indexOf(w) > 0); }
// Même son, même forme : « lanskenets » et « lansquenets », « filippe » et « philippe ».
var sounds = {};
function sound(w) { return sounds[w] || (sounds[w] = w.replace(/ph/g, 'f').replace(/qu|ck|ch(?=r)|c(?![eiyh])/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/y/g, 'i').replace(/(.)\1/g, '$1')); }
function near(w, t) {
  if (w.length < 4) return false;
  w = sound(w); t = sound(t);
  var max = w.length > 7 ? 2 : 1;
  if (typos(w, t, max) <= max) return true;
  for (var n = w.length - 1; n <= w.length + 1; n++) if (n < t.length && n > 3 && typos(w, t.slice(0, n), 1) <= 1) return true;
  return false;
}

// Cherche d'abord à l'orthographe exacte ; les fautes ne sont tolérées que si cela ne donne pas de titre (ou rien du tout).
function search(query) {
  var nq = norm(query).replace(/^(?:p|page) (?=\d)/, '');
  if (!nq) return null;
  var all = nq.split(' '), long = all.filter(function (w) { return w.length > 2; }), words = long.length ? long : all;
  var tight = nq.replace(/ /g, ''), out = { titles: [], texts: [], near: false, hit: null };
  if (/^\d+( [a-z]+)?$/.test(nq)) {
    out.titles = pool().filter(function (s) { return norm(s.page).indexOf(nq) === 0 || norm(pageNo(s)).indexOf(nq) === 0; })
      .sort(function (a, b) { return (b.base === parseInt(nq, 10)) - (a.base === parseInt(nq, 10)) || a.i - b.i; });
    out.hit = function () { return false; };
    if (out.titles.length) return out;
  }
  var run = function (same) {
    var memo = {}, ok = function (w, t) { var k = w + ' ' + t; return k in memo ? memo[k] : (memo[k] = same(w, t)); };
    var every = function (tokens) { return words.every(function (w) { return tokens.some(function (t) { return ok(w, t); }); }); };
    var titles = [], texts = [];
    pool().forEach(function (s) {
      var score = 0;
      if (s.nt.indexOf(nq) === 0) score = 9;
      else if (s.nt.indexOf(nq) >= 0) score = 8;
      else if (every(s.wt)) score = 7;
      else if (tight.length > 3 && s.nt.replace(/ /g, '').indexOf(tight) >= 0) score = 6;
      if (score) { titles.push({ s: s, n: score }); return; }
      if (s.nx.indexOf(nq) >= 0) score = 4;
      else if (tight.length > 2 && every(s.wt.concat(s.wx))) score = 2;
      if (score) texts.push({ s: s, n: score });
    });
    var sort = function (l) { return l.sort(function (a, b) { return b.n - a.n || a.s.i - b.s.i; }).map(function (x) { return x.s; }); };
    return { titles: sort(titles), texts: sort(texts), hit: function (t) { return words.some(function (w) { return ok(w, t); }); } };
  };
  var strict = run(exact);
  if (strict.titles.length) return Object.assign(out, strict);
  var loose = run(function (w, t) { return exact(w, t) || near(w, t); });
  if (strict.texts.length) return Object.assign(out, { titles: loose.titles, texts: strict.texts.filter(function (s) { return loose.titles.indexOf(s) < 0; }), hit: loose.hit, near: !!loose.titles.length });
  return Object.assign(out, loose, { near: true });
}

function mark(text, hit) {
  return text.split(/([\p{L}\p{N}]+)/u).map(function (x, i) { return i % 2 && hit(norm(x)) ? '<mark>' + esc(x) + '</mark>' : esc(x); }).join('');
}
// La ligne des paroles qui contient le plus de mots cherchés.
function snippet(s, hit) {
  var best = '', top = 0;
  s.text.split('\n').forEach(function (line) {
    var n = norm(line).split(' ').filter(hit).length;
    if (n > top) { top = n; best = line; }
  });
  return best;
}

var ADDED = { bis: 1, ter: 2, quater: 3, quinquies: 4, sexies: 5, septies: 6, octies: 7, nonies: 8, decies: 9 };
function pageNo(s) { return String(s.page).replace(/\s*([a-z]+)$/i, function (m, w) { return ADDED[w] ? '.' + ADDED[w] : m; }); }
function row(s, hit, snip) {
  return '<a class="row" href="' + href(s) + '"' + (state.song === s ? ' aria-current="page"' : '') + '><span class="num">' + esc(pageNo(s)) + '</span><span class="t"><b>' + (hit ? mark(s.title, hit) : esc(s.title)) + '</b>' +
    (snip ? '<small>' + mark(snip, hit) + '</small>' : '') + '</span><span class="tags">' +
    (favs.has(s.id) ? '<span title="Favori">' + icon('star') + '</span>' : '') +
    (known[s.id] ? '<span class="k k' + known[s.id] + '" role="img" aria-label="' + KNOW[known[s.id]] + '" title="' + KNOW[known[s.id]] + '"></span>' : '') +
    (s.score ? '<span class="has" role="img" aria-label="Avec partition" title="Avec partition">' + icon('score') + '</span>' : '<span class="has"></span>') +
    (trackOf(s) ? '<span class="has" role="img" aria-label="Avec audio" title="Avec audio">' + icon('audio') + '</span>' : '<span class="has"></span>') + '</span></a>';
}

// Tri et filtres de la liste (ton, intensité, ce que je connais).
function toneOf(s) { return (s.veillee && s.veillee[2]) || 0; }
function levelOf(s) { return (s.veillee && s.veillee[0]) || 0; }
function keep(s) {
  var t = toneOf(s);
  if (sort.tone && !(t && (sort.tone === 'triste' ? t <= 2 : sort.tone === 'serieux' ? t === 3 : sort.tone === 'gai' ? t === 4 : t >= 5))) return false;
  if (sort.know !== '' && (s.section === 'Textes' || (known[s.id] || 0) !== +sort.know)) return false;
  return true;
}
var SORTS = { '': null, fort: function (a, b) { return levelOf(b) - levelOf(a); }, calme: function (a, b) { return (levelOf(a) || 99) - (levelOf(b) || 99); },
  triste: function (a, b) { return (toneOf(a) || 99) - (toneOf(b) || 99); }, drole: function (a, b) { return toneOf(b) - toneOf(a); }, titre: function (a, b) { return a.title.localeCompare(b.title, 'fr'); } };
function sortBar() {
  var sel = function (key, label, opts) {
    return '<select data-sort="' + key + '" aria-label="' + label + '"' + (sort[key] !== '' ? ' class="on"' : '') + '>' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (sort[key] === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
  };
  return '<div class="sorts">' + sel('by', 'Trier', [['', 'Ordre du carnet'], ['fort', 'Les plus forts'], ['calme', 'Les plus calmes'], ['triste', 'Triste → drôle'], ['drole', 'Drôle → triste'], ['titre', 'De A à Z']]) +
    sel('tone', 'Les paroles', [['', 'Toutes paroles'], ['triste', 'Tristes et graves'], ['serieux', 'Sérieux'], ['gai', 'Gais'], ['drole', 'Drôles']]) +
    sel('know', 'Ce que je connais', [['', 'Tous'], ['0', 'À apprendre'], ['1', 'Avec le carnet'], ['2', 'En groupe'], ['3', 'Par cœur']]) + '</div>';
}

function renderList() {
  var res = search(q.value), html = '';
  chips.hidden = !!res || state.nav === 'favoris';
  $('q-clear').hidden = !q.value;
  $('q-where').textContent = 'Rechercher dans les ' + SONGS.length + ' chants';
  if (res) {
    if (res.near && (res.titles.length || res.texts.length)) html += '<p class="hint">Orthographe approchée : voici ce qui ressemble le plus.</p>';
    if (res.titles.filter(keep).length) html += '<h2>Dans les titres (' + res.titles.filter(keep).length + ')</h2>' + res.titles.filter(keep).map(function (s) { return row(s, res.hit); }).join('');
    if (res.texts.filter(keep).length) html += '<h2>Dans les paroles (' + res.texts.filter(keep).length + ')</h2>' + res.texts.filter(keep).map(function (s) { return row(s, res.hit, snippet(s, res.hit)); }).join('');
    if (!html) html = '<p class="empty">Aucun chant trouvé. Essayez un seul mot du titre ou des paroles, ou le numéro de la page.</p>';
  } else {
    var items = state.nav === 'favoris' ? favItems() : pool().filter(function (s) { return !state.section || s.section === state.section; });
    var total = items.length, by = SORTS[sort.by], last = null;
    items = items.filter(keep);
    if (by) items = items.slice().sort(by);   // trié autrement que le carnet : plus de titres de partie
    items.forEach(function (s) {
      if (!by && s.section !== last) { last = s.section; html += '<h2>' + esc(last) + '</h2>'; }
      html += row(s);
    });
    if (!items.length) html = total ? '<p class="empty">Aucun chant avec ces réglages.</p>' : '<p class="empty">Aucun favori pour le moment. Touchez l’étoile en haut d’un chant pour le retrouver ici (par exemple pour préparer une veillée).</p>';
  }
  // Une légende dit ce que veulent dire les deux petits dessins.
  if (html.indexOf('class="row"') >= 0) html = '<p class="legend"><span>' + icon('score') + 'Partition</span><span>' + icon('audio') + 'Audio</span></p>' + html;
  html = sortBar() + html;
  list.innerHTML = html;
}

/* ---------- Chant ---------- */

function favItems() { return SONGS.filter(function (x) { return favs.has(x.id); }); }
// Les pages que l'on tourne : chant par chant, ou, dans le carnet papier, page par page (une page peut porter plusieurs chants).
function pages(s) {
  var l = state.nav === 'favoris' && favs.has(s.id) ? favItems() : pool();
  return state.paper ? l.filter(function (x, i) { return !i || x.page !== l[i - 1].page || x.base !== l[i - 1].base; }) : l;
}
function placeIn(l, s) {
  var i = l.indexOf(s);
  return i >= 0 ? i : l.findIndex(function (x) { return x.page === s.page; });
}
function neighbours(s) { var l = pages(s), i = placeIn(l, s); return [l[i - 1], l[i + 1]]; }

/* La fiche du chant : pour la veillée (intensité, moment) et son histoire. */
var TONS = ['', 'Triste', 'Grave', 'Sérieux', 'Gai', 'Drôle', 'Très drôle'];
// La courbe monte doucement et redescend plus vite. L'intensité est une hauteur : la ligne coupe la courbe à la montée et à la descente.
var CURVE = [[[30, 56], [94, 54], [124, 8], [179, 8]], [[179, 8], [204, 8], [220, 56], [258, 56]]];
function bar(value, n, first, last) {
  var cells = '';
  for (var t = 1; t <= n; t++) cells += '<i' + (t === value ? ' class="on"' : '') + '></i>';
  return '<div class="tone" style="grid-template-columns:repeat(' + n + ',1fr)" aria-hidden="true">' + cells + '</div><p class="ends"><span>' + first + '</span><span>' + last + '</span></p>';
}
function cross(seg, y) {
  var lo = 0, hi = 1, at = function (t, i) { var u = 1 - t; return u * u * u * seg[0][i] + 3 * u * u * t * seg[1][i] + 3 * u * t * t * seg[2][i] + t * t * t * seg[3][i]; };
  var up = seg[3][1] < seg[0][1];
  for (var i = 0; i < 30; i++) { var t = (lo + hi) / 2; if ((at(t, 1) > y) === up) lo = t; else hi = t; }
  return Math.round(at(lo, 0) * 10) / 10;
}
function veilleeHtml(v) {
  var y = 56 - 4.8 * v[0], ticks = '';
  for (var i = 1; i <= 10; i++) ticks += '<rect' + (i <= v[0] ? ' class="on"' : '') + ' x="4" y="' + (56 - 4.8 * i + .6) + '" width="10" height="3.8" rx="1"/>';
  return '<h3>Pour la veillée</h3><p class="lvl">Façon de le chanter : intensité <b>' + v[0] + '/10</b></p>' +
    '<svg class="curve" viewBox="0 0 262 68" role="img" aria-label="Intensité ' + v[0] + ' sur 10 : le chant se place à cette hauteur, à la montée ou à la descente de la veillée">' + ticks +
    '<path d="M30 56C94 54 124 8 179 8C204 8 220 56 258 56"/><line x1="17" x2="258" y1="' + y + '" y2="' + y + '"/>' +
    '<circle cx="' + cross(CURVE[0], y) + '" cy="' + y + '" r="4.5"/><circle cx="' + cross(CURVE[1], y) + '" cy="' + y + '" r="4.5"/>' +
    '<text x="30" y="66">ouverture</text><text x="258" y="66" text-anchor="end">clôture</text></svg>' +
    (v[2] ? '<p class="lvl">Ce que disent les paroles : <b>' + TONS[v[2]] + '</b></p>' + bar(v[2], 6, 'triste', 'très drôle') : '') +
    '';
}
// « Mon avis » : gardé sur l'appareil, puis envoyé à un responsable (aucun compte, aucun serveur).
function opinionHtml(s) {
  if (!s.veillee) return '';
  var m = mine[s.id] || [0, 0];
  var sel = function (i, label, names) {
    return '<div class="field"><span>' + label + '</span><select data-avis="' + i + '" aria-label="' + label + '"' + (m[i] ? ' class="on"' : '') + '><option value="0">Comme affiché</option>' +
      names.map(function (n, k) { return '<option value="' + (k + 1) + '"' + (m[i] === k + 1 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>';
  };
  var field = function (k, label) { return '<div class="field"><span>' + label + '</span><input data-who="' + k + '" value="' + esc(who[k]) + '" maxlength="40" autocomplete="' + (k === 'nom' ? 'family-name' : 'given-name') + '" aria-label="' + label + '"></div>'; };
  return '<p class="note">' + (s.avis ? s.avis + ' avis de la troupe pris en compte.' : 'Premier classement proposé.') + '</p><h3>Ton avis</h3>' +
    '<p class="warn">C’est sérieux : ton avis peut changer ce que toute la troupe voit. Ne réponds pas n’importe quoi. Mets tes vrais nom et prénom : tout est enregistré.</p>' +
    field('nom', 'Nom') + field('prenom', 'Prénom') +
    sel(0, 'Intensité', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) { return n + '/10'; })) + sel(1, 'Paroles', TONS.slice(1)) +
    '<p class="note">' + (AVIS_URL ? 'Envoi automatique dès que ton nom et ton prénom sont remplis. Les notes sont recalculées toutes les heures.' : 'L’envoi n’est pas encore branché : pour l’instant ton avis reste sur cet appareil.') + '</p>';
}
function statsHtml(s) {
  return s.connus ? '<h3>Dans la troupe</h3><p>' + s.connus.map(function (n, i) { return KNOW[i + 1] + ' : <b>' + n + '</b>'; }).join('<br>') + '</p>' : '';
}
// Envoi automatique de tous mes avis et de ce que je connais (rien tant que le nom et le prénom manquent).
var sending = null;
function sendOpinions() {
  clearTimeout(sending);
  store.set('avis-attente', true);   // reste vrai tant que le serveur n'a pas répondu : renvoyé à la prochaine ouverture
  if (!AVIS_URL || who.nom.trim().length < 2 || who.prenom.trim().length < 2) return;
  sending = setTimeout(function () {
    var me = store.get('appareil', '');
    if (!me) { me = Array.from(crypto.getRandomValues(new Uint8Array(16)), function (o) { return (o < 16 ? '0' : '') + o.toString(16); }).join(''); store.set('appareil', me); }
    fetch(AVIS_URL, { method: 'POST', body: JSON.stringify({ nom: who.nom, prenom: who.prenom, appareil: me, a: mine, c: known }) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (!r.ok) { toast('Avis refusé : vérifie ton nom et ton prénom dans la fiche.'); return; }
        store.set('avis-attente', false); toast('Avis enregistré.');
      })
      .catch(function () { toast('Avis gardé sur l’appareil : il partira à la prochaine ouverture, avec du réseau.'); });
  }, 4000);
}
function ficheHtml(s) {
  return '<div class="card fiche">' + (s.veillee ? veilleeHtml(s.veillee) : '') + opinionHtml(s) + statsHtml(s) +
    (s.history ? '<h3>Histoire</h3><p>' + esc(s.history.text) + '</p><details><summary>Sources</summary><ul>' +
      s.history.sources.map(function (x) { return '<li><a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.nom) + '</a></li>'; }).join('') + '</ul></details>' : '') + '</div>';
}

// « (bis) » et « (ter) » en gras, comme une consigne de chant.
function reps(html) { return html.replace(/\(\s*(bis|ter|quater)\s*\)/gi, '<b class="rep">($1)</b>'); }

function renderSong() {
  var s = state.song, n = neighbours(s);
  // Deux façons de voir un chant : la page du carnet imprimé, ou les paroles avec la partition.
  var hasFiche = !s.plain && !!(s.veillee || s.history);
  var mode = state.fiche && hasFiche ? 'fiche' : state.paper ? 'carnet' : 'chant';
  var scored = mode === 'chant' && !!s.score && !s.plain;
  var paper = mode === 'carnet' && !s.annexe;   // la page imprimée remplace le texte
  var tab = function (k, label, has) {
    return '<button type="button" role="tab" data-mode="' + k + '" aria-selected="' + (mode === k) + '"' + (has ? '' : ' class="none"') + '>' + label + '</button>';
  };
  var fitted = prefs.fit !== false;
  var tools = '';
  if (mode === 'fiche') tools = '';
  else if (paper) tools = '<button type="button" data-act="zoomout" class="opt" aria-label="Page plus petite">−</button>' +
    '<button type="button" data-act="zoomfit" aria-pressed="' + (state.zoom === 1) + '" title="Page entière" aria-label="Voir la page entière">' + icon('fit') + '</button>' +
    '<button type="button" data-act="zoomin" class="opt" aria-label="Page plus grande">+</button>';
  else if (!scored) tools = '<button type="button" data-act="smaller" class="opt" aria-label="Texte plus petit">A−</button>' +
    '<button type="button" data-act="fit" aria-pressed="' + fitted + '" title="' + (fitted ? 'Le chant tient dans l’écran' : 'Taille choisie à la main') + '" aria-label="Ajuster le chant à l’écran">' + icon('fit') + '</button>' +
    '<button type="button" data-act="bigger" class="opt" aria-label="Texte plus grand">A+</button>';
  if (scored && s.score.abc) tools = '<button type="button" data-act="down" aria-label="Baisser d’un demi-ton">♭</button><output>' + (state.transpose > 0 ? '+' : '') + state.transpose + '</output><button type="button" data-act="up" aria-label="Monter d’un demi-ton">♯</button>';
  var arrow = function (x, name, label) { return x ? '<a class="ibtn nav" href="' + href(x) + '" data-replace aria-label="' + label + ' : ' + esc(x.title) + '" title="' + esc(x.title) + '">' + icon(name) + '</a>' : '<span class="ibtn nav"></span>'; };
  var mates = SONGS.filter(function (x) { return x.page === s.page; });
  var body;
  if (mode === 'fiche') {
    body = ficheHtml(s);
  } else if (paper) {
    body = '<div class="sheet" data-act="zoom"><img src="data/carnet/' + (s.base + 2) + '.webp" alt="' + (s.base > 0 ? 'Page ' + s.base + ' du carnet : ' : '') + esc(s.title) + '"></div>';
  } else {
    var link = !s.score && s.scoreLink ? '<p class="linked"><a class="btn" target="_blank" rel="noopener" href="' + esc(s.scoreLink.url) + '">' + icon('ext') + esc(s.scoreLink.nom || 'Voir la partition') + '</a></p>' : '';
    body = (state.paper ? '<p class="note">Ce chant a été ajouté après l’impression : il n’a pas de page dans le carnet papier.</p>' : '') + (scored
      ? '<div class="sing"><div class="score">' + (s.score.images ? s.score.images.map(function (x) { return '<img src="' + esc(x) + '" alt="Partition de ' + esc(s.title) + '">'; }).join('') : '<div id="score"><p class="note">Chargement de la partition…</p></div>') + '</div><div class="lyrics rest" id="rest">' + reps(s.html) + '</div></div><p class="note">Source : <a href="' + esc(s.score.source) + '" target="_blank" rel="noopener">voir la partition d’origine</a> · ' + esc(s.score.licence) + (s.score.note ? '<br>' + esc(s.score.note) : '') + '</p>'
      : link + '<div class="lyrics' + (s.center ? ' center' : '') + '">' + reps(s.html) + '</div>');
  }

  view.innerHTML = '<article class="page song' + (scored ? ' notes' : '') + '"><header class="shead">' +
    '<a class="ibtn back" href="' + home() + '" aria-label="Retour à la liste">' + icon('back') + '</a>' +
    '<div class="h"><h1>' + esc(s.title) + '</h1><p>' + (s.page ? 'Page ' + esc(pageNo(s)) + ' · ' : '') + '<span class="sec">' + esc(s.section) + '</span>' + (s.plain || s.section === 'Textes' ? '' : ' <label class="know' + (known[s.id] ? ' on' : '') + '"><select data-know aria-label="Est-ce que je connais ce chant ?">' +
      KNOW.map(function (k, i) { return '<option value="' + i + '"' + ((known[s.id] || 0) === i ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></label>') + '</p></div>' +
    (s.plain ? '' : '<button type="button" class="ibtn" data-act="fav" aria-pressed="' + favs.has(s.id) + '" aria-label="Favori">' + icon('star') + '</button>') +
    '<button type="button" class="ibtn phone" data-act="search" aria-label="Rechercher un chant">' + icon('search') + '</button>' +
    '<button type="button" class="ibtn opt2" data-act="share" aria-label="Partager">' + icon('share') + '</button>' +
    '<button type="button" class="ibtn opt" data-act="print" aria-label="Imprimer">' + icon('print') + '</button></header>' +
    '<div class="toolbar">' + arrow(n[0], 'back', 'Chant précédent') +
    '<div class="seg" role="tablist">' + (s.plain ? '' : tab('chant', 'Partition', true)) + tab('carnet', 'Carnet', !s.annexe) + (hasFiche ? tab('fiche', 'Fiche', true) : '') + '</div>' +
    (tools ? '<div class="tools">' + tools + '</div>' : '') + arrow(n[1], 'next', 'Chant suivant') +
    (trackOf(s) && player.id && player.id !== s.id && player.playing ? '<button type="button" class="listen" data-act="listen">' + icon('play') + 'Écouter ce chant</button>' : '') +
    '</div>' + (mates.length > 1 ? '<nav class="mates" aria-label="Chants de la même page"><span>Sur cette page :</span>' + mates.map(function (x) { return '<a class="chip" href="' + href(x) + '" data-replace' + (x === s ? ' aria-current="page"' : '') + '>' + esc(x.title) + '</a>'; }).join('') + '</nav>' : '') + body + '</article>';
  if (s.excerpt) view.querySelector('.shead').insertAdjacentHTML('afterend', '<p class="excerpt"><b>Extrait audio</b> ' + esc(s.excerpt) + '</p>');
  var img = view.querySelector('.sheet img');
  if (img) img.onload = fit;
  if (state.paper) n.forEach(function (x) { if (x && !x.annexe) new Image().src = 'data/carnet/' + (x.base + 2) + '.webp'; });
  if (scored && s.score.abc) drawScore(s); else fit();
}

/* Ajuste la taille et le nombre de colonnes pour que le chant tienne entier à l'écran.
   S'il est trop long pour rester lisible, on garde une taille confortable et on fait défiler. */
function fit() {
  if ($('score')) { layScore(state.song); return; }
  var box = view.querySelector('.lyrics:not(.rest)'), sheet = view.querySelector('.sheet');
  var room = function (el) { return view.clientHeight - (el.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop) - parseFloat(getComputedStyle(el.closest('.page')).paddingBottom) - 4; };
  if (sheet) {
    // La page entière tient à l'écran ; agrandie, elle défile dans son cadre.
    var img = sheet.firstChild, h = Math.max(200, room(sheet) - 2);
    if (!img.naturalWidth) return;
    var ratio = img.naturalWidth / img.naturalHeight, wide = Math.floor(Math.min(sheet.clientWidth, h * ratio) * state.zoom);
    img.style.width = wide + 'px';
    sheet.style.height = Math.min(h, Math.ceil(wide / ratio)) + 2 + 'px';
    sheet.classList.toggle('zoomed', state.zoom > 1);
    return;
  }
  if (!box) return;
  box.classList.remove('fit', 'split');
  box.style.fontSize = box.style.columnCount = '';
  if (prefs.fit === false) return;
  var avail = room(box), width = box.clientWidth, small = phone();
  var min = small ? 11 : 12.5, max = small ? 22 : 26, gap = small ? 14 : 36;
  box.classList.add('fit');
  var fits = function (size, cols) {
    box.style.fontSize = size + 'px'; box.style.columnCount = cols; box.style.columnGap = gap + 'px';
    return box.offsetHeight <= avail && box.scrollWidth <= box.clientWidth + 1;
  };
  var best = null;
  var search = function () {
    for (var cols = 1; cols <= (box.classList.contains('center') ? 1 : 5); cols++) {
      var colWidth = (width - gap * (cols - 1)) / cols;
      var lo = min, hi = Math.min(max, colWidth / (cols > 1 ? 12.5 : 10));
      if (hi < lo || !fits(lo, cols)) continue;
      while (hi - lo > 0.3) { var mid = (lo + hi) / 2; if (fits(mid, cols)) lo = mid; else hi = mid; }
      if (!best || lo > best.size + 0.4) best = { size: lo, cols: cols };
    }
  };
  search();
  if (!best) { box.classList.add('split'); search(); }   // on autorise alors à couper un couplet entre deux colonnes
  if (best) { fits(best.size, best.cols); return; }
  box.classList.remove('fit', 'split');
  box.style.fontSize = box.style.columnCount = box.style.columnGap = '';
}
if (document.fonts) document.fonts.ready.then(function () { fit(); });

var abcLoading;
function loadAbc() {
  if (window.ABCJS) return Promise.resolve();
  if (!abcLoading) abcLoading = new Promise(function (ok, ko) {
    var el = document.createElement('script'); el.src = 'assets/vendor/abcjs-basic-min.js';
    el.onload = ok; el.onerror = function () { abcLoading = null; el.remove(); ko(); };
    document.head.appendChild(el);
  });
  return abcLoading;
}
function drawScore(s) { loadAbc().then(function () { layScore(s); }).catch(function () { var box = $('score'); if (box) box.innerHTML = '<p class="note">La partition n’a pas pu être chargée. Vérifiez la connexion.</p>'; }); }

/* La partition ne porte que le 1er couplet et le refrain, chacun dans son cadre comme dans les paroles ; la suite est écrite dessous (à côté sur grand écran).
   On prend la plus grande taille qui fait tout tenir à l'écran ; si rien ne tient en restant lisible, on garde une taille confortable et on défile. */
function scoreParts(score) {
  var head = [], parts = [], cur = null, meter = null, started = false;
  score.abc.split('\n').forEach(function (l) {
    var m = l.match(/^%:(couplet|refrain)/);
    if (m) { cur = { kind: m[1], lines: [], meter: meter }; parts.push(cur); started = true; return; }
    if (!started && /^[A-Za-z]:/.test(l) && !/^w:/.test(l)) { head.push(l); return; }
    if (!cur) { cur = { kind: 'couplet', lines: [], meter: null }; parts.push(cur); started = true; }
    cur.lines.push(l);
    var n = l.match(/(?:^|\[)M:([^\]\n]+)/g); if (n) meter = n[n.length - 1].replace(/^\[?M:/, '');
  });
  var title = /^[TQ]:/;
  return parts.filter(function (p) { return p.lines.some(function (l) { return l && !/^[w%]:?/.test(l); }); }).map(function (p, i) {
    var h = head.filter(function (l) { return !/^T:/.test(l) && !(i && title.test(l)); }).map(function (l) { return p.meter && /^M:/.test(l) ? 'M:' + p.meter : l; });
    return { kind: p.kind, head: h, lines: p.lines };
  });
}
// une espace insécable après chaque fin de mot : les mots ne se touchent jamais, même serrés
function airy(l) { return /^w:/.test(l) ? l.replace(/([^\s*_|~-])(?=\s|$)/g, function (c, x, i) { return i < 2 ? c : c + '~'; }) : l; }
function layScore(s) {
  var box = $('score'), rest = $('rest');
  if (!box || !window.ABCJS || state.song !== s) return;
  var sing = box.closest('.sing'), small = phone(), blocks = [].slice.call(rest.querySelectorAll('.verse,.refrain'));
  blocks.forEach(function (b, i) { b.hidden = s.score.cover.indexOf(i) >= 0; });
  rest.hidden = blocks.length > 0 && s.score.cover.length >= blocks.length;
  var room = view.clientHeight - (sing.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop) - parseFloat(getComputedStyle(sing.closest('.page')).paddingBottom) - 6;
  var parts = scoreParts(s.score), side = sing.clientWidth >= 860 && !rest.hidden;
  sing.classList.toggle('side', side);
  box.innerHTML = parts.map(function (p) {
    var sung = p.lines.some(function (l) { return /^w:/.test(l); });
    var label = !sung && p.kind !== 'refrain' ? '' : p.kind === 'refrain' ? 'Refrain :' : s.score.verses > 1 ? (s.score.verse || 1) + '.' : '';
    return '<div class="part ' + p.kind + '">' + (label && (p.kind === 'refrain' || label !== '') ? '<div class="part-label">' + label + '</div>' : '') + '<div class="staff"></div></div>';
  }).join('');
  var draw = function (px) {   // px : taille des paroles sous les notes, à l'écran
    parts.forEach(function (p, i) {
      var el = box.children[i].lastChild;
      var sw = Math.round((el.clientWidth - 2) * 20 / px) - 12;
      var abc = p.head.concat(p.lines.map(airy)).join('\n');
      var m = p.lines.filter(function (l) { return l && !/^[A-Za-z%]:/.test(l); }).join(' ').replace(/"[^"]*"|![^!]*!|\{[^}]*\}|\[[A-Z]:[^\]]*\]/g, '');
      var per = (m.match(/[A-Ga-gz]/g) || []).length / Math.max(1, (m.match(/\|/g) || []).length);
      var n = Math.max(2, Math.round((sw - 40) / (per * 27)));
      // une ligne trop longue rétrécirait toute la portée : on met alors moins de mesures par ligne
      var tight = 0;
      for (; n >= 1; n--) {
        window.ABCJS.renderAbc(el, small ? abc.replace(/^Q:.*\n/gm, '') : abc, {
          visualTranspose: state.transpose, staffwidth: sw, add_classes: true, responsive: 'resize', selectTypes: false,
          paddingtop: 0, paddingbottom: 0, paddingleft: 2, paddingright: 2,
          format: { vocalfont: 'Georgia ' + (p.kind === 'refrain' ? '15 italic' : '15 normal'), staffsep: small ? 8 : 16, sysstaffsep: small ? 8 : 14, musicspace: 0, vocalspace: 0 },
          wrap: { minSpacing: tight ? .6 : small ? .9 : 1.1, maxSpacing: 2.6, preferredMeasuresPerLine: n }
        });
        var svg = el.querySelector('svg');
        if (!svg || !svg.viewBox.baseVal) break;
        var alone = el.querySelectorAll('.abcjs-l1').length && el.querySelectorAll('.abcjs-note.abcjs-l0').length <= 2;
        if (alone && tight < 2) {   // d'abord en serrant ; sinon sans la barre qui suit la note d'élan
          if (++tight === 2) abc = abc.replace(/\n([^\n%|:"\[]{1,8})\|(?![\]:|1-9])/, '\n$1');
          n = Math.max(2, n) + 1; continue;
        }
        if (svg.viewBox.baseVal.width <= sw + 40) break;
      }
    });
  };
  var sizes = small ? [15, 14, 13, 12] : [19, 17.5, 16, 14.5];
  var fits = function (px) {
    draw(px);
    var h = box.parentNode.offsetHeight;
    return h <= room && (rest.hidden || fitRest(rest, side ? room : room - h - 10, small));
  };
  if (sizes.some(fits)) { sing.classList.remove('long'); return; }
  // trop long pour l'écran : taille confortable, et on défile
  sing.classList.add('long'); draw(sizes[1]);
  rest.style.fontSize = (small ? 16 : 17) + 'px'; rest.style.columnCount = small ? 1 : Math.max(1, Math.floor(rest.clientWidth / 300));
}
// Les autres couplets en texte : la plus grande taille qui tient dans la hauteur restante, sans colonnes trop étroites.
function fitRest(el, avail, small) {
  var w = el.clientWidth, least = small ? 14 : 15, most = small ? 17 : 19;
  var ok = function (size) {
    for (var c = 1; c <= 4 && (c === 1 || w / c > size * 14); c++) {
      el.style.fontSize = size + 'px'; el.style.columnCount = c;
      if (el.offsetHeight <= avail && el.scrollWidth <= w + 1) return true;
    }
    return false;
  };
  if (avail < 40 || !ok(least)) return false;
  while (most - least > 0.6) { var mid = (least + most) / 2; if (ok(mid)) least = mid; else most = mid; }
  return ok(least);
}

/* ---------- Lecteur audio (YouTube ou MP3) : unique, il continue quand on change de page ---------- */

var player = { api: null, ready: false, id: null, cued: null, playing: false, wanted: false, seeking: false };
var apiLoading = false;

// Les MP3 du carnet passent par un lecteur ordinaire, présenté comme celui de YouTube pour que le reste n'y voie pas de différence.
var aud = null;
var mp3 = {
  playVideo: function () { var p = aud.play(); if (p) p.catch(function () { /* l'événement « error » ou un nouvel appui prend le relais */ }); },
  pauseVideo: function () { aud.pause(); }, stopVideo: function () { aud.pause(); },
  seekTo: function (t) { aud.currentTime = t; },
  getDuration: function () { return isFinite(aud.duration) ? aud.duration : 0; }, getCurrentTime: function () { return aud.currentTime; },
  getPlayerState: function () { return aud.ended ? 0 : aud.paused ? 2 : 1; }
};
function engine() { return isMp3(player.cued) ? mp3 : player.ready ? player.api : null; }
function initMp3() {
  if (aud) return;
  aud = new Audio(); aud.preload = 'metadata';
  ['playing', 'pause', 'ended'].forEach(function (k) {
    aud.addEventListener(k, function () { if (isMp3(player.cued)) { player.playing = player.wanted = k === 'playing'; renderPlayer(); } });
  });
  aud.addEventListener('error', function () { if (!isMp3(player.cued)) return; var asked = player.wanted; player.playing = player.wanted = false; renderPlayer(); if (asked) toast('Ce fichier audio ne peut pas être lu. Vérifiez la connexion.'); });
}

function initPlayer() {
  if (player.api || apiLoading) return;
  apiLoading = true;
  if (window.YT && window.YT.Player) { makePlayer(); return; }
  window.onYouTubeIframeAPIReady = makePlayer;
  var el = document.createElement('script');
  el.src = 'https://www.youtube.com/iframe_api';
  el.onerror = function () { apiLoading = false; el.remove(); if (player.wanted) toast('Pas de connexion : l’audio demande internet. Les paroles restent disponibles.'); };
  document.head.appendChild(el);
}

// Si le lecteur ne répond pas (réseau faible), on le recrée, au plus trois fois, en patientant plus longtemps.
var makes = 0;
function makePlayer() {
    var n = ++makes, box = $('video');
    box.innerHTML = '<div id="yt"></div>';
    setTimeout(function () {
      if (player.ready || n !== makes) return;
      if (n < 4 && navigator.onLine) makePlayer();
      else { player.api = null; apiLoading = false; makes = 0; if (player.wanted) { player.wanted = false; toast('YouTube ne répond pas. Vérifiez la connexion, puis réessayez.'); } renderPlayer(); }
    }, 2000 + 3000 * n);
    player.api = new window.YT.Player('yt', {
      host: 'https://www.youtube-nocookie.com',
      playerVars: { playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: function () { if (n !== makes) return; player.ready = true; var s = byId[player.id]; if (s && !isMp3(player.cued)) load(s, player.wanted); },
        onStateChange: function (e) {
          if (isMp3(player.cued)) return;
          var P = window.YT.PlayerState;
          if (e.data === 5) { player.cueing = false; if (player.wanted) player.api.playVideo(); }   // préparé : on joue l'appui mémorisé
          if (e.data === P.PLAYING) player.errors = 0;
          if (e.data === P.PLAYING && refused[player.cued]) setRefused(player.cued, false);
          if (e.data === P.PLAYING) { player.playing = true; player.wanted = true; soundOn(); }
          if (e.data === P.PAUSED || e.data === P.ENDED) { player.playing = false; player.wanted = false; }
          renderPlayer();
        },
        onError: function (e) {
          if (isMp3(player.cued)) return;
          var asked = player.wanted, v = player.cued, s = byId[player.id];
          if (v && (e.data === 100 || e.data === 101 || e.data === 150)) {
            setRefused(v, true);
            if (s && ytOf(s) !== v) { load(s, asked); renderPlayer(); return; }
          }
          player.cueing = false;
          if (asked && s && e.data !== 100 && e.data !== 101 && (player.errors = (player.errors || 0) + 1) <= 2) {
            console.warn('YouTube, erreur ' + e.data + ' : nouvel essai');
            setTimeout(function () { if (player.wanted && player.id === s.id) load(s, true); }, 300 * player.errors);
            return;
          }
          player.errors = 0;
          player.playing = false; player.wanted = false; player.cued = null; renderPlayer(); if (asked) toast('Cette vidéo ne peut pas être lue ici. Ouvrez-la sur YouTube avec la flèche à droite.');
        }
      }
    });
}

// Lecture demandée mais le chant ne part pas : publicité YouTube, ou lecture bloquée par le téléphone.
// La vidéo ne s'ouvre jamais toute seule : un message suffit, et le bouton « Vidéo » reste là pour qui veut la voir.
var waiting = 0, retried = false;
function watch() { waiting = 0; }
function watchTick(real) {
  if (real === 1 || real === 3 || !player.wanted) { waiting = 0; return; }
  if (++waiting === 5) toast('YouTube passe sans doute une publicité : le chant suit. Si rien ne vient, appuyez de nouveau sur le bouton.');
}

// YouTube garde le son coupé d'une visite à l'autre : on le rétablit à chaque lecture demandée.
function soundOn() { if (player.api.isMuted && player.api.isMuted()) player.api.unMute(); if (player.api.getVolume && player.api.getVolume() === 0) player.api.setVolume(100); }

function load(s, autoplay) {
  var v = trackOf(s);
  if (isMp3(v)) {
    initMp3();
    if (player.ready && player.cued && !isMp3(player.cued)) player.api.stopVideo();
    player.id = s.id; player.wanted = autoplay; player.playing = false; player.cueing = false;
    if (player.cued !== v) { player.cued = v; aud.src = v; }
    if (autoplay) mp3.playVideo();
    return;
  }
  if (isMp3(player.cued)) { player.cued = null; player.playing = false; aud.pause(); }
  player.id = s.id; player.wanted = autoplay;
  if (autoplay) { watch(); retried = false; }
  if (!player.ready || !v) { initPlayer(); return; }
  player.cued = v;
  if (autoplay) soundOn();
  player.cueing = !autoplay;
  player.api[autoplay ? 'loadVideoById' : 'cueVideoById'](v);
}

function toggle() {
  var s = barSong(), v = trackOf(s);
  if (!v) return;
  player.errors = 0;
  if (!navigator.onLine && !isMp3(v)) { toast('Pas de connexion : l’audio demande internet. Les paroles restent disponibles.'); return; }
  var e = engine();
  if (player.id === s.id && e && player.cued === v) {
    if (player.playing) e.pauseVideo();
    else if (isMp3(v)) { player.wanted = true; e.playVideo(); }
    else if (player.wanted && retried) { player.wanted = false; player.cued = null; e.stopVideo(); }   // encore bloqué : on arrête tout, publicité comprise
    else { retried = player.wanted; player.wanted = true; watch(); soundOn(); if (!player.cueing || retried) e.playVideo(); }
  } else {
    load(s, true);
  }
  renderPlayer();
}

// La barre montre le chant en cours de lecture, sinon le chant ouvert.
function barSong() {
  var here = state.song && !state.song.plain ? state.song : null;
  return player.playing || !here ? byId[player.id] || here : here;
}

function fmt(t) { t = Math.floor(t || 0); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

function renderPlayer() {
  var s = barSong(), bar = $('player');
  bar.hidden = !s || (state.song && state.song.plain && !player.playing);
  if (!s) return;
  var v = trackOf(s), mine = player.id === s.id && player.cued === v;
  var title = $('p-title');
  title.textContent = v ? (s.excerpt ? 'Extrait · ' : '') + s.title + (s.check && !s.mp3 && !(checks[s.id] && checks[s.id].ok) ? ' · piste à confirmer' : '') : 'Pas encore de piste pour ce chant';
  title.href = href(s);
  var btn = $('p-play');
  btn.disabled = !v;
  var busy = player.id === s.id && player.wanted && !player.playing;   // demandé, pas encore parti
  btn.classList.toggle('busy', busy); btn.setAttribute('aria-busy', String(busy));
  btn.innerHTML = icon(player.playing && mine ? 'pause' : 'play');
  btn.setAttribute('aria-label', player.playing && mine ? 'Mettre en pause' : 'Écouter ' + s.title);
  var yt = $('p-yt');
  yt.hidden = $('p-video').hidden = !v || isMp3(v);
  if (!yt.hidden) yt.href = 'https://www.youtube.com/watch?v=' + v;
  $('p-seek').disabled = !mine;
  if (!mine) { $('p-seek').value = 0; $('p-cur').textContent = '0:00'; $('p-dur').textContent = '–:––'; }
}

setInterval(function () {
  // Un message de YouTube peut se perdre : l'état réel du lecteur fait foi.
  var e = engine();
  if (e && e.getPlayerState) {
    var real = e.getPlayerState();
    if (e !== mp3) watchTick(real);
    if ((real === 1) !== player.playing && (real === 1 || real === 2 || real === 0)) {
      player.playing = real === 1; player.wanted = player.playing;
      if (player.playing && e !== mp3) soundOn();
      renderPlayer();
    }
  }
  var s = barSong();
  if (!e || !s || player.id !== s.id || !e.getDuration) return;
  var d = e.getDuration(), t = e.getCurrentTime();
  if (!d) return;
  $('p-dur').textContent = fmt(d);
  if (!player.seeking) { $('p-cur').textContent = fmt(t); $('p-seek').value = Math.round(t / d * 1000); }
}, 500);

$('p-play').addEventListener('click', toggle);
$('p-seek').addEventListener('input', function () { player.seeking = true; var e = engine(); if (e) $('p-cur').textContent = fmt(this.value / 1000 * e.getDuration()); });
$('p-seek').addEventListener('change', function () { var e = engine(); if (e) e.seekTo(this.value / 1000 * e.getDuration(), true); player.seeking = false; });
$('p-video').addEventListener('click', function () {
  var on = $('video').classList.toggle('on');
  this.setAttribute('aria-pressed', on);
  var s = barSong();
  if (on && s && (player.id !== s.id || !player.ready)) load(s, false);
});

/* ---------- Réglages et vérification des pistes ---------- */

function applyPrefs() {
  var dark = prefs.theme === 'dark' || (prefs.theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.setProperty('--ts', prefs.size || 1);
}
function savePrefs() { store.set('reglages', prefs); applyPrefs(); }

var wake = null;
function keepAwake() {
  if (!prefs.awake || !navigator.wakeLock || document.visibilityState !== 'visible') { if (wake && !prefs.awake) { wake.release(); wake = null; } return; }
  navigator.wakeLock.request('screen').then(function (w) { wake = w; }).catch(function () { /* refusé par l'appareil */ });
}
document.addEventListener('visibilitychange', keepAwake);

function renderSettings() {
  var opt = function (k, v, label) { return '<button type="button" class="btn" data-set="' + k + '" data-val="' + v + '" aria-pressed="' + ((prefs[k] || 'auto') === v) + '">' + label + '</button>'; };
  view.innerHTML = '<article class="page"><header class="shead"><a class="ibtn back" href="#/chants" aria-label="Retour">' + icon('back') + '</a><div class="h"><h1>Réglages</h1></div></header>' +
    '<div class="card"><h2>Affichage</h2><div class="field"><span>Thème</span><span>' + opt('theme', 'auto', 'Automatique') + ' ' + opt('theme', 'light', 'Clair') + ' ' + opt('theme', 'dark', 'Sombre (veillée)') + '</span></div>' +
    '<div class="field"><span>Taille des paroles : ' + Math.round((prefs.size || 1) * 100) + ' %</span><span><button type="button" class="btn" data-act="smaller">A−</button> <button type="button" class="btn" data-act="bigger">A+</button></span></div>' +
    (navigator.wakeLock ? '<div class="field"><span>Garder l’écran allumé</span><button type="button" class="btn" data-act="awake" aria-pressed="' + !!prefs.awake + '">' + (prefs.awake ? 'Activé' : 'Désactivé') + '</button></div>' : '') + '</div>' +
    '<div class="card"><h2>Pistes audio</h2><p class="note">Écoutez les chants, signalez les mauvaises pistes et proposez un meilleur lien.</p><a class="btn" href="#/verifier">' + icon('music') + 'Vérifier les pistes</a></div>' +
    '<div class="card"><h2>Hors connexion</h2><p class="note">Après une première visite, les paroles et les partitions s’ouvrent sans réseau. L’audio demande internet. Pour installer le carnet : menu du navigateur, puis « Ajouter à l’écran d’accueil » ou « Installer ».</p>' + (window.caches ? '<button type="button" class="btn" data-act="offline">Enregistrer le carnet papier (environ 10 Mo)</button> ' : '') + '<a class="btn" href="' + encodeURI(PDF) + '" target="_blank" rel="noopener">' + icon('ext') + 'Ouvrir le PDF</a>' + '</div></article>';
}

// Met toutes les pages du carnet en mémoire pour les consulter sans réseau.
function downloadPages(btn) {
  if (!window.caches) return;
  var urls = [];
  for (var n = 1; n <= PAGES; n++) urls.push('data/carnet/' + n + '.webp');
  var done = 0;
  btn.disabled = true;
  caches.open('carnet-pages').then(function (cache) {
    return urls.reduce(function (p, u) {
      return p.then(function () { return cache.match(u); }).then(function (hit) { return hit || cache.add(u); })
        .then(function () { btn.textContent = ++done + ' / ' + urls.length + ' pages'; });
    }, Promise.resolve());
  }).then(function () { btn.textContent = 'Pages enregistrées'; }, function () { btn.disabled = false; btn.textContent = 'Réessayer'; toast('Téléchargement interrompu. Vérifiez la connexion.'); });
}

var checkFilter = 'confirmer';
function checkItems() {
  return SONGS.filter(function (s) {
    var c = checks[s.id] || {};
    if (checkFilter === 'confirmer') return s.check && c.ok !== true;
    if (checkFilter === 'mauvaises') return c.ok === false;
    if (checkFilter === 'refusees') return !!(refused[s.yt] || refused[ytOf(s)]);
    if (checkFilter === 'sans') return !trackOf(s) && s.section !== 'Textes';
    return !!ytOf(s);
  });
}
function renderCheck() {
  var items = checkItems();
  var f = function (k, l) { return '<button type="button" class="chip" data-filter="' + k + '" aria-pressed="' + (checkFilter === k) + '">' + l + '</button>'; };
  view.innerHTML = '<article class="page"><header class="shead"><a class="ibtn" href="#/reglages" aria-label="Retour aux réglages">' + icon('back') + '</a><div class="h"><h1>Vérifier les pistes</h1><p>Les pistes que YouTube refuse sur cet appareil sont notées toutes seules quand vous les écoutez. Vos réponses restent sur cet appareil jusqu’à ce que vous copiiez le rapport.</p></div></header>' +
    '<div class="toolbar wrap">' + f('confirmer', 'À confirmer') + f('toutes', 'Toutes') + f('sans', 'Sans piste') + f('mauvaises', 'Signalées') + f('refusees', 'Refusées ici') + '<div class="tools"><button type="button" data-act="report">Copier le rapport</button></div></div>' +
    '<textarea id="report" readonly hidden aria-label="Rapport"></textarea>' +
    (items.length ? items.map(function (s) {
      var c = checks[s.id] || {};
      return '<div class="check" data-id="' + s.id + '"><span class="t"><b>' + esc(s.title) + '</b> <span class="note">p. ' + s.page + (refused[ytOf(s)] ? ' · refusée ici' : refused[s.yt] ? ' · remplacée par la piste de secours' : '') + '</span></span>' +
        (ytOf(s) ? '<button type="button" class="btn" data-act="hear">' + icon('play') + 'Écouter</button><button type="button" class="btn" data-act="good" aria-pressed="' + (c.ok === true) + '">Bonne</button><button type="button" class="btn" data-act="bad" aria-pressed="' + (c.ok === false) + '">Mauvaise</button>'
          : '<a class="btn" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=' + encodeURIComponent(s.title + ' chant') + '">Chercher sur YouTube</a>') +
        (c.ok === false || !ytOf(s) || c.yt ? '<input type="url" placeholder="Coller un meilleur lien YouTube" value="' + (c.yt ? 'https://youtu.be/' + c.yt : '') + '" aria-label="Meilleur lien pour ' + esc(s.title) + '">' : '') + '</div>';
    }).join('') : '<p class="empty">Rien à afficher ici.</p>') + '</article>';
}
function report() {
  var lines = SONGS.filter(function (s) { return checks[s.id] || refused[s.yt] || refused[ytOf(s)]; }).map(function (s) {
    var c = checks[s.id] || {};
    return 'p.' + s.page + ' | ' + s.title + ' | ' + (c.ok === true ? 'bonne' : c.ok === false ? 'mauvaise' : 'sans avis') + ' | actuelle : ' + (s.yt || 'aucune') + (refused[s.yt] ? ' (refusée)' : '') + (s.alt && refused[s.yt] ? ' | secours : ' + s.alt + (refused[s.alt] ? ' (refusée)' : '') : '') + (c.yt ? ' | proposée : ' + c.yt : '');
  });
  if (!lines.length) { toast('Rien à copier pour le moment.'); return; }
  var text = lines.join('\n'), box = $('report');
  box.value = text; box.hidden = false;
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Rapport copié.'); }, function () { box.select(); });
  else box.select();
}

/* ---------- Carnet papier ---------- */

var PAGES = 246;   // pages du PDF ; la page imprimée N est la page N + 2 du fichier
var PDF = 'Carnet chants version déf 2024.pdf';

function openSearch() {
  // Tout se fait dans le même geste, sinon le téléphone n'ouvre pas le clavier.
  document.body.classList.remove('reading');
  if (state.nav !== 'favoris') state.nav = 'chants';
  q.value = ''; renderChips(); renderList(); q.focus();
  if (phone() || !state.song) { var to = home(); if (location.hash !== to) location.hash = to; }
}

/* ---------- Défilement : un geste = une page ; des gestes rapides répétés accélèrent peu à peu ---------- */

var flow = { list: null, at: 0, left: 0, timer: null };
function flowStart() { if (!flow.list) { flow.list = pages(state.song); flow.at = placeIn(flow.list, state.song); } }
function flowShow() {
  var x = flow.list[flow.at];
  $('flow').innerHTML = '<b>' + (x.page ? 'Page ' + esc(x.page) : esc(x.title)) + '</b><span>' + (x.page ? esc(x.title) : '') + '</span>';
  $('flow').hidden = false;
}
function flowEnd() {
  clearTimeout(flow.timer);
  if (!flow.list) return;
  var x = flow.list[flow.at]; flow.list = null; flow.left = 0; $('flow').hidden = true;
  if (x !== state.song) go(href(x), true);
}
// L'élan : les titres défilent de moins en moins vite ; toucher l'écran arrête sur le titre affiché.
function flowRun(steps) {
  flowStart();
  flow.left = steps;
  clearTimeout(flow.timer);
  (function tick() {
    var to = flow.at + Math.sign(flow.left);
    if (!flow.left || !flow.list[to]) { flow.timer = setTimeout(flowEnd, 260); return; }
    flow.at = to; flow.left -= Math.sign(flow.left); flowShow();
    flow.timer = setTimeout(tick, Math.min(170, 25 + 420 / (Math.abs(flow.left) + 1)));
  })();
}
// Touche maintenue ou appuyée très vite : on avance d'un cran, la page s'ouvre quand on s'arrête.
function flowStep(d) {
  flowStart();
  flow.at = Math.max(0, Math.min(flow.list.length - 1, flow.at + d)); flowShow();
  clearTimeout(flow.timer); flow.timer = setTimeout(flowEnd, 300);
}

/* ---------- Navigation ---------- */

function render() {
  clearTimeout(flow.timer); flow.list = null; $('flow').hidden = true;
  var parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent), page = parts[0];
  // Pas de page d'accueil : on arrive sur la liste, dans la vue utilisée la dernière fois.
  if (!page || page === 'accueil') page = state.paper ? 'carnet' : 'chants';
  if (['chants', 'favoris', 'chant', 'carnet', 'reglages', 'verifier'].indexOf(page) < 0) page = 'chants';
  var prev = state.song, was = state.paper;
  state.song = null;
  if (!/^#\/?(chant|carnet)\/./.test(location.hash)) state.fiche = false;   // en revenant à la liste, on repart des notes
  // Le carnet papier et la version interactive sont la même application : seul le contenu de la page change.
  if (page === 'chant' || page === 'chants') state.paper = false;
  if (page === 'carnet') state.paper = true;
  if (state.paper !== was) store.set('papier', state.paper);
  if (parts[1] && (page === 'chant' || page === 'carnet')) {
    // anciennes adresses du carnet papier : #/carnet/84 (numéro de page du PDF)
    if (page === 'carnet' && /^\d+$/.test(parts[1])) state.song = PAPER.filter(function (s) { return s.base <= parts[1] - 2; }).pop() || PAPER[0];
    else state.song = resolve(parts[1]);
    if (state.song && state.song.plain && !state.paper) state.song = null;
    if (state.song && parts[1] !== state.song.id) history.replaceState(history.state, '', href(state.song));
    if (state.nav !== 'favoris' || !state.song || !favs.has(state.song.id)) state.nav = 'chants';
  } else state.nav = page === 'verifier' ? 'reglages' : page === 'chant' || page === 'carnet' ? 'chants' : page;

  var body = document.body.classList;
  body.toggle('reading', !!state.song || page === 'reglages' || page === 'verifier');
  document.querySelector('[data-nav=chants]').href = state.paper ? '#/carnet' : '#/chants';
  document.querySelectorAll('[data-nav]').forEach(function (a) { if (a.dataset.nav === state.nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });

  if (state.song !== prev) { state.transpose = 0; state.forced = null; state.zoom = 1; }
  renderChips(); renderList();

  if (page === 'reglages') renderSettings();
  else if (page === 'verifier') renderCheck();
  else {
    // Sur grand écran, on ouvre directement un chant plutôt qu'une page vide.
    if (!state.song && !phone()) { 
      var last = prev || byId[store.get('dernier', '')];
      state.song = last && (state.paper || !last.plain) ? last : state.paper ? PAPER[0] : SONGS.filter(function (s) { return s.section !== 'Textes'; })[0];
      renderList();
    }
    if (state.song) {
      store.set('dernier', state.song.id);
      if (!player.playing && !player.wanted && trackOf(state.song) && (navigator.onLine || state.song.mp3)) load(state.song, false);
      renderSong();
      var cur = list.querySelector('[aria-current]');
      if (cur && state.song !== prev && !phone()) cur.scrollIntoView({ block: 'nearest' });
    } else view.innerHTML = '';
  }
  if (state.song !== prev || !state.song) view.scrollTop = 0;
  document.title = state.song ? state.song.title + ' · Carnet de chants' : 'Carnet de chants';
  renderPlayer();
  fit();   // le lecteur vient d'apparaître : la place disponible a changé
}

function go(hash, replace) {
  if (replace) { history.replaceState(history.state, '', hash); render(); } else location.hash = hash;
}

// Nom et prénom : pris en compte pendant la frappe (envoi 4 secondes après la dernière lettre).
document.addEventListener('input', function (e) {
  var k = e.target.dataset.who;
  if (k) { who[k] = e.target.value.trim(); store.set('moi', who); sendOpinions(); }
});
document.addEventListener('change', function (e) {
  var d = e.target.dataset;
  if (d.avis !== undefined && state.song) {
    var m = mine[state.song.id] || [0, 0];
    m[+d.avis] = +e.target.value;
    if (m[0] || m[1]) mine[state.song.id] = m; else delete mine[state.song.id];
    store.set('avis', mine); e.target.classList.toggle('on', +e.target.value > 0); sendOpinions();
  }
  else if (d.sort) { sort[d.sort] = e.target.value; store.set('tri', sort); renderList(); list.scrollTop = 0; }
  else if (d.know !== undefined && state.song) {
    if (+e.target.value) known[state.song.id] = +e.target.value; else delete known[state.song.id];
    store.set('connus', known); sendOpinions(); e.target.parentNode.classList.toggle('on', +e.target.value > 0); renderList();
  }
});

document.addEventListener('click', function (e) {
  if (e.target.closest('a[data-nav],a.brand')) q.value = '';   // on change d'endroit : la liste redevient entière
  var el = e.target.closest('[data-section],[data-mode],[data-act],[data-set],[data-filter],a[data-replace]');
  if (!el) return;
  var s = state.song, d = el.dataset;
  if (el.matches('a[data-replace]')) { e.preventDefault(); go(el.getAttribute('href'), true); return; }
  if (d.section !== undefined) { state.section = d.section; q.value = ''; renderChips(); renderList(); list.scrollTop = 0; return; }
  if (d.mode) {
    state.fiche = d.mode === 'fiche';
    if (state.fiche) { renderSong(); return; }
    state.paper = d.mode === 'carnet'; store.set('papier', state.paper); state.zoom = 1;
    go(href(s), true); return;
  }
  if (d.set) { prefs[d.set] = d.val; savePrefs(); renderSettings(); return; }
  if (d.filter) { checkFilter = d.filter; renderCheck(); return; }
  var line = el.closest('.check'), id = line && line.dataset.id;
  switch (d.act) {
    case 'fav':
      if (favs.has(s.id)) favs.delete(s.id); else favs.add(s.id);
      store.set('favoris', Array.from(favs)); el.setAttribute('aria-pressed', favs.has(s.id)); renderList(); break;
    case 'share': {
      var url = location.href.split('#')[0].split('?')[0] + href(s);
      if (navigator.share) navigator.share({ title: s.title, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Lien copié.'); });
      break;
    }
    case 'print': window.print(); break;
    case 'search': openSearch(); break;
    case 'zoom': state.zoom = state.zoom > 1 ? 1 : 2; fit(); break;
    case 'zoomfit': state.zoom = 1; fit(); break;
    case 'zoomin': case 'zoomout': state.zoom = Math.min(4, Math.max(1, state.zoom + (d.act === 'zoomin' ? 0.5 : -0.5))); fit(); break;
    case 'clear': q.value = ''; renderList(); list.scrollTop = 0; q.focus(); break;
    case 'offline': downloadPages(el); break;
    case 'fit': prefs.fit = prefs.fit === false; savePrefs(); renderSong(); break;
    case 'smaller': case 'bigger':
      // A− / A+ : on part de la taille affichée et on quitte l'ajustement automatique.
      if (s && prefs.fit !== false) { var lyr = view.querySelector('.lyrics'); if (lyr) prefs.size = parseFloat(getComputedStyle(lyr).fontSize) / (phone() ? 18 : 19); }
      prefs.fit = false;
      prefs.size = Math.min(1.8, Math.max(0.8, Math.round(((prefs.size || 1) + (d.act === 'bigger' ? 0.1 : -0.1)) * 10) / 10)); savePrefs();
      if (s) renderSong(); else renderSettings(); break;
    case 'up': case 'down': state.transpose = Math.max(-11, Math.min(11, state.transpose + (d.act === 'up' ? 1 : -1))); renderSong(); break;
    case 'awake': prefs.awake = !prefs.awake; savePrefs(); keepAwake(); renderSettings(); break;
    case 'listen': load(s, true); el.remove(); break;
    case 'hear': load(byId[id], true); renderPlayer(); break;
    case 'good': case 'bad':
      checks[id] = Object.assign({}, checks[id], { ok: d.act === 'good' }); store.set('pistes', checks); renderCheck(); break;
    case 'report': report(); break;
  }
});

view.addEventListener('change', function (e) {
  var line = e.target.closest('.check');
  if (!line) return;
  var id = line.dataset.id, v = e.target.value.trim();
  var m = v.match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/) || v.match(/^([\w-]{11})$/);
  if (v && !m) { toast('Ce lien YouTube n’est pas reconnu.'); return; }
  checks[id] = Object.assign({}, checks[id]);
  if (m) checks[id].yt = m[1]; else delete checks[id].yt;
  store.set('pistes', checks);
  if (m) toast('Lien enregistré : utilisez « Écouter » pour le contrôler.');
  renderCheck();
});

q.addEventListener('input', function () { renderList(); list.scrollTop = 0; });
q.addEventListener('keydown', function (e) {
  if (e.key === 'Enter') { var a = list.querySelector('.row'); if (a) { q.blur(); go(a.getAttribute('href')); } }
  if (e.key === 'Escape') { q.value = ''; renderList(); q.blur(); }
});
document.addEventListener('keydown', function (e) {
  if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.key === '/') { e.preventDefault(); openSearch(); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state.song && (e.repeat || flow.list)) flowStep(e.key === 'ArrowLeft' ? -1 : 1);
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state.song) {
    var n = neighbours(state.song)[e.key === 'ArrowLeft' ? 0 : 1];
    if (n) go(href(n), true);
  }
});

// Glisser à gauche ou à droite change de page (hors partition, qui défile).
// Un geste = une page, toujours. Des gestes vifs qui s'enchaînent dans le même sens accélèrent peu à peu (voir PACE) ; toucher l'écran arrête.
var touch = null, streak = { n: 0, dir: 0, at: 0 };
var PACE = [1, 1, 2, 3, 5, 8, 12, 18, 25];
view.addEventListener('touchstart', function (e) {
  touch = null;
  if (e.touches.length !== 1 || !state.song || e.target.closest('.sheet.zoomed,input,textarea,select')) return;
  var t = e.touches[0];
  touch = { x: t.clientX, y: t.clientY, left: flow.left, flowing: !!flow.list, pts: [[e.timeStamp, t.clientX]] };
  if (flow.list) { clearTimeout(flow.timer); flow.left = 0; }   // le doigt posé arrête l'élan
}, { passive: true });
view.addEventListener('touchmove', function (e) {
  if (!touch) return;
  if (e.touches.length > 1) { if (touch.flowing) flowEnd(); touch = null; return; }
  touch.pts.push([e.timeStamp, e.touches[0].clientX]);
  if (touch.pts.length > 12) touch.pts.shift();
}, { passive: true });
view.addEventListener('touchcancel', function () { if (touch && touch.flowing) flowEnd(); touch = null; }, { passive: true });
view.addEventListener('touchend', function (e) {
  if (!touch) return;
  var t = touch, end = e.changedTouches[0], dx = end.clientX - t.x, dy = end.clientY - t.y;
  touch = null;
  // vitesse sur le dernier dixième de seconde, en pixels par milliseconde
  var from = t.pts.filter(function (p) { return e.timeStamp - p[0] <= 100; })[0] || [e.timeStamp, end.clientX];
  var speed = Math.abs(end.clientX - from[1]) / Math.max(16, e.timeStamp - from[0]);
  var side = Math.abs(dx) > Math.abs(dy) * 2 && (Math.abs(dx) > 80 || (Math.abs(dx) > 40 && speed > 0.4));
  if (!side) { if (t.flowing) { if (e.cancelable) e.preventDefault(); flowEnd(); } return; }
  var dir = dx > 0 ? -1 : 1, linked = streak.dir === dir && speed > 0.8 && (t.flowing || e.timeStamp - streak.at < 700);
  streak = { n: linked ? streak.n + 1 : 1, dir: dir, at: e.timeStamp };
  var steps = PACE[Math.min(streak.n, PACE.length) - 1];
  if (steps > 1 || t.flowing) { flowRun(dir * steps); return; }
  var n = neighbours(state.song)[dir < 0 ? 0 : 1];
  if (n) go(href(n), true);
});

var resizeTimer, wasPhone = phone(), lastWidth = window.innerWidth;
window.addEventListener('resize', function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function () {
    if (phone() !== wasPhone) { wasPhone = phone(); render(); }
    else if (window.innerWidth !== lastWidth && $('score') && state.song && state.song.score) drawScore(state.song);
    else fit();
    lastWidth = window.innerWidth;
  }, 150);
});

// Anciennes adresses : ?p=10 ou #page-10.
(function () {
  var p = Number(new URLSearchParams(location.search).get('p')) || Number((location.hash.match(/^#page-(\d+)/) || [])[1]);
  if (!p) return;
  var s = SONGS.filter(function (x) { return x.base >= p; })[0];
  if (s) history.replaceState(null, '', location.pathname + '#/chant/' + s.id);
})();

applyPrefs();
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyPrefs);
window.addEventListener('hashchange', render);
render();
// Le lecteur se prépare dès l'ouverture, pour que le premier chant parte sans attendre.
if (navigator.onLine) initPlayer();
window.addEventListener('online', initPlayer);
keepAwake();
// Nouvelle version publiée : on la prend tout de suite (sauf pendant une écoute, elle viendra à la prochaine ouverture).
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  var controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function () { if (controlled && !player.playing) location.reload(); controlled = true; });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
    document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
  }).catch(function () {});
}
if (store.get('avis-attente', false)) sendOpinions();
})();
