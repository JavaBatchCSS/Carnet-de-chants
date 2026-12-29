/* Repère ce qui est déjà chanté sous les notes (le 1er couplet, le refrain) pour ne pas le réécrire en dessous.
   entrée : la partition (paroles dans « w: ») et les paroles du carnet. */
const bare = (t) => t.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[^a-z]/g, '');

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

/* Renvoie { inScore: [blocs déjà chantés sous les notes], verse: n° du couplet noté } */
function stack(abc, html) {
  const blocks = blocksOf(html), rows = abc.split('\n'), wl = [];
  rows.forEach((l, i) => { if (/^w:/.test(l) && !/^w:/.test(rows[i - 1] || '')) wl.push({ i, t: tokens(l) }); });
  const S = []; wl.forEach((w, a) => w.t.forEach((t, b) => { if (t.s) S.push({ ...t, a, b, k: bare(t.s) }); }));
  const res = { inScore: [], verse: 0 };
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
  if (has(first)) res.verse = vs.indexOf(first) + 1;
  return res;
}
module.exports = { stack, blocksOf };

if (require.main === module) {
  const C = require('vm').runInNewContext(require('fs').readFileSync(__dirname + '/../data/carnet-data.js', 'utf8') + ';window.CARNET', { window: {} });
  for (const s of C.songs.filter((x) => x.score && x.score.abc && (!process.argv[2] || x.id.startsWith(process.argv[2])))) {
    const r = stack(s.score.abc, s.html), B = blocksOf(s.html);
    console.log(s.id.slice(0, 26).padEnd(27), 'couplet noté', r.verse || '-', '| sous les notes :', r.inScore.map((i) => B[i].kind[0] + i).join(' ') || 'rien');
  }
}
