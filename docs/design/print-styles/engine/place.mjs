// Finds room for names beside their dots. Nothing may cover another name or a dot; crossing a line is allowed but avoided.
import { options, width, block } from './text.mjs';
const R = Math.PI / 180, LEAD = 1.14;
const quad = (x, y, w, h, rot = 0) => { const c = Math.cos(rot * R), s = Math.sin(rot * R); return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]); };
export const rect = (x, y, w, h) => quad(x + w / 2, y + h / 2, w, h);
const axes = p => [[p[1][0] - p[0][0], p[1][1] - p[0][1]], [p[3][0] - p[0][0], p[3][1] - p[0][1]]];
export const hit = (a, b) => [...axes(a), ...(b.length > 2 ? axes(b) : [[b[0][1] - b[1][1], b[1][0] - b[0][0]]])].every(([x, y]) => { let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const [p, q] of a) { const v = p * x + q * y; a0 = Math.min(a0, v); a1 = Math.max(a1, v); } for (const [p, q] of b) { const v = p * x + q * y; b0 = Math.min(b0, v); b1 = Math.max(b1, v); } return a1 > b0 && b1 > a0; });
const near = (a, b, r) => Math.abs(a.x - b.x) < a.r + b.r + r && Math.abs(a.y - b.y) < a.r + b.r + r;
const wrapQ = q => { const x = (q[0][0] + q.at(-1 - (q.length > 2))[0]) / 2, y = (q[0][1] + q.at(-1 - (q.length > 2))[1]) / 2; return { q, x, y, r: Math.max(...q.map(p => Math.hypot(p[0] - x, p[1] - y))) }; };
const DIR = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0], SE: [.75, .75], NE: [.75, -.75], SW: [-.75, .75], NW: [-.75, -.75] };

// items: { id, x, y, r, parts, extra, z, zmin, font, dirs: ['S', 'radial', ...], angle, optional, style }
// box: [x0, y0, x1, y1]; blocked: quads; lines: [[x, y], [x, y]] pairs.
export function place(items, { box, blocked = [], lines = [], dots = [], note, drop, miss }) {
  const segs = lines.map(wrapQ), spots = dots.map(d => wrapQ(rect(d.x - d.r - 2, d.y - d.r - 2, 2 * d.r + 4, 2 * d.r + 4)));
  const tryAll = (k, last) => {
    const taken = blocked.map(wrapQ), out = [];
    for (const it of items) {
      let best = null; const first = s => s.split(' ')[0];
      const sets = [it.parts, ...(last ? [it.parts.map((p, i) => i ? p : first(p)), it.parts.map(first)] : [])];
      for (const parts of sets) {
        const opts = options(parts, it.font, it.lines || 4);
        for (let z = it.z * k; z >= Math.max(it.zmin, it.z * k * (last ? .5 : .82)) - .01 && !best; z *= .94) for (const L of opts) {
          const h = (L.length + (it.extra ? .92 : 0)) * z * LEAD, w = Math.max(...L.map(l => width(l, z, it.font)), it.extra ? width(it.extra, z * .82, { ...it.font, w: 500, i: 0 }) : 0);
          it.dirs.forEach((d, i) => {
            let cx, cy, rot = 0, a = 'middle', ox = 0; const gap = it.r + (it.gap ?? 8);
            if (d === 'radial') { const c = Math.cos(it.angle * R), s = Math.sin(it.angle * R), flip = c < 0; cx = it.x + c * (gap + w / 2); cy = it.y + s * (gap + w / 2); rot = flip ? it.angle + 180 : it.angle; a = flip ? 'end' : 'start'; ox = flip ? w / 2 : -w / 2; }
            else { const [dx, dy] = DIR[d]; cx = it.x + dx * gap + Math.sign(dx) * w / 2; cy = it.y + dy * gap + Math.sign(dy) * (Math.abs(dx) === .75 ? h * .4 : h / 2); if (dx) { a = dx > 0 ? 'start' : 'end'; ox = dx > 0 ? -w / 2 : w / 2; } }
            const q = quad(cx, cy, w + 6, h + 2, rot); if (q.some(([x, y]) => x < box[0] || y < box[1] || x > box[2] || y > box[3])) return;
            const me = wrapQ(q); if (taken.some(t => near(me, t, 0) && hit(q, t.q)) || spots.some(t => near(me, t, 0) && hit(q, t.q))) return;
            const score = segs.reduce((n, t) => n + (near(me, t, 0) && hit(q, t.q) ? 1.2 : 0), 0) + i * .7 + (L.length - 1) * .5 + Math.max(0, w / z - 9) * .35 + (1 - z / it.z) * 6;
            if (!best || score < best.score) best = { score, me, it, r: { z, lines: L, h, w }, cx, cy, rot, a, ox, short: parts !== it.parts };
          });
        }
        if (best) break;
      }
      if (best) { taken.push(best.me); out.push(best); } else if (it.optional && last) drop?.(it); else if (!last) return null; else miss?.(it);
    }
    return out;
  };
  let got = null; for (let k = 1; k > .6 && !got; k *= .93) got = tryAll(k, false); got ||= tryAll(.62, true);
  return got.map(b => { if (b.short) note?.(b.it.parts.join(' '), b.r.lines.join(' ')); return `<g data-label="${b.it.id}" transform="translate(${b.cx.toFixed(1)} ${b.cy.toFixed(1)})${b.rot ? ` rotate(${b.rot.toFixed(1)})` : ''}">${block(b.r, b.it.extra, { ...b.it.style, a: b.a, x: b.ox })}</g>`; }).join('');
}
