import { gen, words, display, fullName, years } from './tree.mjs';
import { T, headline, width } from './text.mjs';
import { place, rect } from './place.mjs';
export const ff = 'Newsreader', maxGen = 9, NAMED = 6, weights = ['500', '600', 'italic 500', 'italic 600'];
export const PALETTES = {
  midnight: { bg: '#0d1433', soft: '#cdd6f5', c: ['#ffd27a', '#8fd0ff', '#ff9f9a', '#a9e6b8'], ask: '#dfe6fb' },
  dusk: { bg: '#2b1236', soft: '#ecd5ee', c: ['#ffc46b', '#ff9a8a', '#9fd3ff', '#e7b3ff'], ask: '#f3e2f4' },
  aurora: { bg: '#07262b', soft: '#cfe8e4', c: ['#7ff0c0', '#ffd98a', '#8fc7ff', '#ffa9c4'], ask: '#d8eeea' },
};
const R = Math.PI / 180, f1 = v => v.toFixed(1), pal = F => PALETTES[F.palette] || PALETTES.midnight;
export const bg = F => pal(F).bg;
export const labels = tr => tr.list.filter(s => s.g <= NAMED).map(s => s.n);
// Beyond the named generations only people we know of become stars.
const shown = tr => tr.list.filter(s => s.g <= NAMED || s.state !== 'gap');

function layout(tr, { cx, cy, r: rings, sx }) {
  const S = Object.fromEntries(shown(tr).map(s => [s.n, s])), base = Math.min(NAMED, tr.depth), w = {}, A = {};
  const lf = n => { if (!S[n]) return 0; return w[n] = Math.max(lf(2 * n) + lf(2 * n + 1), gen(n) <= base ? 1.9 * 2 ** (base - gen(n)) : .55); }; lf(1);
  (function put(n, a, b) { A[n] = (a + b) / 2; const l = w[2 * n] || 0, r = w[2 * n + 1] || 0; if (!(l + r)) return; const m = a + (b - a) * l / (l + r); if (l) put(2 * n, a, m); if (r) put(2 * n + 1, m, b); })(1, -180, 180);
  const pt = (r, a) => [cx + r * sx * Math.sin(a * R), cy - r * Math.cos(a * R)], pos = {}, path = {};
  for (const n in S) {
    const g = gen(+n); pos[n] = pt(rings[g - 1], A[n]); if (+n === 1) continue;
    const a = A[n >> 1], b = A[n], r0 = rings[g - 2], rm = r0 + (rings[g - 1] - r0) * (g === 7 ? .86 : .62), p = [pt(r0, a), pt(rm, a)], st = Math.max(2, Math.ceil(Math.abs(b - a) / 1.5));
    for (let i = 1; i <= st; i++) p.push(pt(rm, a + (b - a) * i / st)); p.push(pos[n]); path[n] = p;
  }
  return { S, pos, path };
}
const dust = (W, H, seed, n) => { let q = seed, s = ''; const r = () => (q = (q * 48271) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) s += `<circle cx="${f1(r() * W)}" cy="${f1(r() * H)}" r="${f1(.5 + r() * 1.5)}" fill="#fff" opacity="${(.12 + r() * .4).toFixed(2)}"/>`; return s; };
const colour = (P, s) => s.k < 0 ? '#fff' : P.c[s.k];
const size = (g, m) => [0, 26, 15, 13, 10, 8, 6.5, 3.6, 2.9, 2.4][g] * (g > NAMED ? 1 : m);
// Record: a full star on a solid line. Memory: an open star on a solid line. Not found: everything dashed.
function draw(P, L, m, lit = () => true) {
  let ln = '', st = '';
  for (const s of Object.values(L.S)) {
    const c = colour(P, s), [x, y] = L.pos[s.n], r = size(s.g, m), gap = s.state === 'gap', o = lit(s) ? 1 : .22;
    if (L.path[s.n]) ln += `<polyline points="${L.path[s.n].map(p => p.map(f1).join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="${f1([0, 0, 5, 4, 3.2, 2.5, 1.9, 1.4, 1.1, 1][s.g] * (s.g > NAMED ? 1 : m))}" opacity="${(s.g > NAMED ? .7 : .9) * o}" stroke-linejoin="round"${gap ? ' stroke-dasharray="6 7"' : ''}/>`;
    st += `<circle data-dot="${s.n}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${P.bg}"/>` + (s.state === 'record' ? `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${c}" opacity="${o}"/>` : `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r - .8)}" fill="none" stroke="${c}" stroke-width="${s.g > NAMED ? 1.6 : 2.4}" opacity="${o}"${gap ? ' stroke-dasharray="4 4"' : ''}/>`);
  }
  return ln + st;
}
const rings = (P, o) => o.r.slice(1).map(r => `<ellipse cx="${o.cx}" cy="${o.cy}" rx="${f1(r * o.sx)}" ry="${f1(r)}" fill="none" stroke="#fff" opacity=".1" stroke-width="1"/>`).join('');

