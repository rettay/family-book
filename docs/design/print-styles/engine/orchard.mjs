import { gen, words, display, fullName, years } from './tree.mjs';
import { T, fitName, fit, options, block, headline, width } from './text.mjs';
export const ff = 'EB Garamond', maxGen = 6;
const INK = '#1f3b2c', BARK = '#5a4334', RUST = '#a4501c', LEAF = ['#2f6b46', '#4d8a57', '#7aa65a', '#245540'], f1 = v => v.toFixed(1), R = Math.PI / 180;
const rng = str => { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = (h >>> 0) % 2147483646 + 1; return () => (h = (h * 48271) % 2147483647) / 2147483647; };
// Leaf outlines, drawn from the stem at 0,0 along the x axis.
const SHAPES = {
  oval: l => `M0 0C${l * .25} ${-l * .36} ${l * .72} ${-l * .34} ${l} 0C${l * .72} ${l * .3} ${l * .25} ${l * .3} 0 0Z`,
  narrow: l => `M0 0C${l * .3} ${-l * .17} ${l * .8} ${-l * .15} ${l * 1.12} 0C${l * .8} ${l * .14} ${l * .3} ${l * .15} 0 0Z`,
  oak: l => { const u = [[.12, .1], [.2, .2], [.32, .12], [.44, .27], [.56, .15], [.7, .26], [.8, .13], [.95, .12]]; const q = (pts, d) => pts.map(([x, y], i) => { const [a, b] = pts[i - 1] || [d > 0 ? 1.04 : 0, 0]; return `Q${f1(l * (a + x) / 2)} ${f1(d * l * Math.max(b, y) * 1.15)} ${f1(l * x)} ${f1(d * l * y)}`; }).join(''); return `M0 0${q(u, -1)}Q${f1(l * 1.05)} 0 ${f1(l * .95)} ${f1(l * .12)}${q([...u].reverse().slice(1), 1)}Z`; },
};
export function leaf(x, y, a, l, c, out, shape = 'oval') {
  const d = SHAPES[shape](l), v = shape === 'narrow' ? l * 1.05 : l * .88;
  return `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(a)})"><path d="${d}" fill="${out ? '#fff' : c}" stroke="${out ? c : 'none'}" stroke-width="1.8"/>${out || shape === 'oak' ? '' : `<path d="M0 0C${l * .25} ${-l * (shape === 'narrow' ? .15 : .36)} ${l * .72} ${-l * (shape === 'narrow' ? .14 : .34)} ${l} 0Z" fill="#fff" opacity=".16"/>`}<path d="M${f1(l * .06)} 0L${f1(v)} 0" stroke="${out ? c : '#fff'}" stroke-width="1" opacity=".65"/></g>`;
}
// Fruit hang from 0,0 (the stalk end) and are about 100 units long at scale 1.
const shine = (x, y) => `<path d="M${x} ${y + 26}C${x - 4} ${y + 12} ${x} ${y + 4} ${x + 8} ${y - 4}" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".6"/>`;
const round = (rx, ry, c, d) => `<ellipse cx="0" cy="${ry}" rx="${rx}" ry="${ry}" fill="${c}"/><path d="M${rx * .25} ${ry * .02}A${rx} ${ry} 0 0 1 ${-rx * .5} ${ry * 1.86}A${rx * 1.25} ${ry * 1.2} 0 0 0 ${rx * .25} ${ry * .02}Z" fill="${d}" opacity=".0"/><path d="M${rx * .72} ${ry * .32}A${rx} ${ry} 0 0 1 ${-rx * .6} ${ry * 1.8}C${rx * .2} ${ry * 1.75} ${rx * .72} ${ry * 1.2} ${rx * .72} ${ry * .32}Z" fill="${d}" opacity=".6"/>`;
const calyx = c => `<path d="M-13 5L0 0L13 5L4 9L0 16L-4 9Z" fill="${c}"/>`;
export const FRUIT = {
  lemon: { leaf: 'oval', name: '#f2b61f', draw: () => `<path d="M0 0C34 6 42 34 40 58C38 82 20 98 6 108Q0 114 -6 108C-20 98 -40 82 -41 58C-42 32 -32 6 0 0Z" fill="#f2b61f"/><path d="M30 22C44 46 42 84 6 108Q0 114 -6 108C16 92 28 62 30 22Z" fill="#d98f12" opacity=".6"/>` + shine(-24, 34) },
  orange: { leaf: 'oval', name: '#ee8322', draw: () => round(45, 44, '#ee8322', '#c95f10') + calyx('#2f6b46') + shine(-26, 26) },
  apple: { leaf: 'oval', name: '#cf3b32', draw: () => `<path d="M0 10C14 -2 46 0 48 36C50 72 26 96 10 94C4 93 -4 93 -10 94C-26 96 -50 72 -48 36C-46 0 -14 -2 0 10Z" fill="#cf3b32"/><path d="M34 8C46 14 50 24 48 40C48 72 26 96 10 94C32 76 42 44 34 8Z" fill="#96211f" opacity=".6"/><path d="M0 12C0 4 2 -4 6 -10" stroke="${BARK}" stroke-width="5" fill="none" stroke-linecap="round"/>` + shine(-30, 26) },
  pear: { leaf: 'oval', name: '#b9b53b', draw: () => `<path d="M0 0C18 0 20 22 24 36C30 52 44 60 42 82C40 106 20 116 0 116C-20 116 -40 106 -42 82C-44 60 -30 52 -24 36C-20 22 -18 0 0 0Z" fill="#c3bd3e"/><path d="M14 8C22 30 28 56 26 74C24 98 12 112 0 116C22 116 40 106 42 82C44 60 30 52 24 36C21 24 20 14 14 8Z" fill="#8f8b22" opacity=".55"/>` + shine(-26, 64) },
  cherry: { leaf: 'oval', name: '#b3202e', pair: true, draw: () => `<path d="M0 -12C-6 20 -18 36 -26 50M0 -12C8 16 22 34 28 58" stroke="${BARK}" stroke-width="4" fill="none"/><circle cx="-28" cy="72" r="25" fill="#b3202e"/><circle cx="30" cy="80" r="25" fill="#b3202e"/><path d="M-10 58A25 25 0 0 1 -40 94A34 34 0 0 0 -10 58ZM48 66A25 25 0 0 1 18 102A34 34 0 0 0 48 66Z" fill="#7a0f1e" opacity=".65"/>` + `<g transform="translate(-22 44) scale(.6)">${shine(-28, 34)}</g><g transform="translate(36 52) scale(.6)">${shine(-28, 34)}</g>` },
  olive: { leaf: 'narrow', name: '#6d7a2c', draw: () => round(28, 42, '#6d7a2c', '#434d14') + shine(-14, 28) },
  plum: { leaf: 'oval', name: '#5b3a78', draw: () => round(38, 47, '#6a4389', '#3f2459') + `<path d="M4 2C16 30 14 62 2 92" stroke="#3f2459" stroke-width="3" fill="none" opacity=".5"/>` + shine(-22, 30) },
  acorn: { leaf: 'oak', name: '#a9702f', draw: () => `<path d="M-28 34H28C30 66 16 92 0 104C-16 92 -30 66 -28 34Z" fill="#b57a34"/><path d="M12 36H28C30 66 16 92 0 104C10 82 14 60 12 36Z" fill="#7d4f1c" opacity=".55"/><path d="M-36 36C-36 14 -18 6 0 6C18 6 36 14 36 36C24 42 -24 42 -36 36Z" fill="#6d5136"/><path d="M-26 30L-14 14M-10 36L8 10M8 38L24 16M26 30L12 14M10 36L-8 10M-8 38L-24 16" stroke="#4b3622" stroke-width="2.4" opacity=".7"/>` + shine(-14, 56) },
};
const fruitOf = (F, S, tr) => { const own = S?.k >= 0 && tr.slots[4 + S.k]?.person?.fruit; return FRUIT[own] ? own : FRUIT[F.fruit] ? F.fruit : 'apple'; };
const hang = (x, y, z, a, kind) => `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(a)}) scale(${z})">${FRUIT[kind].draw()}</g>`;

