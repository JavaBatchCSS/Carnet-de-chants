(function () {
'use strict';

var SONGS = (window.CARNET && window.CARNET.songs) || [];
var byId = {};
SONGS.forEach(function (s, i) { s.i = i; byId[s.id] = s; });
var $ = function (id) { return document.getElementById(id); };
var view = $('view'), list = $('list'), chips = $('chips'), q = $('q');

var store = {
  get: function (k, d) { try { var v = localStorage.getItem('carnet.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem('carnet.' + k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } }
};
var favs = new Set(store.get('favoris', []));
var checks = store.get('pistes', {});   // { id: { ok: true|false, yt: 'nouvel identifiant' } }
var prefs = store.get('reglages', {});
var state = { nav: 'chants', section: '', song: null, mode: prefs.mode || 'paroles', transpose: 0, zoom: 1 };

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function icon(n) { return '<svg class="ic" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
function norm(s) { return s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
SONGS.forEach(function (s) { s.nt = norm(s.title); s.nx = norm(s.text); });

var toastTimer;
function toast(msg) {
  var t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 4000);
}
// Pistes que YouTube refuse sur cet appareil (les droits varient selon le pays) : on passe alors à la piste de secours.
var refused = store.get('refus', {});
function ytOf(s) { var c = s && checks[s.id]; return (c && c.yt) || (s && s.alt && refused[s.yt] && s.alt) || (s && s.yt) || ''; }
function setRefused(v, yes) { if (yes) refused[v] = 1; else delete refused[v]; store.set('refus', refused); }
function phone() { return window.matchMedia('(max-width:719px),(max-height:500px) and (max-width:959px)').matches; }

/* ---------- Liste et recherche ---------- */

var sections = [];
SONGS.forEach(function (s) { if (sections.indexOf(s.section) < 0) sections.push(s.section); });

function renderChips() {
  chips.hidden = state.nav === 'favoris';
  chips.innerHTML = [''].concat(sections).map(function (n) {
    return '<button type="button" class="chip" data-section="' + esc(n) + '" aria-pressed="' + (state.section === n) + '">' + esc(n || 'Tous') + '</button>';
  }).join('');
}

// Extrait de parole autour du mot trouvé (le texte d'origine garde accents et ponctuation).
function snippet(s, words) {
  var lines = s.text.split('\n');
  for (var i = 0; i < lines.length; i++) {
    var n = norm(lines[i]);
    if (words.some(function (w) { return n.indexOf(w) >= 0; })) return lines[i];
  }
  return '';
}

function search(query) {
  var nq = norm(query), words = nq.split(' ');
  if (!nq) return null;
  var res = [];
  SONGS.forEach(function (s) {
    var score = 0;
    if (/^a?\d+$/.test(nq)) { var num = String(s.page).toLowerCase(); if (num === nq) score = 100; else if (num.indexOf(nq) === 0) score = 50; }
    if (!score) {
      if (s.nt.indexOf(nq) === 0) score = 90;
      else if (words.every(function (w) { return s.nt.indexOf(w) >= 0; })) score = 70;
      else if (s.nx.indexOf(nq) >= 0) score = 40;
      else if (nq.length > 2 && words.every(function (w) { return s.nx.indexOf(w) >= 0 || s.nt.indexOf(w) >= 0; })) score = 20;
    }
    if (score) res.push({ s: s, score: score, snip: score <= 40 ? snippet(s, [nq].concat(words)) : '' });
  });
  return res.sort(function (a, b) { return b.score - a.score || a.s.i - b.s.i; });
}

function row(s, snip) {
  var cur = state.song === s ? ' aria-current="page"' : '';
  var href = state.nav === 'carnet' && !s.annexe ? '#/carnet/' + (s.page + 2) : '#/chant/' + s.id;
  return '<a class="row" href="' + href + '"' + cur + '><span class="num">' + s.page + '</span><span class="t"><b>' + esc(s.title) + '</b>' +
    (snip ? '<small>' + esc(snip) + '</small>' : '') + '</span><span class="tags">' +
    (favs.has(s.id) ? '<span title="Favori">' + icon('star') + '</span>' : '') +
    (ytOf(s) ? '<span title="Avec audio">' + icon('music') + '</span>' : '') + '</span></a>';
}

function renderList() {
  var res = search(q.value), html = '';
  if (res) {
    html = res.length ? '<h2>' + res.length + ' résultat' + (res.length > 1 ? 's' : '') + '</h2>' + res.map(function (r) { return row(r.s, r.snip); }).join('')
      : '<p class="empty">Aucun chant trouvé. Essayez un autre mot ou un numéro de page.</p>';
  } else {
    var items = SONGS.filter(function (s) { return state.nav === 'favoris' ? favs.has(s.id) : (!state.section || s.section === state.section); });
    var last = null;
    items.forEach(function (s) {
      if (s.section !== last) { last = s.section; html += '<h2>' + esc(last) + '</h2>'; }
      html += row(s);
    });
    if (!items.length) html = '<p class="empty">Aucun favori pour le moment. Touchez l’étoile en haut d’un chant pour le retrouver ici (par exemple pour préparer une veillée).</p>';
  }
  list.innerHTML = html;
}

/* ---------- Chant ---------- */

function neighbours(s) {
  var pool = state.nav === 'favoris' && favs.has(s.id) ? SONGS.filter(function (x) { return favs.has(x.id); }) : SONGS;
  var i = pool.indexOf(s);
  return [pool[i - 1], pool[i + 1]];
}

function renderSong() {
  var s = state.song, n = neighbours(s);
  var mode = state.mode === 'partition' && !s.score ? 'paroles' : state.mode === 'histoire' && !s.history ? 'paroles' : state.mode;
  if (state.forced === s.id) mode = state.forcedMode;
  if (mode === 'carnet') mode = 'paroles';
  var tab = function (k, label, has) {
    return '<button type="button" role="tab" data-mode="' + k + '" aria-selected="' + (mode === k) + '"' + (has ? '' : ' class="none"') + '>' + label + '</button>';
  };
  var fitted = prefs.fit !== false;
  var tools = '';
  if (mode === 'paroles') tools = '<button type="button" data-act="smaller" class="opt" aria-label="Texte plus petit">A−</button>' +
    '<button type="button" data-act="fit" aria-pressed="' + fitted + '" title="' + (fitted ? 'Le chant tient dans l’écran' : 'Taille choisie à la main') + '" aria-label="Ajuster le chant à l’écran">' + icon('fit') + '</button>' +
    '<button type="button" data-act="bigger" class="opt" aria-label="Texte plus grand">A+</button>';
  if (mode === 'partition' && s.score) tools = '<button type="button" data-act="down" aria-label="Baisser d’un demi-ton">♭</button><output>' + (state.transpose > 0 ? '+' : '') + state.transpose + '</output><button type="button" data-act="up" aria-label="Monter d’un demi-ton">♯</button>';
  var arrow = function (x, name, label) { return x ? '<a class="ibtn nav" href="#/chant/' + x.id + '" data-replace aria-label="' + label + ' : ' + esc(x.title) + '" title="' + esc(x.title) + '">' + icon(name) + '</a>' : '<span class="ibtn nav"></span>'; };
  var body;
  if (mode === 'paroles') {
    body = '<div class="lyrics' + (s.center ? ' center' : '') + '">' + s.html + '</div>';
  } else if (mode === 'partition') {
    body = s.score
      ? '<div class="score" id="score"><p class="note">Chargement de la partition…</p></div><p class="note">Source : <a href="' + esc(s.score.source) + '" target="_blank" rel="noopener">voir la partition d’origine</a> · ' + esc(s.score.licence) + (s.score.note ? '<br>' + esc(s.score.note) : '') + '</p>'
      : '<p class="empty">Pas encore de partition vérifiée pour ce chant.</p>';
  } else {
    body = s.history
      ? '<div class="card story"><p>' + esc(s.history.text) + '</p><h2>Sources</h2><ul>' + s.history.sources.map(function (x) { return '<li><a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.nom) + '</a></li>'; }).join('') + '</ul></div>'
      : '<p class="empty">Nous n’avons pas encore trouvé de source fiable sur l’histoire de ce chant.</p>';
  }

  view.innerHTML = '<article class="page song"><header class="shead">' +
    '<a class="ibtn back" href="#/' + state.nav + '" aria-label="Retour à la liste">' + icon('back') + '</a>' +
    '<div class="h"><h1>' + esc(s.title) + '</h1><p>' + (s.annexe ? '<span class="badge">Annexe ' + esc(s.page) + '</span> ' : 'Page ' + s.page + ' · ') + esc(s.section) + '</p></div>' +
    '<button type="button" class="ibtn" data-act="fav" aria-pressed="' + favs.has(s.id) + '" aria-label="Favori">' + icon('star') + '</button>' +
    '<button type="button" class="ibtn phone" data-act="search" aria-label="Rechercher un chant">' + icon('search') + '</button>' +
    '<button type="button" class="ibtn opt2" data-act="share" aria-label="Partager">' + icon('share') + '</button>' +
    '<button type="button" class="ibtn opt" data-act="print" aria-label="Imprimer">' + icon('print') + '</button></header>' +
    '<div class="toolbar">' + arrow(n[0], 'back', 'Chant précédent') +
    '<div class="seg" role="tablist">' + tab('paroles', 'Paroles', true) + tab('partition', 'Partition', !!s.score) + tab('histoire', 'Histoire', !!s.history) + '</div>' +
    (tools ? '<div class="tools">' + tools + '</div>' : '') + arrow(n[1], 'next', 'Chant suivant') +
    (ytOf(s) && player.id && player.id !== s.id && player.playing ? '<button type="button" class="listen" data-act="listen">' + icon('play') + 'Écouter ce chant</button>' : '') +
    '</div>' + body + '</article>';
  fit();
  if (mode === 'partition' && s.score) drawScore(s);
}

/* Ajuste la taille et le nombre de colonnes pour que le chant tienne entier à l'écran.
   S'il est trop long pour rester lisible, on garde une taille confortable et on fait défiler. */
function fit() {
  var box = view.querySelector('.lyrics');
  var room = function (el) { return view.clientHeight - (el.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop) - parseFloat(getComputedStyle(el.closest('.page')).paddingBottom) - 4; };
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
function drawScore(s) {
  loadAbc().then(function () {
    var box = $('score');
    if (!box || state.song !== s) return;
    var w = Math.max(280, box.clientWidth - 20);
    window.ABCJS.renderAbc(box, s.score.abc, {
      visualTranspose: state.transpose, staffwidth: Math.min(w, 760), add_classes: true,
      wrap: { minSpacing: 1.6, maxSpacing: 2.6, preferredMeasuresPerLine: w < 500 ? 2 : 4 }
    });
  }).catch(function () { var box = $('score'); if (box) box.innerHTML = '<p class="note">La partition n’a pas pu être chargée. Vérifiez la connexion.</p>'; });
}

/* ---------- Lecteur audio (YouTube) : unique, il continue quand on change de page ---------- */

var player = { api: null, ready: false, id: null, cued: null, playing: false, wanted: false, seeking: false };
var apiLoading = false;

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
        onReady: function () { if (n !== makes) return; player.ready = true; var s = byId[player.id]; if (s) load(s, player.wanted); },
        onStateChange: function (e) {
          var P = window.YT.PlayerState;
          if (e.data === 5) { player.cueing = false; if (player.wanted) player.api.playVideo(); }   // préparé : on joue l'appui mémorisé
          if (e.data === P.PLAYING) player.errors = 0;
          if (e.data === P.PLAYING && refused[player.cued]) setRefused(player.cued, false);
          if (e.data === P.PLAYING) { player.playing = true; player.wanted = true; soundOn(); }
          if (e.data === P.PAUSED || e.data === P.ENDED) { player.playing = false; player.wanted = false; }
          renderPlayer();
        },
        onError: function (e) {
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
  var v = ytOf(s);
  player.id = s.id; player.wanted = autoplay;
  if (autoplay) { watch(); retried = false; }
  if (!player.ready || !v) { initPlayer(); return; }
  player.cued = v;
  if (autoplay) soundOn();
  player.cueing = !autoplay;
  player.api[autoplay ? 'loadVideoById' : 'cueVideoById'](v);
}

function toggle() {
  var s = barSong();
  if (!s || !ytOf(s)) return;
  player.errors = 0;
  if (!navigator.onLine) { toast('Pas de connexion : l’audio demande internet. Les paroles restent disponibles.'); return; }
  if (player.id === s.id && player.ready && player.cued === ytOf(s)) {
    if (player.playing) player.api.pauseVideo();
    else if (player.wanted && retried) { player.wanted = false; player.cued = null; player.api.stopVideo(); }   // encore bloqué : on arrête tout, publicité comprise
    else { retried = player.wanted; player.wanted = true; watch(); soundOn(); if (!player.cueing || retried) player.api.playVideo(); }
  } else {
    load(s, true);
  }
  renderPlayer();
}

// La barre montre le chant en cours de lecture, sinon le chant ouvert.
function barSong() {
  var here = state.song || (state.paper && songOnPage(state.paper));
  return player.playing || !here ? byId[player.id] || here : here;
}

function fmt(t) { t = Math.floor(t || 0); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

function renderPlayer() {
  var s = barSong(), bar = $('player');
  bar.hidden = !s || (document.body.classList.contains('on-home') && !player.playing);
  if (!s) return;
  var v = ytOf(s), mine = player.id === s.id && player.cued === v;
  var title = $('p-title');
  title.textContent = v ? s.title + (s.check && !(checks[s.id] && checks[s.id].ok) ? ' · piste à confirmer' : '') : 'Pas encore de piste pour ce chant';
  title.href = '#/chant/' + s.id;
  var btn = $('p-play');
  btn.disabled = !v;
  var busy = player.id === s.id && player.wanted && !player.playing;   // demandé, pas encore parti
  btn.classList.toggle('busy', busy); btn.setAttribute('aria-busy', String(busy));
  btn.innerHTML = icon(player.playing && mine ? 'pause' : 'play');
  btn.setAttribute('aria-label', player.playing && mine ? 'Mettre en pause' : 'Écouter ' + s.title);
  var yt = $('p-yt');
  yt.hidden = $('p-video').hidden = !v;
  if (v) yt.href = 'https://www.youtube.com/watch?v=' + v;
  $('p-seek').disabled = !mine;
  if (!mine) { $('p-seek').value = 0; $('p-cur').textContent = '0:00'; $('p-dur').textContent = '–:––'; }
}

setInterval(function () {
  // Un message de YouTube peut se perdre : l'état réel du lecteur fait foi.
  if (player.ready && player.api.getPlayerState) {
    var real = player.api.getPlayerState();
    watchTick(real);
    if ((real === 1) !== player.playing && (real === 1 || real === 2 || real === 0)) {
      player.playing = real === 1; player.wanted = player.playing;
      if (player.playing) soundOn();
      renderPlayer();
    }
  }
  var s = barSong();
  if (!player.ready || !s || player.id !== s.id || !player.api.getDuration) return;
  var d = player.api.getDuration(), t = player.api.getCurrentTime();
  if (!d) return;
  $('p-dur').textContent = fmt(d);
  if (!player.seeking) { $('p-cur').textContent = fmt(t); $('p-seek').value = Math.round(t / d * 1000); }
}, 500);

$('p-play').addEventListener('click', toggle);
$('p-seek').addEventListener('input', function () { player.seeking = true; if (player.ready) $('p-cur').textContent = fmt(this.value / 1000 * player.api.getDuration()); });
$('p-seek').addEventListener('change', function () { if (player.ready) player.api.seekTo(this.value / 1000 * player.api.getDuration(), true); player.seeking = false; });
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
    '<div class="card"><h2>Hors connexion</h2><p class="note">Après une première visite, les paroles et les partitions s’ouvrent sans réseau. L’audio demande internet. Pour installer le carnet : menu du navigateur, puis « Ajouter à l’écran d’accueil » ou « Installer ».</p>' + (window.caches ? '<button type="button" class="btn" data-act="offline">Enregistrer le carnet papier (environ 10 Mo)</button>' : '') + '</div></article>';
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
    if (checkFilter === 'sans') return !ytOf(s) && s.section !== 'Textes';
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

/* ---------- Accueil et carnet papier ---------- */

var PAGES = 246;   // pages du PDF ; la page imprimée N est la page N + 2 du fichier
var PDF = 'Carnet chants version déf 2024.pdf';
function printed(n) { return n === 1 ? 'Couverture' : n === 2 ? 'Page de garde' : 'Page ' + (n - 2); }
function songOnPage(n) {
  var on = SONGS.filter(function (s) { return s.page === n - 2; });
  return on.filter(ytOf)[0] || on[0] || null;
}

function renderHome() {
  view.innerHTML = '<div class="page home"><img src="assets/img/fsggb.png" alt="" width="72" height="72"><h1>Carnet de chants</h1><p class="note">Que voulez-vous ouvrir ?</p><div class="doors">' +
    '<a class="door" href="#/chants"><span class="d-ic">' + icon('music') + '</span><b>Les chants</b><span>Version interactive : recherche, audio, partitions, histoire.</span></a>' +
    '<a class="door" href="#/carnet"><span class="d-ic gold">' + icon('book') + '</span><b>Le carnet papier</b><span>Le carnet tel qu’il est imprimé, page après page.</span></a></div>' +
    '<button type="button" class="btn" data-act="search">' + icon('search') + 'Rechercher un chant</button></div>';
}

function renderPaper(n) {
  state.paper = n;
  state.song = null;
  store.set('page', n);
  var starts = sections.map(function (name) {
    var first = SONGS.filter(function (s) { return s.section === name && !s.annexe; })[0];
    return first ? { name: name, n: name === 'Textes' ? first.page + 2 : first.page + 1 } : null;
  }).filter(Boolean);
  var s = songOnPage(n);
  var btn = function (to, name, label) { return to >= 1 && to <= PAGES ? '<a class="ibtn" href="#/carnet/' + to + '" data-replace aria-label="' + label + '">' + icon(name) + '</a>' : '<span class="ibtn"></span>'; };
  view.innerHTML = '<div class="paper"><div class="p-bar">' +
    '<a class="ibtn phone" href="#/accueil" aria-label="Accueil">' + icon('back') + '</a>' +
    '<select id="p-part" aria-label="Aller à une partie"><option value="">Sommaire</option><option value="1">Couverture</option>' +
    starts.map(function (x) { return '<option value="' + x.n + '">' + esc(x.name) + '</option>'; }).join('') + '</select>' +
    '<label class="p-num">p. <input id="p-go" type="number" inputmode="numeric" min="1" max="' + (PAGES - 2) + '" value="' + (n > 2 ? n - 2 : '') + '" aria-label="Numéro de page"></label>' +
    (s ? '<a class="btn" href="#/chant/' + s.id + '">' + icon('music') + '<span>Fiche du chant</span></a>' : '') +
    '<span class="p-end"><button type="button" class="ibtn phone" data-act="search" aria-label="Rechercher un chant">' + icon('search') + '</button>' +
    '<a class="ibtn" href="' + encodeURI(PDF) + '" target="_blank" rel="noopener" aria-label="Ouvrir le PDF">' + icon('ext') + '</a></span></div>' +
    '<div class="p-stage">' + btn(n - 1, 'back', 'Page précédente') +
    '<button type="button" class="sheet' + (state.zoomed ? ' zoomed' : '') + '" data-act="zoom" aria-label="Agrandir ou réduire la page"><img src="data/carnet/' + n + '.webp" alt="' + printed(n) + ' du carnet' + (s ? ' : ' + esc(s.title) : '') + '"></button>' +
    btn(n + 1, 'next', 'Page suivante') + '</div></div>';
  [n - 1, n + 1].forEach(function (x) { if (x >= 1 && x <= PAGES) new Image().src = 'data/carnet/' + x + '.webp'; });
  $('p-part').addEventListener('change', function () { if (this.value) go('#/carnet/' + this.value, true); });
  $('p-go').addEventListener('change', function () {
    var v = Math.round(Number(this.value));
    if (v >= 1 && v <= PAGES - 2) go('#/carnet/' + (v + 2), true); else toast('Ce carnet va de la page 1 à la page ' + (PAGES - 2) + '.');
  });
}

function openSearchKeeping() { var v = q.value; openSearch(); q.value = v; renderList(); }
function openSearch() {
  // Tout se fait dans le même geste, sinon le téléphone n'ouvre pas le clavier.
  document.body.classList.remove('reading', 'on-home', 'on-paper');
  if (state.nav !== 'carnet') state.nav = 'chants';
  q.value = ''; renderList(); q.focus();
  if (state.nav === 'chants' && location.hash !== '#/chants') location.hash = '#/chants';
}

/* ---------- Défilement : court = une page, rapide = plusieurs pages d'élan ---------- */

var flow = { list: null, at: 0, left: 0, timer: null };
function flowItems() {
  if (state.paper) { var l = []; for (var n = 1; n <= PAGES; n++) l.push(n); return { list: l, at: state.paper - 1 }; }
  var pool = state.nav === 'favoris' && favs.has(state.song.id) ? SONGS.filter(function (x) { return favs.has(x.id); }) : SONGS;
  return { list: pool, at: pool.indexOf(state.song) };
}
function flowShow() {
  var x = flow.list[flow.at], paper = typeof x === 'number', s = paper ? songOnPage(x) : x;
  $('flow').innerHTML = '<b>' + (paper ? printed(x) : 'Page ' + x.page) + '</b><span>' + (s ? esc(s.title) : '') + '</span>';
  $('flow').hidden = false;
}
function flowEnd() {
  clearTimeout(flow.timer);
  if (!flow.list) return;
  var x = flow.list[flow.at]; flow.list = null; flow.left = 0; $('flow').hidden = true;
  if (typeof x === 'number') { if (x !== state.paper) go('#/carnet/' + x, true); }
  else if (x !== state.song) go('#/chant/' + x.id, true);
}
// L'élan : les titres défilent de moins en moins vite ; toucher l'écran arrête sur le titre affiché.
function flowRun(steps) {
  if (!flow.list) { var f = flowItems(); flow.list = f.list; flow.at = f.at; }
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
  if (!flow.list) { var f = flowItems(); flow.list = f.list; flow.at = f.at; }
  flow.at = Math.max(0, Math.min(flow.list.length - 1, flow.at + d)); flowShow();
  clearTimeout(flow.timer); flow.timer = setTimeout(flowEnd, 300);
}

/* ---------- Navigation ---------- */

function render() {
  clearTimeout(flow.timer); flow.list = null; $('flow').hidden = true;
  var parts = location.hash.replace(/^#\/?/, '').split('/'), page = parts[0] || 'accueil';
  if (['accueil', 'chants', 'favoris', 'chant', 'carnet', 'reglages', 'verifier'].indexOf(page) < 0) page = 'chants';
  var prev = state.song;
  state.song = null; state.paper = null;
  if (page === 'chant' && byId[parts[1]]) state.song = byId[parts[1]];
  if (page === 'chant' && state.nav !== 'favoris') state.nav = 'chants';
  else if (page !== 'chant') state.nav = page === 'verifier' ? 'reglages' : page;

  var body = document.body.classList;
  body.toggle('reading', !!state.song || page === 'reglages' || page === 'verifier');
  body.toggle('on-home', page === 'accueil');
  body.toggle('on-paper', page === 'carnet');
  document.querySelectorAll('[data-nav]').forEach(function (a) { if (a.dataset.nav === state.nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });

  if (state.song !== prev) { state.transpose = 0; state.forced = null; state.zoomed = false; }
  renderChips(); renderList();

  if (page === 'accueil') renderHome();
  else if (page === 'reglages') renderSettings();
  else if (page === 'verifier') renderCheck();
  else if (page === 'carnet') renderPaper(Math.min(PAGES, Math.max(1, Math.round(Number(parts[1])) || store.get('page', 1))));
  else {
    // Sur grand écran, on ouvre directement un chant plutôt qu'une page vide.
    if (!state.song && !phone()) { state.song = prev || byId[store.get('dernier', '')] || SONGS.filter(function (s) { return s.section !== 'Textes'; })[0]; renderList(); }
    if (state.song) {
      store.set('dernier', state.song.id);
      if (!player.playing && ytOf(state.song) && navigator.onLine) load(state.song, false);
      renderSong();
      var cur = list.querySelector('[aria-current]');
      if (cur && state.song !== prev && !phone()) cur.scrollIntoView({ block: 'nearest' });
    } else view.innerHTML = '';
  }
  if (state.song !== prev || page !== 'chant') view.scrollTop = 0;
  document.title = state.song ? state.song.title + ' · Carnet de chants' : 'Carnet de chants';
  renderPlayer();
  fit();   // le lecteur vient d'apparaître : la place disponible a changé
}

function go(hash, replace) {
  if (replace) { history.replaceState(history.state, '', hash); render(); } else location.hash = hash;
}

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-section],[data-mode],[data-act],[data-set],[data-filter],a[data-replace]');
  if (!el) return;
  var s = state.song, d = el.dataset;
  if (el.matches('a[data-replace]')) { e.preventDefault(); go(el.getAttribute('href'), true); return; }
  if (d.section !== undefined) { state.section = d.section; q.value = ''; renderChips(); renderList(); list.scrollTop = 0; return; }
  if (d.mode) { state.mode = prefs.mode = d.mode; state.forced = s.id; state.forcedMode = d.mode; store.set('reglages', prefs); renderSong(); return; }
  if (d.set) { prefs[d.set] = d.val; savePrefs(); renderSettings(); return; }
  if (d.filter) { checkFilter = d.filter; renderCheck(); return; }
  var line = el.closest('.check'), id = line && line.dataset.id;
  switch (d.act) {
    case 'fav':
      if (favs.has(s.id)) favs.delete(s.id); else favs.add(s.id);
      store.set('favoris', Array.from(favs)); el.setAttribute('aria-pressed', favs.has(s.id)); renderList(); break;
    case 'share': {
      var url = location.href.split('#')[0].split('?')[0] + '#/chant/' + s.id;
      if (navigator.share) navigator.share({ title: s.title, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Lien copié.'); });
      break;
    }
    case 'print': window.print(); break;
    case 'search': openSearch(); break;
    case 'zoom': state.zoomed = !state.zoomed; el.classList.toggle('zoomed', state.zoomed); break;
    case 'offline': downloadPages(el); break;
    case 'fit': prefs.fit = prefs.fit === false; savePrefs(); state.forced = s.id; state.forcedMode = 'paroles'; renderSong(); break;
    case 'smaller': case 'bigger':
      // A− / A+ : on part de la taille affichée et on quitte l'ajustement automatique.
      if (s && prefs.fit !== false) { var lyr = view.querySelector('.lyrics'); if (lyr) prefs.size = parseFloat(getComputedStyle(lyr).fontSize) / (phone() ? 18 : 19); }
      prefs.fit = false;
      prefs.size = Math.min(1.8, Math.max(0.8, Math.round(((prefs.size || 1) + (d.act === 'bigger' ? 0.1 : -0.1)) * 10) / 10)); savePrefs();
      if (s) renderSong(); else renderSettings(); break;
    case 'up': case 'down': state.transpose = Math.max(-11, Math.min(11, state.transpose + (d.act === 'up' ? 1 : -1))); state.forced = s.id; state.forcedMode = 'partition'; renderSong(); break;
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

q.addEventListener('input', function () {
  var b = document.body.classList;
  if (b.contains('on-home') && !phone()) go('#/chants');
  else if (phone() && (b.contains('reading') || b.contains('on-home') || b.contains('on-paper'))) openSearchKeeping();
  renderList(); list.scrollTop = 0;
});
q.addEventListener('keydown', function (e) {
  if (e.key === 'Enter') { var a = list.querySelector('.row'); if (a) { q.blur(); go(a.getAttribute('href')); } }
  if (e.key === 'Escape') { q.value = ''; renderList(); q.blur(); }
});
document.addEventListener('keydown', function (e) {
  if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.key === '/') { e.preventDefault(); q.focus(); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (state.paper || state.song) && (e.repeat || flow.list)) flowStep(e.key === 'ArrowLeft' ? -1 : 1);
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state.paper) {
    var to = state.paper + (e.key === 'ArrowLeft' ? -1 : 1);
    if (to >= 1 && to <= PAGES) go('#/carnet/' + to, true);
  }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state.song) {
    var n = neighbours(state.song)[e.key === 'ArrowLeft' ? 0 : 1];
    if (n) go('#/chant/' + n.id, true);
  }
});

// Glisser à gauche ou à droite change de page (hors partition, qui défile).
// Geste court ou lent : une page. Geste vif : plusieurs pages, selon la vitesse ; répéter le geste relance l'élan.
var touch = null;
view.addEventListener('touchstart', function (e) {
  touch = null;
  if (e.touches.length !== 1 || !(state.song || state.paper) || e.target.closest('.score,.sheet.zoomed,input,textarea,select')) return;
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
  var dir = dx > 0 ? -1 : 1, fast = speed > 1.6 || (t.flowing && speed > 0.6);
  if (!fast) { if (t.flowing) flowRun(dir); else { var f = flowItems(), x = f.list[f.at + dir]; if (x) go(state.paper ? '#/carnet/' + x : '#/chant/' + x.id, true); } return; }
  var steps = Math.min(25, Math.max(3, Math.round((speed - 1) * 6)));
  if (t.flowing && Math.sign(t.left) === dir) steps = Math.min(60, steps + Math.abs(t.left) + 5);
  flowRun(dir * steps);
});

var resizeTimer, wasPhone = phone(), lastWidth = window.innerWidth;
window.addEventListener('resize', function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function () {
    if (phone() !== wasPhone) { wasPhone = phone(); render(); }
    else if (window.innerWidth !== lastWidth && $('score') && state.song) drawScore(state.song);
    else fit();
    lastWidth = window.innerWidth;
  }, 150);
});

// Anciennes adresses : ?p=10 ou #page-10.
(function () {
  var p = Number(new URLSearchParams(location.search).get('p')) || Number((location.hash.match(/^#page-(\d+)/) || [])[1]);
  if (!p) return;
  var s = SONGS.filter(function (x) { return x.page >= p; })[0];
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
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
