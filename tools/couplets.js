/* Place les autres couplets sous les notes, vers par vers, quand le nombre de syllabes tombe juste.
   entrée : la partition (paroles du 1er couplet dans « w: ») et les paroles du carnet ; rien n'est deviné :
   un couplet dont un vers ne tombe pas juste reste en texte sous la partition. */
const bare = (t) => t.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[^a-z]/g, '');

/* ---- Découpage d'un mot en syllabes chantées ---- */
const V = 'aeiouyàâäéèêëîïôöûüùœæ';
const isV = (c) => c && V.includes(c);
const PAIR = /^(bl|br|ch|cl|cr|dr|fl|fr|gl|gr|gn|ph|pl|pr|th|tr|vr|qu|gu)$/;
const NUCLEI = ['eoi', 'eaux', 'eau', 'oeu', 'œu', 'aie', 'aoû', 'oui', 'uei', 'eui', 'au', 'ai', 'aî', 'ei', 'eî', 'eu', 'eû', 'ou', 'oû', 'où', 'oi', 'oî', 'oy', 'ay', 'ey', 'uy', 'ui', 'œ'];
// Renvoie [{ s, opt }] : opt = coût pour ne pas chanter cette syllabe (e muet, diérèse), sinon infini.
function cut(word) {
  const w = word.toLowerCase(), nuc = [];
  for (let i = 0; i < w.length;) {
    if (!isV(w[i])) { i++; continue; }
    if (w[i] === 'e' && w[i - 1] === 'j' && w[i + 1] === 'a') { i++; continue; }
    if (w[i] === 'u' && w[i - 1] === 'q') { i++; continue; }
    if (w[i] === 'u' && /[qg]/.test(w[i - 1] || '') && isV(w[i + 1]) && !(w[i - 1] === 'g' && i + 1 === w.length - 1 && /^[^aeiouy]*$/.test(w.slice(0, i - 1)))) { i++; continue; }
    if (w[i] === 'e' && w[i - 1] === 'g' && /[aoâ]/.test(w[i + 1] || '')) { i++; continue; }
    if (/^pays/.test(w.slice(i - 1))) { nuc.push({ from: i, to: i + 1 }, { from: i + 1, to: i + 2 }); i += 2; continue; }   // pa-ys
    const n = NUCLEI.find((x) => w.startsWith(x, i)) || w[i];
    nuc.push({ from: i, to: i + n.length }); i += n.length;
  }
  if (!nuc.length) return null;
  const last = nuc[nuc.length - 1], tail = w.slice(last.from).replace(/[^a-zà-ÿœæ]+$/, '');   // « encore. » : la ponctuation ne compte pas
  const mute = nuc.length > 1 && /^(e|es|ent)$/.test(tail) ? tail : null;
  const cuts = [];
  for (let k = 1; k < nuc.length; k++) {
    const a = nuc[k - 1].to, c = w.slice(a, nuc[k].from).replace(/[’']/g, "'");
    let at = a;
    const k2 = c.replace(/'+$/, '');                     // « jusqu'au » : jus-qu'au
    if (!c.length && /y$/.test(w.slice(nuc[k - 1].from, a))) at = a - 1;   // jo-yeux
    else if (k2.length > 1) at = PAIR.test(k2.slice(-2)) ? a + k2.length - 2 : a + k2.length - 1;
    cuts.push(at);
  }
  return nuc.map((n, k) => {
    const s = word.slice(k ? cuts[k - 1] : 0, k < cuts.length ? cuts[k] : word.length);
    let drop = Infinity, glue = 1;                      // glue : la syllabe retirée se colle à la précédente
    const prev = nuc[k - 1], v = w.slice(n.from, n.to), touch = prev && prev.to === n.from;
    if (k === nuc.length - 1 && mute) drop = touch ? 0 : 0.6;
    else if (touch && /^(i|ï|y|u|ou|o)$/.test(w.slice(prev.from, prev.to))) drop = 0;      // pas-sion, vieux, Dieu : une seule syllabe d'ordinaire
    else if (v === 'e' && k && isV(w[n.to + 1]) && !isV(w[n.to])) drop = 0.8;             // maint(e)nant
    return { s, drop, mute: !!(k === nuc.length - 1 && mute), touch, tail: k === nuc.length - 1 ? mute : null };
  });
}
const vowelStart = (w) => /^[aeiouyàâäéèêëîïôöûüùœæh]/i.test(w || '');

/* Fait tenir un vers dans n notes. fem : le vers modèle finit par une syllabe muette. Renvoie la liste des syllabes, ou null. */
function fit(line, n, fem) {
  const words = line.replace(/[«»"“”()]/g, ' ').replace(/\s+([!?:;,.…]+)/g, '$1').replace(/-/g, '- ').split(/\s+/).filter((w) => /[a-zà-ÿœ]/i.test(w));
  if (/\d|\.\.\.\s*$|…\s*$/.test(line) || !words.length) return null;
  const units = [];                                     // { s, hy, costs: [chantée, non chantée] }
  words.forEach((w, i) => {
    const hyphen = /-$/.test(w), clean = w.replace(/-$/, ''), syl = cut(clean), end = i === words.length - 1;
    if (!syl) { units.push({ s: clean, glueNext: true }); return; }
    syl.forEach((x, k) => {
      const lastS = k === syl.length - 1;
      let sung = 0, not = x.drop;
      if (x.touch && not === 0 && !x.mute) sung = 0.5;                                    // diérèse
      if (x.mute && end) { sung = x.touch ? (fem ? 0.2 : 1) : fem ? 0 : 1; not = fem ? 1 : 0; }
      else if (x.mute && x.touch) { sung = 1; not = 0; }
      else if (x.mute && x.tail === 'e' && /e$/i.test(clean) && vowelStart(words[i + 1])) { sung = /^h/i.test(words[i + 1]) ? 0.3 : 2; not = 0; }
      units.push({ s: x.s, first: !k, hy: !lastS || hyphen, end: lastS, sung, not });
    });
  });
  // un mot sans voyelle (« p' », « m' ») se colle au suivant
  for (let i = units.length - 1; i >= 0; i--) if (units[i].glueNext) { if (units[i + 1]) { units[i + 1].s = units[i].s + ' ' + units[i + 1].s; units.splice(i, 1); } else return null; }
  const m = units.length, D = Array.from({ length: m + 1 }, () => new Array(n + 2).fill(Infinity)), B = {};
  D[0][0] = 0;
  for (let i = 0; i < m; i++) for (let j = 0; j <= n; j++) {
    if (D[i][j] === Infinity) continue;
    const a = D[i][j] + units[i].sung, b = D[i][j] + units[i].not;
    if (j < n && a < D[i + 1][j + 1]) { D[i + 1][j + 1] = a; B[i + 1 + ',' + (j + 1)] = 1; }
    if (i && b < D[i + 1][j]) { D[i + 1][j] = b; B[i + 1 + ',' + j] = 0; }
  }
  let hold = 0, cost = D[m][n];
  if (fem && D[m][n - 1] + 0.2 < cost && !(units[m - 1].not === 1)) { hold = 1; cost = D[m][n - 1] + 0.2; }   // rime masculine sur une finale muette : note tenue
  if (cost > 2) return null;
  const out = []; let j = n - hold;
  const take = []; for (let i = m; i > 0; i--) { const t = B[i + ',' + j]; take.unshift(t); if (t) j--; }
  units.forEach((u, i) => { if (take[i]) out.push({ s: u.s, hy: u.hy }); else { const p = out[out.length - 1]; p.s += (u.first ? ' ' : '') + u.s; p.hy = u.hy; } });
  if (hold) out.push(null);
  return out;
}

/* ---- Partition ---- */
const tokens = (w) => {
  const out = [];
  for (const t of w.replace(/^w:\s*/, '').replace(/\\-/g, '\u0001').split(/\s+/)) for (const p of t.match(/\*|_|\||[^-*_|]+-?|-/g) || []) {
    if (p === '-') { if (out.length) out[out.length - 1].hy = true; continue; }
    out.push(/^[*_|]$/.test(p) ? { mark: p } : { s: p.replace(/-$/, ''), hy: /-$/.test(p) });
  }
  return out;
};
function dist(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; }
  return p[b.length];
}
// Distance entre un vers et le passage le plus ressemblant de la partition.
function near(p, t) {
  let q = new Array(t.length + 1).fill(0);
  for (let i = 1; i <= p.length; i++) { const r = [i]; for (let j = 1; j <= t.length; j++) r[j] = Math.min(q[j] + 1, r[j - 1] + 1, q[j - 1] + (p[i - 1] !== t[j - 1])); q = r; }
  return Math.min(...q);
}
const strip = (h) => h.replace(/<[^>]*>/g, '').replace(/\b31\b/, 'trente et un').replace(/\bXVI\b/, 'seize').replace(/&amp;/g, '&').replace(/&[a-z]+;/g, ' ').replace(/\((bis|ter|x\s*\d|\d\s*x|\d\s*fois)\)/gi, ' ').replace(/\bbis\b/gi, ' ').trim();

function blocksOf(html) {
  const out = [], re = /<div class="(verse|refrain)(?: [^"]*)?">/g; let m;
  while ((m = re.exec(html))) {
    let depth = 1, i = re.lastIndex; const r2 = /<\/?div[^>]*>/g; r2.lastIndex = i; let t;
    while (depth && (t = r2.exec(html))) { depth += t[0][1] === '/' ? -1 : 1; i = t.index; }
    const inner = html.slice(re.lastIndex, i).replace(/<span class="verse-number">.*?<\/span>|<div class="refrain-label">.*?<\/div>/g, '');
    out.push({ kind: m[1], lines: inner.split(/<br\s*\/?>/).map(strip).filter((l) => bare(l) && !/^\(.*\)\W*$/.test(l)) });
  }
  return out;
}

/* Le carnet ne coupe pas toujours les vers au même endroit : on recolle des vers voisins pour en avoir autant que le modèle. */
function regroup(lines, n, mine, place) {
  if (lines.length === n) return lines;
  if (lines.length < n) return null;
  const go = (i, k) => {
    if (k === n) return i === lines.length ? [] : null;
    for (let j = i + 1; j <= lines.length - (n - k - 1); j++) {
      const t = lines.slice(i, j).join(' '), all = mine.filter((s) => s.k === k);
      if (!all.every((s) => place(s, t))) continue;
      const r = go(j, k + 1); if (r) return [t, ...r];
    }
    return null;
  };
  return go(0, 0);
}

/* Renvoie { abc, abcAll, verses: [n° des couplets empilés], inScore: [blocs déjà sur la partition], inAll: [...] } */
function stack(abc, html) {
  const blocks = blocksOf(html), rows = abc.split('\n'), wl = [];
  rows.forEach((l, i) => { if (/^w:/.test(l) && !/^w:/.test(rows[i - 1] || '')) wl.push({ i, t: tokens(l) }); });
  const S = []; wl.forEach((w, a) => w.t.forEach((t, b) => { if (t.s) S.push({ ...t, a, b, k: bare(t.s) }); }));
  const res = { verses: [], inScore: [], inAll: [] };
  if (!S.length || !blocks.length) return res;
  const vs = blocks.map((b, i) => ({ ...b, i })).filter((b) => b.kind === 'verse' && b.lines.length), refs = blocks.map((b, i) => ({ ...b, i })).filter((b) => b.kind === 'refrain');
  /* Découpe la suite de syllabes de la partition en vers du carnet (programmation dynamique) :
     un vers peut être répété, un passage absent du carnet est sauté. */
  const segment = (first) => {
    const pool = [], n = S.length;
    [first, ...refs.slice(0, 1)].filter(Boolean).forEach((b) => b.lines.forEach((l, k) => pool.push({ b, k, t: bare(l) })));
    const F = Array.from({ length: n + 1 }, () => new Map()); F[0].set(-1, { c: 0 });
    for (let p = 0; p < n; p++) {
      if (!F[p].size) continue;
      let min = null; for (const [li, e] of F[p]) if (!min || e.c < min.e.c) min = { li, e };
      const put = (q, li, c, from) => { const o = F[q].get(li); if (!o || c < o.c) F[q].set(li, { c, from }); };
      put(p + 1, min.li, min.e.c + S[p].k.length + 0.3, { p, li: min.li, skip: true });
      pool.forEach((L, li) => {
        let str = '', pre = null;
        for (const [pl, e] of F[p]) { const c = e.c + (li === pl + 1 ? 0 : li === pl ? 0.4 : 0.8); if (!pre || c < pre.c) pre = { c, pl }; }
        for (let j = p; j < n; j++) {
          str += S[j].k; if (str.length > L.t.length * 1.4 + 1) break; if (str.length < L.t.length * 0.65) continue;
          const d = dist(str, L.t); if (d <= Math.max(L.t.length, 4) * 0.34) put(j + 1, li, pre.c + d, { p, li: pre.pl, L });
        }
      });
    }
    let end = null; for (const [li, e] of F[n]) if (!end || e.c < end.c) end = { li, ...e };
    const seg = []; let q = n, e = end;
    while (e && e.from) { const f = e.from; if (f.L) seg.unshift({ from: f.p, to: q, b: f.L.b, k: f.L.k }); q = f.p; e = F[q].get(f.li); }
    return seg;
  };
  let first = null, seg = [];
  const has = (b) => b && b.lines.every((_, k) => seg.some((s) => s.b === b && s.k === k));
  for (const v of vs.slice(0, 4)) { seg = segment(v); if (has(v)) { first = v; break; } }   // le couplet noté n'est pas toujours le premier du carnet
  if (!first) { first = vs[0]; seg = first ? segment(first) : []; }
  const same = (b) => blocks.map((x, i) => [x, i]).filter(([x]) => x.kind === b.kind && dist(bare(x.lines.join('')), bare(b.lines.join(''))) <= bare(b.lines.join('')).length * 0.06).map(([, i]) => i);
  if (has(first)) res.inScore.push(...same(first));
  if (refs[0] && has(refs[0])) res.inScore.push(...same(refs[0]));
  // Tout autre bloc déjà chanté sous les notes ne doit pas être répété en texte.
  const sung = S.map((t) => t.k).join('');
  const share = (b, tol) => b.lines.filter((l) => { const p = bare(l); return /…|\.\.\./.test(l) ? false : near(p, sung) <= p.length * tol; }).length / b.lines.length;
  blocks.forEach((b, i) => {
    if (!b.lines.length || res.inScore.includes(i)) return;
    if (share(b, 0.15) === 1 || (b === blocks.find((x) => x.kind === b.kind && x.lines.length) && share(b, 0.3) >= 0.8)) res.inScore.push(...same(b).filter((x) => !res.inScore.includes(x)));
  });
  res.inAll = res.inScore.slice();
  if (!has(first)) { res.why = '1er couplet non reconnu'; return res; }
  const mine = seg.filter((s) => s.b === first), extra = [];
  const place = (s, line) => {
    const slots = S.slice(s.from, s.to), end = slots[slots.length - 1];
    const lw = first.lines[s.k].replace(/[^\wà-ÿœ’']+$/i, '').split(/[\s-]+/).pop(), c = cut(lw);
    const fem = !!(c && c[c.length - 1].mute && bare(end.s).length <= 5 && /e(s|nt)?$/.test(bare(end.s)) && slots.length > 1 && slots[slots.length - 2].hy);
    return fit(line, slots.length, fem);
  };
  for (const v of vs.slice(vs.indexOf(first) + 1)) {
    if (res.inScore.includes(v.i)) continue;
    const vl = regroup(v.lines, first.lines.length, mine, (s, l) => place(s, l));
    if (!vl) { res.why = `${first.lines.length} vers contre ${v.lines.length} : ${first.lines.join(' / ')} || ${v.lines.join(' / ')}`; break; }    // on n'empile que des couplets qui se suivent
    const put = {}; let ok = true;
    for (const s of mine) {
      const slots = S.slice(s.from, s.to);
      const f = place(s, vl[s.k]);
      if (!f) { ok = false; res.why = (res.why || '') + ` ${vs.indexOf(v) + 1}:« ${vl[s.k]} »/${slots.length}`; break; }
      slots.forEach((t, x) => { put[t.a + ',' + t.b] = f[x]; });
    }
    if (!ok) break;
    extra.push({ v, put });
  }
  // Tout ou rien : on n'empile que si tous les couplets y tiennent, pour ne pas mêler couplets sous les notes et couplets à part.
  const done = [...res.inScore, ...extra.map(({ v }) => v.i)];
  if (!extra.length || vs.some((v) => !done.includes(v.i))) return res;
  const out = rows.slice();
  wl.forEach((w, a) => {
    const lines = extra.map(({ put }) => 'w: ' + w.t.map((t, b) => {
      if (t.mark) return t.mark; const x = put[a + ',' + b];
      return x ? x.s.trim().replace(/\s+/g, '~').replace(/[*_|]/g, '') + (x.hy ? '-' : '') : '*';
    }).join(' ').replace(/- (?=[^*_|])/g, '-'));
    if (mine.some((s) => S.slice(s.from, s.to).some((t) => t.a === a))) out[w.i] = out[w.i] + '\n' + lines.join('\n');
  });
  res.abcAll = out.join('\n'); res.verses = [vs.indexOf(first) + 1, ...extra.map(({ v }) => vs.findIndex((x) => x.i === v.i) + 1)];
  res.inAll = [...res.inScore, ...extra.map(({ v }) => v.i)];
  return res;
}
module.exports = { stack, fit, cut, blocksOf };

if (require.main === module) {
  global.window = {}; const C = require('vm').runInNewContext(require('fs').readFileSync(__dirname + '/../data/carnet-data.js', 'utf8') + ';typeof CARNET!=="undefined"?CARNET:window.CARNET', { window: {} });
  let a = 0, b = 0;
  for (const s of C.songs.filter((x) => x.score && x.score.abc && (!process.argv[2] || x.id.startsWith(process.argv[2])))) {
    const r = stack(s.score.abc.split('\u0000')[0], s.html), n = blocksOf(s.html).filter((x) => x.kind === 'verse').length; a++; if (r.verses.length) b++;
    console.log(s.id.slice(0, 26).padEnd(27), n, 'couplets, empilés', r.verses.join(',') || '-', '| sur la partition', r.inScore.length, '| ', (r.why || '').slice(0, 420));
    if (process.argv[2]) console.log(r.abcAll || '');
  }
  console.log(b, '/', a);
}