export function tree(F, tr, note) {
  const t = words(F), W = 2425, G = tr.depth, base = 1642, S = tr.slots, X = {}, Y = {}, room = {}, font = { ff: `${ff},${F.stack}`, w: 600 };
  const need = [0, 0, 300, 260, 200, 140, 70], w = {};
  const lf = n => { if (!S[n]) return 0; return w[n] = Math.max(lf(2 * n) + lf(2 * n + 1), need[gen(n)]); }; lf(1);
  (function put(n, a, b) { X[n] = (a + b) / 2; room[n] = b - a; const l = w[2 * n] || 0, r = w[2 * n + 1] || 0, tot = l + r; if (!tot) return; const m = a + (b - a) * l / tot; if (l) put(2 * n, a, m); if (r) put(2 * n + 1, m, b); })(1, 95, W - 95);
  // Centre each child between its parents so forks look grown, not slotted.
  for (let n = 2 ** (G - 1) - 1; n >= 2; n--) if (S[n]) { const k = [2 * n, 2 * n + 1].filter(m => S[m]).map(m => X[m]); if (k.length === 2) X[n] = (k[0] + k[1]) / 2; } X[1] = W / 2;
  const step = [0, 0, 240, 280, 275, 265, 240], sum = step.slice(2, G + 1).reduce((a, b) => a + b, 0), k = Math.min(2.1, (G === 6 ? 1300 : 1330) / sum), top = [0, base - 90], sag = [0, 0, 0, 60, 120, 165, 170];
  for (let g = 2; g <= G; g++) top[g] = top[g - 1] - step[g] * k;
  for (const s of tr.list) { const e = (X[s.n] - W / 2) / (W / 2); Y[s.n] = top[s.g] + (s.n > 1 ? e * e * sag[s.g] : 0); }
  const br = (x0, y0, x1, y1, w0, w1, wob) => {
    const c1 = [x0 + (x1 - x0) * .12, y0 - (y0 - y1) * .62], c2 = [x1 - (x1 - x0) * .1, y1 + (y0 - y1) * .5], B = t => { const u = 1 - t; return [u * u * u * x0 + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * x1, u * u * u * y0 + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * y1]; }, L = [], Q = [], C = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24, [x, y] = B(t), [a, b] = B(Math.min(1, t + .01)), [c, d] = B(Math.max(0, t - .01)), m = Math.hypot(a - c, b - d) || 1, nx = -(b - d) / m, ny = (a - c) / m, h = (w0 + (w1 - w0) * t) / 2 * (1 + .07 * Math.sin(t * 17 + wob)); L.push([x + nx * h, y + ny * h]); Q.unshift([x - nx * h, y - ny * h]); C.push([x, y, Math.atan2(a - c, -(b - d)) / R]); }
    return { d: 'M' + L.concat(Q).map(p => p.map(f1).join(' ')).join('L') + 'Z', C };
  };
  const wd = [0, 80, 58, 38, 24, 13, 7].map(v => v * Math.min(1.25, (6 / G) ** .4)), tw = wd[2] * .625, ty = base - 90; let wood = '', gaps = '', lv = '', fr = '', tx = '';
  wood += `<path d="M${W / 2 - 150} ${base + 62}C${W / 2 - 70} ${base + 36} ${W / 2 - 50} ${base - 40} ${W / 2 - tw} ${ty}L${W / 2 + tw} ${ty}C${W / 2 + 50} ${base - 40} ${W / 2 + 70} ${base + 36} ${W / 2 + 150} ${base + 62}C${W / 2 + 60} ${base + 40} ${W / 2 - 60} ${base + 40} ${W / 2 - 150} ${base + 62}Z" fill="${BARK}"/>`;
  for (const s of [...tr.list].sort((a, b) => b.g - a.g)) {
    if (s.n === 1) continue; const n = s.n, g = s.g, c = n >> 1, b = br(X[c], Y[c], X[n], Y[n], wd[g] * 1.25, wd[g] * .62, X[c]), real = s.state !== 'gap', mem = s.state === 'memory', r = rng(s.id ? s.id + n : 'gap' + n), kind = fruitOf(F, s, tr), shape = FRUIT[kind].leaf;
    if (real) wood += `<path d="${b.d}" fill="${BARK}"/>`; else gaps += `<path d="${b.d}" fill="#fff" stroke="${BARK}" stroke-width="1.6" stroke-dasharray="5 5"/>`;
    if (!real || g === 2 && G > 3) continue;
    const last = g === 6, len = Math.hypot(X[n] - X[c], Y[n] - Y[c]), m = Math.round(Math.min(30, (last ? 15 : 19) * Math.max(1, len / 290))), big = Math.min(1.35, (6 / G) ** .5), lo = last ? 5 : 6, span = last ? 18 : 12;
    for (let i = 0; i < m; i++) { const [x, y, a] = b.C[lo + Math.floor(r() * span)], sd = i % 2 ? 1 : -1; lv += leaf(x, y, a - 90 + sd * (28 + r() * 48), ((last ? 25 : 34) + r() * 18) * big, LEAF[Math.floor(r() * 4)], mem, shape); }
    if (g < 6 ? r() < .72 : r() < .16) { const [x, y] = b.C[last ? 9 : 14], d = n % 2 ? 1 : -1, /* outwards, so neighbours never collide in a fork */ z = (last ? .36 : g < 5 ? .52 : .42) * big, dy = FRUIT[kind].pair ? 24 : 32; fr += `<path d="M${f1(x)} ${f1(y)}q${d * 22} 4 ${d * 27} ${dy + 2}" stroke="${BARK}" stroke-width="3.5" fill="none"/>` + hang(x + d * 27, y + dy, z, d * -6, kind); }
  }
  const hh = { h: '#fff', hw: 9, a: 'middle', w: 600 }, zmax = [0, 46, 34, 30, 24, 20, 19].map((z, g) => g > 1 ? z * Math.min(1.35, (6 / G) ** .5) : z);
  for (const s of tr.list) {
    const real = s.state !== 'gap', p = s.person, parts = real ? (p.withheld ? [t.living] : display(p).length ? display(p) : [t.noname]) : [t.gap], mark = s.twice ? parts.map((q, i) => i === parts.length - 1 ? q + ' ‡' : q) : parts, yr = real ? years(p, t) : '', x = X[s.n], y = Y[s.n], f = real ? INK : RUST, slant = !real && !/\p{Script=Han}/u.test(t.gap), fo = { ...font, i: slant };
    if (s.n === 1) { const r = fitName([fullName(p) || parts[0]], '', h => h < 64 ? 1300 : 0, 46, 16, font, 1, note); if (r) tx += `<g data-label="1" transform="translate(${W / 2} ${base + 92})">${block(r, '', { ...hh, f })}</g>`; continue; }
    if (s.g === 6) {
      const reach = Math.min((y - 62) / Math.sin(62 * R), (W - 56 - x) / Math.cos(62 * R)) - 8, two = h => h <= 52 ? reach : 0;
      const r = fitName(mark, yr, two, zmax[6], 12, fo, 2, note); if (!r) continue; let yy = r.lines.length > 1 ? -8 : 0, o = '';
      r.lines.forEach((l, i) => { o += T(0, yy, l, { z: r.z, f, w: 600, i: slant }); yy += r.z * 1.02; }); if (yr && !r.dropped) o += T(0, yy - r.z * .06, yr, { z: r.z * .8, f }); tx += `<g data-label="${s.n}" transform="translate(${f1(x)} ${f1(y - 14)}) rotate(-62)">${o}</g>`; continue;
    }
    // Room is measured to the nearest neighbour, since centring moves people off the middle of their share.
    const same = tr.list.filter(q => q.g === s.g && q.n !== s.n).map(q => Math.abs(X[q.n] - x)), wide = Math.min(520, 2 * (x - 58), 2 * (W - 58 - x), ...same.map(d => d - 10));
    const r = fitName(mark, yr, h => h <= 150 ? wide : 0, zmax[s.g], 11, fo, 4, note); if (!r) continue;
    tx += `<g data-label="${s.n}" transform="translate(${f1(x)} ${f1(y + r.h / 2 - r.z * .8)})">${block(r, yr, { ...hh, f, i: slant })}</g>`;
  }
  return { svg: gaps + wood + lv + fr + tx, X, Y };
}
export function poster(F, tr, note) {
  const t = words(F), font = { ff: `${ff},${F.stack}`, w: 500 }, B = tree(F, tr, note), p = tr.slots[1].person, title = F.title || t.title(p.withheld ? t.living : p.given || fullName(p));
  // The title sits under the lowest limb on the left, so it can never meet a branch.
  const low = Math.max(...tr.list.filter(s => s.n > 1 && B.X[s.n] < 1000).map(s => B.Y[s.n]), 1180), ceil = Math.max(1330, low + 80), H = headline(title, { x: 95, y: ceil, w: 760, h: 1612 - ceil }, { ...font, z: 88, zmin: 26, f: INK, track: -.01, lead: 1, bottom: true, maxLines: 4 });
  if (H.cut) note(title, 'title cut short');
  let s = B.svg + `<g data-label="title">${H.svg}</g>`, x = 95; const y = 1662, has = st => tr.list.some(S => S.state === st), shape = FRUIT[fruitOf(F, null, tr)].leaf;
  const item = (icon, label) => { s += icon(x) + `<g data-label="key${label}">${T(x + 46, y + 6, label, { z: 17, f: INK })}</g>`; x += 46 + width(label, 17, font) + 40; };
  if (has('record')) item(x => leaf(x, y, 0, 36, LEAF[0], 0, shape), t.record); if (has('memory')) item(x => leaf(x, y, 0, 36, LEAF[0], 1, shape), t.memory);
  if (has('gap')) item(x => `<path d="M${x} ${y}h36" stroke="${BARK}" stroke-width="2.4" stroke-dasharray="5 5"/>`, t.gap);
  const foot = [tr.twice && t.twice, tr.earlier && t.earlier(tr.earlier), F.sample && t.sample].filter(Boolean);
  return s + `<g data-label="foot">${foot.map((l, i) => T(2330, 1740 - (foot.length - 1 - i) * 20, l, { z: 13.5, f: INK, a: 'end' })).join('')}</g>`;
}
export function branch(F, W, H, seed, kinds) {
  const r = rng(seed), k0 = kinds[0], shape = FRUIT[k0].leaf; let s = `<path d="M-20 120C180 150 330 250 480 330S760 520 920 560" stroke="${BARK}" stroke-width="20" fill="none" stroke-linecap="round"/><path d="M300 238C330 380 300 500 330 620M560 372C600 470 610 560 590 640M430 300C520 250 640 200 760 210" stroke="${BARK}" stroke-width="10" fill="none" stroke-linecap="round"/>`;
  const at = [[90, 135, -60], [150, 150, 50], [210, 175, -40], [250, 205, 95], [330, 250, -70], [390, 280, -30], [455, 310, -95], [520, 240, -50], [600, 215, -80], [600, 218, 40], [690, 208, -35], [755, 210, 20], [318, 380, 150], [312, 450, 20], [306, 520, 170], [620, 410, -20], [690, 460, -60], [760, 500, -25], [820, 530, -70], [600, 480, 20], [605, 560, 160], [60, 130, 70], [480, 335, 120], [840, 540, 60], [325, 600, 30]];
  at.forEach((l, i) => (s += leaf(l[0], l[1], l[2], 120 + r() * 55, LEAF[i % 4], 0, shape)));
  return s + hang(332, 606, 1.55, 6, k0) + hang(589, 626, 1.35, -5, kinds[1 % kinds.length]) + hang(182, 178, 1.2, 4, kinds[2 % kinds.length]) + hang(768, 208, 1.1, -5, kinds[3 % kinds.length]);
}
const kindsFor = (F, tr) => { const q = [4, 5, 6, 7].map(n => tr.slots[n]?.person?.fruit).filter(f => FRUIT[f]); return q.length ? q : [FRUIT[F.fruit] ? F.fruit : 'apple']; };
export function cover(F, tr, note) {
  const t = words(F), font = { ff: `${ff},${F.stack}`, w: 500 }, p = tr.slots[1].person, o = { ...font, f: INK, a: 'middle', lead: 1 };
  const H = headline(F.cover || F.title || t.title(p.withheld ? t.living : p.given || fullName(p)), { x: 437, y: 850, w: 740, h: 165 }, { ...o, z: 112, zmin: 26, track: -.01, maxLines: 3 }); if (H.cut) note(F.cover, 'cover title cut short');
  const sub = F.subtitle ? headline(F.subtitle, { x: 437, y: 850 + H.h + 14, w: 720, h: 62 }, { ...o, z: 32, zmin: 16, i: 1, lead: 1.15, maxLines: 2 }) : null;
  return branch(F, 875, 1125, 'cover', kindsFor(F, tr)) + `<g data-label="title">${H.svg}</g>` + (sub ? `<g data-label="sub">${sub.svg}</g>` : '');
}
export function art(F, tr, id) { const s = tr.list.find(q => q.id === id); return `<rect width="100%" height="100%" fill="#fff"/><g transform="translate(0 150)">${branch(F, 862, 1125, id, [fruitOf(F, s, tr)])}</g>`; }
export const page = () => ({ ff, ink: INK, h: { z: 90, w: 500, track: -.015, lead: .9 }, ask: '#e3ecd9', askInk: INK });
