import { gen, words, display, fullName, years } from './tree.mjs';
import { T, esc, fitName, fit, options, block, headline, width } from './text.mjs';
export const ff = 'Archivo', maxGen = 7;
export const PALETTES = { bold: ['#e4432d', '#2447c5', '#f0ae14', '#14785a'], coast: ['#d8573c', '#17607a', '#e6b450', '#5b4b8a'], garden: ['#b8385a', '#3c6e47', '#e08e2b', '#3b5ba9'] };
const INK = '#15171c', R = Math.PI / 180, f1 = v => v.toFixed(1), pol = (cx, cy, r, a) => [cx + r * Math.sin(a * R), cy - r * Math.cos(a * R)];
const wedge = (cx, cy, r0, r1, a0, a1) => { const p = (r, a) => pol(cx, cy, r, a).map(f1).join(' '), l = a1 - a0 > 180 ? 1 : 0; return `M${p(r0, a0)}L${p(r1, a0)}A${r1} ${r1} 0 ${l} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 ${l} 0 ${p(r0, a0)}Z`; };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const lum = c => hex(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const readable = bg => contrast('#ffffff', bg) >= 4.5 ? '#ffffff' : INK;
const deep = c => { let t = 0; while (contrast(mix(c, '#000000', t), '#ffffff') < 4.5) t += .04; return mix(c, '#000000', t); };

// Hatching as real lines. An SVG pattern would be printed as a low-resolution picture.
let uid = 0;
const hatch = (d, x, y, rad, c) => {
  const id = `c${++uid}`, q = Math.SQRT1_2, mid = (x + y) * q, u = (y - x) * q; let l = '';
  for (let m = Math.ceil((mid - rad) / 9) * 9; m <= mid + rad; m += 9) { const p = v => `${f1((m - v) * q)} ${f1((m + v) * q)}`; l += `M${p(u - rad)}L${p(u + rad)}`; }
  return `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="#fff"/><g clip-path="url(#${id})"><path d="${l}" stroke="${c}" stroke-width="4.6" fill="none"/></g>`;
};
export function fan(tr, t, pal, cx, cy, r0, r1, { names = true, only = null, note = () => {} } = {}) {
  const G = tr.depth, weight = [0, 0, .85, .85, .95, 1.05, 1.15, 1.3], tot = weight.slice(2, G + 1).reduce((a, b) => a + b), ring = [0, r0];
  for (let g = 2; g <= G; g++) ring[g] = ring[g - 1] + (r1 - r0) * weight[g] / tot;
  let s = '', txt = '';
  const grow = (6 / G) ** .7, zmax = [0, 0, 32, 30, 23.5, 18, 15.5, 14].map(z => z * grow);
  const cell = (S, a0, a1) => {
    const g = S.g, i0 = ring[g - 1], i1 = ring[g], real = S.state !== 'gap', mem = S.state === 'memory', k = S.k, c = k < 0 ? INK : pal[k];
    const faded = only && !only.has(S.n), base = k < 0 ? INK : mix(c, '#ffffff', Math.min(.62, (g - 3) * .125 + (S.n % 2) * .05)), bg = faded ? '#e9e8e4' : base;
    const shape = wedge(cx, cy, i0, i1, a0, a1), lined = mem && !faded;
    if (lined) { const [x, y] = pol(cx, cy, (i0 + i1) / 2, (a0 + a1) / 2), far = Math.max(...[[i0, a0], [i1, a0], [i0, a1], [i1, a1]].map(([r, a]) => { const [p, q] = pol(cx, cy, r, a); return Math.hypot(p - x, q - y); }), (i1 - i0) / 2); s += hatch(shape, x, y, far + 6, c); }
    s += real ? `<path d="${shape}" fill="${lined ? 'none' : bg}" stroke="#fff" stroke-width="4"/>` : `<path d="${wedge(cx, cy, i0 + 4, i1 - 4, a0 + 230 / i0 * .9, a1 - 230 / i0 * .9)}" fill="#fff" stroke="${faded ? '#cfcdc6' : c}" stroke-width="2.4" stroke-dasharray="7 6"/>`;
    if (!names) return;
    const am = (a0 + a1) / 2, rm = (i0 + i1) / 2, half = Math.min(89, (a1 - a0) / 2) * R, pad = 9, col = !real ? deep(c) : mem ? INK : readable(bg), halo = mem ? { h: '#fff', hw: 7 } : {};
    const parts = real ? (S.person.withheld ? [t.living] : display(S.person).length ? display(S.person) : [t.noname]) : [t.gap], mark = S.twice ? parts.map((p, i) => i === parts.length - 1 ? p + ' ‡' : p) : parts, yr = real ? years(S.person, t) : '';
    const across = h => { const lo = rm - h / 2, hi = rm + h / 2; if (lo < i0 + pad || hi > i1 - pad) return 0; return Math.min(2 * lo * Math.tan(half) - 2 * pad, 2 * Math.sqrt(Math.max(0, (i1 - pad) ** 2 - hi ** 2))); };
    const along = h => { const near = (h / 2 + pad * .55) / Math.tan(half), lo = Math.max(i0 + pad, near); return Math.max(0, 2 * Math.min(i1 - pad - rm, rm - lo)); };
    const font = { ff: `${ff},${pal.stack}`, w: 700 }, zmin = 9.8, quiet = () => {};
    const A = half > 4 * R ? fitName(mark, yr, across, zmax[g], zmin, font, 4, quiet) : null, B = fitName(mark, yr, along, zmax[g], zmin, font, 4, quiet);
    // Prefer text that follows the ring; turn it along the radius only when that is clearly larger or keeps the full name.
    const whole = r => r && !r.dropped && r.lines.join(' ').replace(/[\s-]/g, '') === mark.join(' ').replace(/[\s-]/g, ''), rad = !A || (whole(B) && !whole(A)) || (whole(B) === whole(A) && B && B.z > A.z * (g > 5 ? 1.02 : 1.35)), r = rad ? B : A;
    if (!r) { note(parts.join(' '), null); return; } if (!whole(r)) note(mark.join(' '), r.lines.join(' '));
    const [x, y] = pol(cx, cy, rm, am), rot = rad ? (am < 0 ? am + 90 : am - 90) : am;
    txt += `<g data-label="${S.n}" data-cell="${[cx, cy, i0, i1, a0, a1].map(f1)}" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)})">${block(r, yr, { a: 'middle', f: col, w: 700, ...halo })}</g>`;
  };
  (function lay(n, a0, a1) {
    if (n > 1) cell(tr.slots[n], a0, a1); if (gen(n) >= G) return;
    const l = tr.slots[2 * n], r = tr.slots[2 * n + 1], m = (a0 + a1) / 2; // a parent marked "not to be searched" gives its space to the other
    if (l) lay(2 * n, a0, r ? m : a1); if (r) lay(2 * n + 1, l ? m : a0, a1);
  })(1, -90, 90);
  if (names) {
    const S = tr.slots[1], parts = S.person.withheld ? [t.living] : display(S.person).length ? display(S.person) : [t.noname];
    const r = fitName(parts, '', h => h > r0 - 18 ? 0 : 2 * Math.sqrt(Math.max(0, (r0 - 10) ** 2 - (h + 6) ** 2)), 46 * grow, 11, { ff: `${ff},${pal.stack}`, w: 800 }, 4, note);
    if (r) txt += `<g data-label="1" transform="translate(${cx} ${f1(cy - r.h / 2 - 4)})">${block(r, '', { a: 'middle', f: INK, w: 800 })}</g>`;
  }
  return s + txt;
}

export function poster(F, tr, note) {
  const t = words(F), pal = PALETTES[F.palette] || PALETTES.bold; pal.stack = F.stack; const root = tr.slots[1].person;
  const title = F.title || t.title(root.withheld ? t.living : root.given || fullName(root)), font = { ff: `${ff},${F.stack}`, w: 800 };
  const H = headline(title, { x: 98, y: 118, w: 1440, h: 285 }, { ...font, z: 150, zmin: 40, f: INK, track: -.03, maxLines: 3 }); if (H.cut) note(title, 'title cut short');
  let s = fan(tr, t, pal, 1212, 1665, 128 * (6 / tr.depth) ** .5, 1115, { note }) + `<g data-label="title">${H.svg}</g>`, row = 0;
  for (let i = 0; i < 4; i++) {
    const S = tr.slots[4 + i]; if (!S) continue; const y = 118 + row++ * 66, p = S.person, nm = S.state === 'gap' ? t.gap : p.withheld ? t.living : fullName(p) || t.noname, f = { ff: font.ff, w: 700 };
    const r = fit([[nm]], '', () => 620, 23, 12, f) || { z: 12, w: 620, lines: [nm] }, place = S.state === 'gap' || p.withheld ? '' : p.region || p.place || '', pf = { ff: font.ff, w: 500 };
    s += (S.state === 'gap' ? `<rect x="1641" y="${y + 1}" width="42" height="42" fill="#fff" stroke="${pal[i]}" stroke-width="2.4" stroke-dasharray="7 6"/>` : `<rect x="1640" y="${y}" width="44" height="44" fill="${pal[i]}"/>`) + `<g data-label="who${i}">${T(1702, y + 30, r.lines[0], { z: r.z, w: 700, f: INK })}</g>`;
    if (place) { const w = width(place, 20, pf), free = 600 - r.w; if (w <= free) s += `<g data-label="place${i}">${T(2327, y + 29, place, { z: 20, a: 'end', f: INK })}</g>`; }
  }
  const has = st => tr.list.some(S => S.state === st), c = pal[1]; let x = 98; const y = 470;
  const item = (icon, label) => { s += icon(x) + `<g data-label="key${label}">${T(x + 44, y + 6, label, { z: 16, f: INK })}</g>`; x += 44 + width(label, 16, { ff: font.ff, w: 500 }) + 48; };
  if (has('record')) item(x => `<rect x="${x}" y="${y - 15}" width="32" height="30" fill="${c}"/>`, t.record);
  if (has('memory')) item(x => hatch(`M${x} ${y - 15}h32v30h-32Z`, x + 16, y, 24, c), t.memory);
  if (has('gap')) item(x => `<rect x="${x + 1}" y="${y - 14}" width="30" height="28" fill="#fff" stroke="${c}" stroke-width="2.4" stroke-dasharray="6 5"/>`, t.gap);
  const foot = [tr.twice && t.twice, tr.earlier && t.earlier(tr.earlier), F.sample && t.sample].filter(Boolean);
  return s + `<g data-label="foot">${foot.map((l, i) => T(98, 1737 - (foot.length - 1 - i) * 0, l, { z: 12.5, f: INK })).map((l, i) => i ? l.replace(/x="98.0"/, `x="${(98 + foot.slice(0, i).reduce((a, q) => a + width(q, 12.5, { ff: font.ff, w: 500 }) + 40, 0)).toFixed(1)}"`) : l).join('')}</g>`;
}
export function cover(F, tr, note) {
  const t = words(F), pal = PALETTES[F.palette] || PALETTES.bold; pal.stack = F.stack; const font = { ff: `${ff},${F.stack}`, w: 800 }, p = tr.slots[1].person;
  const H = headline(F.cover || F.title || t.title(p.withheld ? t.living : p.given || fullName(p)), { x: 62, y: 62, w: 750, h: 235 }, { ...font, z: 135, zmin: 30, f: INK, track: -.03, maxLines: 4 }); if (H.cut) note(F.cover, 'cover title cut short');
  const sub = F.subtitle ? headline(F.subtitle, { x: 64, y: 62 + H.h + 22, w: 740, h: 70 }, { ff: font.ff, w: 500, z: 27, zmin: 16, f: INK, lead: 1.2, maxLines: 2 }) : null, top = 62 + H.h + (sub ? 22 + sub.h : 0) + 46;
  // Sparse outer rings look broken without names, so the cover stops at the last ring that is at least half known.
  let g = 3; while (g < tr.depth && tr.list.filter(S => S.g === g + 1 && S.state !== 'gap').length >= 2 ** g / 2) g++;
  return fan({ ...tr, depth: g }, t, pal, 437, 1125, 130, Math.max(560, 1125 - top), { names: false }) + `<g data-label="title">${H.svg}</g>` + (sub ? `<g data-label="sub">${sub.svg}</g>` : '');
}
// Art for a person with no photograph: their own place in the family, everyone else faded.
export function art(F, tr, id) {
  const t = words(F), pal = PALETTES[F.palette] || PALETTES.bold; pal.stack = F.stack; const S = tr.list.find(s => s.id === id), only = new Set();
  if (S) for (const q of tr.list) { let n = q.n; while (n > S.n) n >>= 1; if (n === S.n || (q.n > 1 && gen(S.n) > gen(q.n) && S.n >> (gen(S.n) - gen(q.n)) === q.n)) only.add(q.n); }
  const k = S && S.k >= 0 ? S.k : S?.n === 3 ? 2 : 1; const cx = k < 2 ? 880 : -5;
  return fan(tr, t, pal, cx, 1125, 210, 1420, { names: false, only: S && S.n > 1 ? only : null });
}
export const page = F => { const pal = PALETTES[F.palette] || PALETTES.bold; return { ff, ink: INK, h: { z: 72, w: 800, track: -.03, lead: .94 }, ask: pal[2], askInk: readable(pal[2]) }; };
