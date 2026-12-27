// Text that measures itself. Sizes are in units of 1/100 inch, so 10 units = 7.2 pt.
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ctx = document.createElement('canvas').getContext('2d'), cache = new Map();
export function width(s, z, font) { // font: {ff, w, i}
  const key = `${font.i ? 'italic ' : ''}${font.w || 500} 100px ${font.ff}`, k = key + s;
  if (!cache.has(k)) { ctx.font = key; const m = ctx.measureText(s); cache.set(k, Math.max(m.width, m.actualBoundingBoxRight + m.actualBoundingBoxLeft)); }
  return cache.get(k) * z / 100;
}
// Every sensible way to break words into `n` lines, best balance first.
function wrap(words, n, font) {
  if (words.length < n) return null; let best = null, bw = 1e9;
  const go = (i, left, acc) => { if (left === 1) { const L = [...acc, words.slice(i).join(' ')], w = Math.max(...L.map(l => width(l, 100, font))); if (w < bw) { bw = w; best = L; } return; } for (let j = i + 1; j <= words.length - left + 1; j++) go(j, left - 1, [...acc, words.slice(i, j).join(' ')]); };
  go(0, n, []); return best;
}
const HAN = /[\p{Script=Han}]/u;
export function options(parts, font, maxLines = 4) {
  const joined = parts.every(p => HAN.test(p)) ? parts.join('') : parts.join(' '), out = [[joined]];
  if (parts.length === 2) out.push(parts);
  const w = joined.split(' ').flatMap(x => x.length > 14 && x.includes('-') ? x.split(/(?<=-)/) : [x]);
  // A split hyphenated name must not gain a space when its halves share a line.
  for (let n = 2; n <= maxLines; n++) { const L = wrap(w, n, font); if (L) out.push(L.map(l => l.replace(/- /g, '-'))); }
  return out;
}
// Largest size at which some line break fits. room(h) gives the width available to a block of height h.
export function fit(opts, extra, room, zmax, zmin, font, lead = 1.14) {
  for (let z = zmax; z >= zmin; z *= .965) for (const L of opts) {
    const h = (L.length + (extra ? .92 : 0)) * z * lead, w = Math.max(...L.map(l => width(l, z, font)), extra ? width(extra, z * .82, { ...font, w: 500, i: 0 }) : 0);
    if (w <= room(h)) return { z, lines: L, h, w };
  }
  return null;
}
// Names that will not fit even at the smallest size are shortened, and reported.
export function fitName(parts, extra, room, zmax, zmin, font, maxLines, note) {
  let r = fit(options(parts, font, maxLines), extra, room, zmax, zmin, font); if (r) return r;
  const first = s => s.split(' ')[0], tries = [parts.map((p, i) => i ? p : first(p)), parts.map(first), [first(parts[0])[0] + '.', ...parts.slice(1).map(first)]];
  for (const t of tries) { r = fit(options(t, font, maxLines), extra, room, zmax, zmin, font); if (r) { note(parts.join(' '), r.lines.join(' ')); return r; } }
  for (const t of tries) { r = fit(options(t, font, maxLines), '', room, zmax, zmin, font); if (r) { note(parts.join(' '), r.lines.join(' ') + ' (years dropped)'); return { ...r, dropped: true }; } }
  note(parts.join(' '), null); return null;
}
// White outlines are drawn as copies of the word, not as a stroke: stroked text becomes Type 3 fonts, which some printers refuse.
const RING = [...Array.from({ length: 14 }, (_, i) => [i / 14, 1]), ...Array.from({ length: 6 }, (_, i) => [i / 6, .5])].map(([a, r]) => [Math.cos(a * 2 * Math.PI) * r, Math.sin(a * 2 * Math.PI) * r]);
export const halo = (x, y, s, o) => o.h ? `<g class="halo" aria-hidden="true">${RING.map(([a, b]) => T(x + a * (o.hw || 6) / 2, y + b * (o.hw || 6) / 2, s, { ...o, f: o.h })).join('')}</g>` : '';
export const T = (x, y, s, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${(o.z || 14).toFixed(2)}" text-anchor="${o.a || 'start'}" fill="${o.f || '#111'}" font-weight="${o.w || 500}"${o.i ? ' font-style="italic"' : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${esc(s)}</text>`;
// A centred block: name lines plus an optional years line. y is the block's middle.
export function block(r, extra, o) {
  const lead = 1.14, n = r.lines.length, z = r.z; let y = -r.h / 2 + z * .86, s = '', back = '';
  for (const l of r.lines) { s += T(o.x || 0, y, l, { ...o, z }); back += halo(o.x || 0, y, l, { ...o, z }); y += z * lead; }
  if (extra && !r.dropped) { const q = { ...o, z: z * .82, w: 500, i: 0, f: o.f2 || o.f }; s += T(o.x || 0, y - z * .06, extra, q); back += halo(o.x || 0, y - z * .06, extra, q); }
  return back + s;
}
// A headline in a box: returns svg and the height it used.
export function headline(text, box, o) {
  const f = { ff: o.ff, w: o.w }, lines = Array.isArray(text) ? [text] : null, parts = [text];
  const r = fit(lines || options(parts, f, o.maxLines || 3), '', h => h <= box.h ? box.w : 0, o.z, o.zmin || 30, f, o.lead || .95) || fit(options([text.split(' ').slice(0, 5).join(' ') + '…'], f, 3), '', h => h <= box.h ? box.w : 0, o.z, 16, f, .95);
  const step = r.z * (o.lead || .95), top = o.bottom ? box.y + box.h - r.lines.length * step : box.y;
  return { svg: r.lines.map((l, i) => T(box.x, top + r.z * .8 + i * step, l, { ...o, z: r.z, ls: o.track ? (r.z * o.track).toFixed(2) : 0 })).join(''), h: r.lines.length * step, z: r.z, cut: r.lines.join(' ').endsWith('…') };
}