// If someone is left without room for a name, pull the rings in and lay the sky out again.
export function poster(F, tr, note) {
  let r; for (const squeeze of [2.1, 1.7, 1.4, 1.1, .9]) { r = sky(F, tr, squeeze); if (!r.missing) break; }
  r.notes.forEach(n => note(...n)); return r.svg;
}
function sky(F, tr, squeeze) {
  const notes = [], note = (...n) => notes.push(n); let missing = 0;
  const t = words(F), P = pal(F), G = Math.max(...shown(tr).map(s => s.g)), font = { ff: `${ff},${F.stack}`, w: 500 }, m = Math.min(1.7, (6 / Math.min(6, G)) ** .75), Z = [0, 40, 30, 27, 20, 16.5, 15].map(z => z * m);
  const nameOf = s => { const p = s.person, q = s.state === 'gap' ? [t.gap] : p.withheld ? [t.living] : display(p).length ? display(p) : [t.noname]; return s.twice ? q.map((x, i) => i === q.length - 1 ? x + ' ‡' : x) : q; };
  // Rings: the sixth needs room for names pointing outwards, so long names pull every ring in a little.
  let r; if (G > 6) { const r7 = 836 - 56 * (G - 7), r6 = r7 * .775; r = [0, .221, .424, .622, .809, 1].map(v => v * r6); for (let g = 7; g <= G; g++) r.push(r7 + 56 * (g - 7)); }
  else { const long = G === 6 ? Math.min(260, Math.max(...tr.list.filter(s => s.g === 6).map(s => { const q = nameOf(s); return Math.max(width(q.join(' '), 15, font) / (q.length > 1 ? squeeze : 1), 80); }))) + 24 : 0, out = [0, 0, 0, 640, 730, 765, 850 - long][G]; r = Array.from({ length: G }, (_, i) => out * (i / (G - 1)) ** .95); }
  const o = { cx: 1212, cy: 912, r, sx: 1.34 }, L = layout(tr, o), dots = Object.values(L.S).map(s => ({ x: L.pos[s.n][0], y: L.pos[s.n][1], r: size(s.g, m) })), lines = Object.values(L.path).flatMap(p => p.slice(1).map((q, i) => [p[i], q]));
  // The largest title that touches no star and no line.
  const title = F.title || t.title(tr.slots[1].person.withheld ? t.living : tr.slots[1].person.given || fullName(tr.slots[1].person)), pts = lines.flat(); let H = null, W = 0;
  for (const w of [900, 760, 640, 540, 460, 390, 330]) { const q = headline(title, { x: 95, y: 92, w, h: 330 }, { ...font, z: 74, zmin: 24, f: '#fff', lead: 1.06, maxLines: 5, track: -.005 }); if (!q.cut && !pts.some(([x, y]) => x < 95 + w + 25 && y < 92 + q.h + 30) && (!H || q.z > H.z)) { H = q; W = w; } }
  if (!H) { W = 330; H = headline(title, { x: 95, y: 92, w: W, h: 200 }, { ...font, z: 40, zmin: 18, f: '#fff', lead: 1.06, maxLines: 6 }); if (H.cut) note(title, 'title cut short'); }
  const unnamed = new Set(tr.list.filter(s => s.g > NAMED && s.id).map(s => s.id)); tr.list.filter(s => s.g <= NAMED && s.id).forEach(s => unnamed.delete(s.id));
  const foot = [tr.twice && t.twice, unnamed.size + tr.earlier && t.earlier(unnamed.size + tr.earlier), F.sample && t.sample].filter(Boolean), fw = Math.max(0, ...foot.map(l => width(l, 15, font)));
  let key = '', x = 95; const y = 1722, has = st => Object.values(L.S).some(s => s.state === st), item = (icon, l) => { key += icon + `<g data-label="key${l}">${T(x + 42, y + 6, l, { z: 17, f: '#fff' })}</g>`; x += 42 + width(l, 17, font) + 38; };
  if (has('record')) item(`<circle cx="${x + 18}" cy="${y}" r="9" fill="${P.c[0]}"/>`, t.record);
  if (has('memory')) item(`<circle cx="${x + 18}" cy="${y}" r="8" fill="none" stroke="${P.c[0]}" stroke-width="2.4"/>`, t.memory);
  if (has('gap')) item(`<path d="M${x} ${y}h36" stroke="${P.c[0]}" stroke-width="2.4" stroke-dasharray="6 6"/>`, t.gap);
  const items = Object.values(L.S).filter(s => s.g <= NAMED).sort((a, b) => a.g - b.g).map(s => {
    const [px, py] = L.pos[s.n], gap = s.state === 'gap', slant = gap && !/\p{Script=Han}/u.test(t.gap), low = py > o.cy || s.g <= 2, angle = Math.atan2(py - o.cy, px - o.cx) / R, side = px > o.cx ? ['E', 'W'] : ['W', 'E'];
    return { id: s.n, x: px, y: py, r: size(s.g, m), parts: s.n === 1 ? [fullName(s.person) || nameOf(s)[0]] : nameOf(s), extra: gap ? '' : years(s.person, t), z: Z[s.g], zmin: 12, font: { ...font, i: slant, w: s.n === 1 ? 600 : 500 }, angle, dirs: s.g === 6 ? ['radial', ...side, low ? 'S' : 'N'] : [...(low ? ['S', 'N'] : ['N', 'S']), ...side, 'SE', 'SW', 'NE', 'NW', 'radial'], style: { f: gap ? colour(P, s) : '#fff', f2: colour(P, s), w: s.n === 1 ? 600 : 500, i: slant, h: P.bg, hw: 9 } };
  });
  const names = place(items, { box: [56, 56, 2369, 1769], blocked: [rect(80, 80, W + 30, H.h + 30), rect(80, y - 24, x - 80, 48), rect(2330 - fw - 14, 1742 - foot.length * 22, fw + 30, foot.length * 22 + 16)], lines, dots, note, miss: () => missing++ });
  const svg = dust(2425, 1825, 5, 460) + rings(P, o) + draw(P, L, m) + names + `<g data-label="title">${H.svg}</g>` + key + `<g data-label="foot">${foot.map((l, i) => T(2330, 1728 - (foot.length - 1 - i) * 21, l, { z: 15, f: P.soft, a: 'end' })).join('')}</g>`;
  return { svg, missing, notes };
}
const plain = (tr, R0) => { const G = Math.max(...shown(tr).map(s => s.g)); return Array.from({ length: G }, (_, i) => R0 * (i / (G - 1)) ** .85); };
export function cover(F, tr, note) {
  const t = words(F), P = pal(F), font = { ff: `${ff},${F.stack}`, w: 500, f: '#fff', a: 'middle' }, p = tr.slots[1].person;
  const H = headline(F.cover || F.title || t.title(p.withheld ? t.living : p.given || fullName(p)), { x: 437, y: 72, w: 740, h: 215 }, { ...font, z: 110, zmin: 30, lead: .98, track: -.01, maxLines: 4 }); if (H.cut) note(F.cover, 'cover title cut short');
  const sub = F.subtitle ? headline(F.subtitle, { x: 437, y: 72 + H.h + 20, w: 700, h: 70 }, { ...font, f: P.soft, z: 28, zmin: 16, lead: 1.2, maxLines: 2 }) : null, top = 72 + H.h + (sub ? 20 + sub.h : 0) + 50;
  const o = { cx: 437, cy: top + 500, r: plain(tr, 500), sx: 1 };
  return dust(875, 1125, 9, 260) + rings(P, o) + draw(P, layout(tr, o), 1.15) + `<g data-label="title">${H.svg}</g>` + (sub ? `<g data-label="sub">${sub.svg}</g>` : '');
}
// The person's own constellation, with everyone else faint around it.
export function art(F, tr, id) {
  const P = pal(F), me = shown(tr).find(s => s.id === id), o = { cx: 0, cy: 0, r: plain(tr, 1000), sx: 1 }, L = layout(tr, o), under = n => { while (n > (me?.n || 1)) n >>= 1; return n === (me?.n || 1); };
  const mine = Object.values(L.S).filter(s => under(s.n)), q = [...mine.map(s => L.pos[s.n]), ...(me && me.n > 1 ? [L.pos[me.n >> 1]] : [])], xs = q.map(p => p[0]), ys = q.map(p => p[1]), bx = (Math.min(...xs) + Math.max(...xs)) / 2, by = (Math.min(...ys) + Math.max(...ys)) / 2;
  const k = Math.min(1.6, 640 / (Math.max(...xs) - Math.min(...xs) || 1), 860 / (Math.max(...ys) - Math.min(...ys) || 1));
  const [x, y] = L.pos[me?.n || 1], big = size(me?.g || 1, 1.6);
  return `<rect width="100%" height="100%" fill="${P.bg}"/>` + dust(875, 1125, 21, 280) + `<g transform="translate(437 562) scale(${k.toFixed(3)}) translate(${f1(-bx)} ${f1(-by)})">${rings(P, o)}${draw(P, L, 1.6, s => under(s.n) || s.n === (me?.n || 1) >> 1)}<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(big + 12)}" fill="none" stroke="#fff" stroke-width="2" opacity=".55"/></g>`;
}
export const page = F => ({ ff, ink: pal(F).bg, h: { z: 82, w: 500, track: -.02, lead: .95 }, ask: pal(F).ask, askInk: pal(F).bg });
