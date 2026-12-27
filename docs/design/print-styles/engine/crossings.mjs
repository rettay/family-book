import { words, display, fullName, years, presumedLiving } from './tree.mjs';
import { T, headline, width, fitName } from './text.mjs';
import { place } from './place.mjs';
export const ff = 'Libre Franklin', titleFf = 'Libre Caslon Display', sans = true, weights = ['500', '600', '700'], maxGen = 5;
export const PALETTES = {
  ocean: { sea: '#1b6474', me: '#a5ead6', shelf: '#0f4a57', land: '#f3efe2', ink: '#12262b', c: ['#ff6a4d', '#ffd34e', '#ffffff', '#f7a8c4'], bar: ['#d9492e', '#c08a00', '#2b4c55', '#c4547d'], ask: '#d3e7e8' },
  chart: { sea: '#cfe0e3', me: '#2a2420', shelf: '#a9c6cc', land: '#fbf6e9', ink: '#2a2420', c: ['#b3392b', '#1f5f8b', '#a86b00', '#3f7042'], bar: ['#b3392b', '#1f5f8b', '#a86b00', '#3f7042'], ask: '#f1e8d2' },
  ember: { sea: '#5b2333', me: '#e3c8ff', shelf: '#431522', land: '#f6e7d8', ink: '#2b1118', c: ['#ffb454', '#ff8a7a', '#ffffff', '#9fd8cf'], bar: ['#c2700a', '#c4473a', '#5b2333', '#2f7f74'], ask: '#f6dfd3' },
};
const f1 = v => v.toFixed(1), pal = F => PALETTES[F.palette] || PALETTES.ocean, GREY = '#66757a', col = (list, k, other) => k < 0 ? other : list[k];
export const labels = tr => tr.list.filter(s => s.state !== 'gap').map(s => s.n);

// Map code and coastlines come from pinned, checksummed files. No place or name is ever sent anywhere.
const CDN = 'https://cdn.jsdelivr.net/npm/', script = (u, integrity) => new Promise((ok, no) => { const s = document.createElement('script'); Object.assign(s, { src: CDN + u, integrity, crossOrigin: 'anonymous', onload: ok, onerror: () => no(new Error('Could not load ' + u)) }); document.head.append(s); });
// A few specks in the detailed coastline are wound backwards, which d3 reads as "the whole world except this speck".
const clean = f => { const all = (f.features || [f]).flatMap(q => q.geometry.type === 'Polygon' ? [q.geometry.coordinates] : q.geometry.coordinates); return { type: 'MultiPolygon', coordinates: all.filter(c => d3.geoArea({ type: 'Polygon', coordinates: c }) < 2 * Math.PI) }; };
let libs; const land = {}, load = (k, u, integrity) => fetch(CDN + u, { integrity }).then(r => r.json()).then(w => (land[k] = clean(topojson.feature(w, w.objects.land))));
export const prepare = () => libs ||= Promise.all([script('d3@7.9.0/dist/d3.min.js', 'sha384-CjloA8y00+1SDAUkjs099PVfnY2KmDC2BZnws9kh8D/lX1s46w6EPhpXdqMfjK6i'), script('topojson-client@3.1.0/dist/topojson-client.min.js', 'sha384-Ukv1p/xTma6P4/2bY5KzWBw+ydSpXmhCMtyciIQVDJ1RmOxtCYNMF1uXT9T63H67')])
  .then(() => Promise.all([load('far', 'world-atlas@2.0.2/land-50m.json', 'sha384-c0VeCJd1wVbV5WQZNjf1hcMqPr9QXweEArnbdgS1k75TBNjta2M/NddyAulA/Glb'), load('near', 'world-atlas@2.0.2/land-10m.json', 'sha384-2jojLOcsCIFZRcihQbXw5aPCAgxrLm/4SKlmAwOCLM8k71xcoUOyZS5Piq2TkYAk')]));

// What may be drawn: known coordinates only, and nothing about a living person beyond moves the family entered.
export function journeys(F, tr, warn = () => {}, only) {
  const at = {}, lost = new Set(), spot = name => { const c = F.places?.[name]; if (c && Number.isFinite(c.lat) && Number.isFinite(c.lon) && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180) return (at[name] ||= { name, ll: [c.lon, c.lat], who: [], k: -1 }); lost.add(name); return null; };
  const slot = id => tr.list.find(s => s.id === id), moves = [], hidden = new Set();
  for (const m of F.moves || []) {
    const p = F.people[m.person]; if (!p || only && m.person !== only) continue;
    if (F.livingNames === false && presumedLiving(p, slot(m.person)?.g ?? 1)) { hidden.add(m.person); continue; }
    const a = spot(m.from), b = spot(m.to), k = slot(m.person)?.k ?? -1; if (!a || !b) continue;
    a.who.push([p.given || fullName(p), m.year].filter(Boolean).join(', ')); if (a.k < 0) a.k = k; b.end = true; moves.push({ a, b, k, memory: m.evidence === 'memory' });
  }
  for (const s of tr.list) if (s.person && !s.person.living && s.person.place && (!only || s.id === only)) { const q = spot(s.person.place); if (q && q.k < 0 && !q.end) q.k = s.k; }
  if (lost.size) warn('no coordinates, so not on the map', [...lost].join('; ')); if (hidden.size) warn('move left out because the person is or may be living', [...hidden].join('; '));
  return { at: Object.values(at), moves };
}
function waves(P, w, h, dim = 1) { let s = `<rect width="${w}" height="${h}" fill="${P.sea}"/>`; for (let y = 26, i = 0; y < h + 30; y += 34, i++) { let d = `M${-120 + (i % 2) * 60} ${y}`; for (let x = 0; x < w + 240; x += 120) d += 'q30 -22 60 0t60 0'; s += `<path d="${d}" fill="none" stroke="${P.land}" stroke-width="3" opacity="${(dim * (.12 + .3 * i * 34 / h)).toFixed(2)}"/>`; } return s; }

// How much of the view is water, measured on a thumbnail.
function seaShare(pr, w, h, shape = land.far) { const k = 120 / w, c = document.createElement('canvas'); c.width = 120; c.height = Math.round(h * k); const x = c.getContext('2d', { willReadFrequently: true }), t = pr.translate(), q = pr.clipExtent(); pr.clipExtent([[-20, -20], [w + 20, h + 20]]); x.scale(k, k); x.beginPath(); d3.geoPath(pr, x)(shape); x.fill(); pr.clipExtent(q); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] < 128; return n / (d.length / 4); }
export function map(F, tr, w, h, { warn, names = true, only, note, lw = 7, pad = [250, 180], z = 32 } = {}) {
  const P = pal(F), J = journeys(F, tr, warn, only), font = { ff: `${ff},${F.stack}`, w: 700 }; if (!J.at.length) return null;
  const pts = { type: 'MultiPoint', coordinates: J.at.map(p => p.ll) }, mid = d3.geoCentroid(pts), rad = Math.max(...J.at.map(p => d3.geoDistance(p.ll, mid))), box = [[pad[0], pad[1]], [w - pad[0], h - pad[1]]];
  const centre = pr => { const q = J.at.map(p => pr(p.ll)), X = q.map(p => p[0]), Y = q.map(p => p[1]), t = pr.translate(); return pr.translate([t[0] + w / 2 - (Math.min(...X) + Math.max(...X)) / 2, t[1] + h / 2 - (Math.min(...Y) + Math.max(...Y)) / 2]); };
  // Never closer than about 1,800 km across: beyond that the coastlines turn to polygons.
  const cap = w * 6371 / Math.max(900, 1800 * Math.min(1, w / 2425)); let pr = null, sea = 0;
  if (rad < 1.4) {
    pr = d3.geoAzimuthalEqualArea().rotate([-mid[0], -mid[1]]).clipAngle(120); if (rad < .001) pr.scale(cap).translate([w / 2, h / 2]); else pr.fitExtent(box, pts); if (pr.scale() > cap) pr.scale(cap); centre(pr);
    // An inland family gets a wider view, until enough coast shows to say where in the world this is.
    for (let i = 0; i < 14 && ((sea = seaShare(pr, w, h)) < .14 || sea > .93); i++) centre(pr.scale(pr.scale() * .84));
    const [x, y] = pr.translate(), far = Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(q => Math.hypot(q[0] - x, q[1] - y))); if (far > 1.45 * pr.scale()) pr = null;
  }
  if (!pr) { // Too wide for a globe view: a sailor's chart of the world, cut where the family has nothing.
    const L = J.at.map(p => p.ll[0]).sort((a, b) => a - b); let gap = -1, cut = 180; L.forEach((l, i) => { const n = i + 1 < L.length ? L[i + 1] : L[0] + 360; if (n - l > gap) { gap = n - l; cut = l + (n - l) / 2; } });
    pr = d3.geoMercator().rotate([-(cut + 180), 0]).fitExtent(box, pts); pr.scale(Math.max(pr.scale(), w / 2 / Math.PI)); centre(pr);
    const [x, y] = pr.translate(), top = 2.95 * pr.scale(), half = Math.PI * pr.scale(); pr.translate([Math.min(half, Math.max(w - half, x)), Math.min(top, Math.max(h - top * .82, y))]);
  }
  pr.clipExtent([[-20, -20], [w + 20, h + 20]]); const path = d3.geoPath(pr).digits(1), near = pr.scale() > w * 1.1, L = near ? land.near : land.far, step = near ? 2 : 10; sea = seaShare(pr, w, h, L);
  let s = `<rect data-sea="${sea.toFixed(3)}" width="${w}" height="${h}" fill="${P.sea}"/><path d="${path(d3.geoGraticule().step([step, step]).extent([[-180, -85.01], [180, 85.01]])())}" fill="none" stroke="${P.land}" opacity=".2" stroke-width="1.2"/><path d="${path(L)}" fill="none" stroke="${P.shelf}" stroke-width="14" stroke-linejoin="round" opacity=".5"/><path d="${path(L)}" fill="${P.land}"/>`;
  // Places closer together than their dots share one dot.
  const C = []; for (const p of J.at) { const [x, y] = pr(p.ll), c = C.find(c => Math.hypot(c.x - x, c.y - y) < lw * 4.6); if (c) { c.in.push(p); c.end ||= p.end; if (c.k < 0) c.k = p.k; } else C.push({ x, y, in: [p], end: p.end, k: p.k }); }
  const of = p => C.find(c => c.in.includes(p)), routes = []; for (const m of J.moves) { const a = of(m.a), b = of(m.b); if (a !== b && !routes.some(r => r.a === a && r.b === b)) routes.push({ ...m, a, b }); }
  const lines = [];
  for (const b of new Set(routes.map(r => r.b))) {
    const g = routes.filter(r => r.b === b).map(r => ({ ...r, t: Math.atan2(r.a.y - b.y, r.a.x - b.x) })).sort((p, q) => p.t - q.t);
    g.forEach((r, i) => {
      const dx = b.x - r.a.x, dy = b.y - r.a.y, bow = g.length === 1 ? (dx > 0 ? .16 : -.16) : (i / (g.length - 1) - .5) * .34, cx = (r.a.x + b.x) / 2 + dy * bow, cy = Math.min(h - 20, Math.max(20, (r.a.y + b.y) / 2 - dx * bow)), d = `M${f1(r.a.x)} ${f1(r.a.y)}Q${f1(cx)} ${f1(cy)} ${f1(b.x)} ${f1(b.y)}`;
      s += `<path d="${d}" fill="none" stroke="${P.sea}" stroke-width="${lw * 2.1}"/><path d="${d}" fill="none" stroke="${col(P.c, r.k, P.me)}" stroke-width="${lw}" stroke-linecap="${r.memory ? 'butt' : 'round'}"${r.memory ? ` stroke-dasharray="${lw * 2.4} ${lw * 1.3}"` : ''}/>`;
      let q = [r.a.x, r.a.y]; for (let j = 1; j <= 24; j++) { const t = j / 24, u = 1 - t, n = [u * u * r.a.x + 2 * u * t * cx + t * t * b.x, u * u * r.a.y + 2 * u * t * cy + t * t * b.y]; lines.push([q, n]); q = n; }
    });
  }
  for (const c of C) { const who = c.in.flatMap(p => p.who); c.big = c.end || who.length; c.r = c.end ? lw * 3.3 : c.big ? lw * 2.4 : lw * 1.5; s += `<circle data-dot="${c.in[0].name.replace(/[&<"]/g, '')}" cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.r)}" fill="${c.end ? '#fff' : col(P.c, c.k, P.me)}"/><circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.r * .62)}" fill="${P.ink}"/>`; }
  if (!names) return s;
  const items = C.sort((a, b) => !!b.end - !!a.end || !!b.big - !!a.big).map((c, i) => { const n = c.in.sort((a, b) => !!b.end - !!a.end || b.who.length - a.who.length).map(p => p.name), who = c.in.flatMap(p => p.who), few = who.length > 2 ? [...who.slice(0, 2), `+${who.length - 2}`] : who; return { id: 'place' + i, x: c.x, y: c.y, r: c.r, parts: [n.slice(0, 3).join(', ') + (n.length > 3 ? ` +${n.length - 3}` : '')], extra: few.join(' · '), z: c.end ? z * 1.15 : c.big ? z : z * .72, zmin: 11, lines: 2, font, optional: !c.big, dirs: ['E', 'W', 'S', 'N', 'SE', 'NE', 'SW', 'NW'], style: { f: P.ink, w: 700, h: P.land, hw: 9 } }; });
  return s + place(items, { box: [50, 50, w - 50, h - 14], lines, dots: C, note, drop: it => warn?.('no room to name on the map', it.parts[0]) });
}
const band = (x, y, w, h, s) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="hidden">${s}</svg>`;

// One row for each person. Rows for living people never show, or hint at, when they were born.
function lives(F, tr, P, x0, y0, x1, y1, note) {
  const t = words(F), font = { ff: `${ff},${F.stack}`, w: 600 }, yr = v => { const m = (v || '').match(/\d{4}/); return m ? +m[0] : null; }, seen = new Set(), rows = [];
  for (const s of tr.list) { if (s.state === 'gap' || seen.has(s.id)) continue; seen.add(s.id); const p = s.person, b = p.living ? null : yr(p.born), d = p.living ? null : yr(p.died); rows.push({ s, p, b, d, ns: tr.list.filter(q => q.id === s.id).map(q => q.n) }); }
  const dated = rows.filter(r => r.b || r.d).sort((a, b) => (a.b || a.d - 60) - (b.b || b.d - 60)), none = rows.filter(r => !r.b && !r.d && !r.p.living), alive = rows.filter(r => r.p.living).sort((a, b) => b.s.g - a.s.g || a.s.n - b.s.n), all = [...dated, ...none, ...alive];
  const rh = Math.min(54, (y1 - y0) / all.length), z = Math.min(24, rh * .8), bh = rh * .64, name = r => { const q = r.p.withheld ? [t.living] : display(r.p).length ? display(r.p) : [t.noname]; return q.every(x => /\p{Script=Han}/u.test(x)) ? q.join('') : q.join(' '); };
  for (const r of all) { const q = fitName([name(r)], '', () => 640, z, z * .8, font, 1, (a, b) => note(a, b)); r.name = q ? q.lines[0] : name(r); r.z = q ? q.z : z * .8; r.w = width(r.name, r.z, font); r.end = r.p.withheld ? '' : r.p.living ? t.living : years(r.p, t); r.ew = width(r.end, z * .88, { ...font, w: 500 }); }
  const Y = dated.flatMap(r => [r.b, r.d]).filter(Boolean), lo = Y.length ? Math.floor((Math.min(...Y) - 4) / 20) * 20 : 0, hi = Y.length ? Math.max(...Y, alive.length ? new Date().getFullYear() : 0) : 1;
  let a = x0 + 80, b = x1 - 60; const X = y => a + (y - lo) / (hi - lo) * (b - a);
  // Someone with one known date gets a short bar that fades into dashes on the unknown side.
  const from = r => r.b ? X(r.b) : r.d ? X(r.d) - 130 : a, to = r => r.d ? X(r.d) : r.b ? X(r.b) + 130 : b;
  for (let i = 0; i < 40; i++) { const over = Math.max(...all.map(r => x0 - (from(r) - 14 - r.w))), out = Math.max(...all.map(r => to(r) + 12 + r.ew - x1)); if (over < .5 && out < .5) break; a += Math.max(0, over); b -= Math.max(0, out); if (b - a < 300) break; }
  let s = ''; if (Y.length) for (let y = lo; y <= hi; y += hi - lo > 260 ? 40 : 20) s += `<path d="M${f1(X(y))} ${y0 - 12}V${f1(y0 + rh * dated.length)}" stroke="${P.ink}" opacity=".18"/><g data-label="year${y}">${T(X(y), y0 - 22, String(y), { z: 16, a: 'middle', f: P.ink })}</g>`;
  all.forEach((r, i) => {
    const y = y0 + i * rh + (rh - bh) / 2, c = col(P.bar, r.s.k, GREY), l = from(r), e = to(r), base = y + bh / 2, open = r.s.state === 'memory' || r.p.evidence === 'memory', pill = (u, v) => `<rect x="${f1(u)}" y="${f1(y)}" width="${f1(Math.max(bh, v - u))}" height="${f1(bh)}" rx="${f1(bh / 2)}" fill="${open ? '#fff' : c}" stroke="${c}" stroke-width="2"/>`, dash = (u, v) => `<path d="M${f1(u)} ${f1(base)}H${f1(v)}" stroke="${c}" stroke-width="2.4" stroke-dasharray="6 6"/>`;
    s += r.p.living ? `<path d="M${f1(l)} ${f1(base)}H${f1(e - bh)}" stroke="${c}" stroke-width="1.6" opacity=".45"/><circle cx="${f1(e - bh / 2)}" cy="${f1(base)}" r="${f1(bh / 2)}" fill="${c}"/>` : r.b && r.d ? pill(l, e) : r.b ? dash(l + bh, e) + pill(l, l + bh * 1.6) : r.d ? dash(l, e - bh) + pill(e - bh * 1.6, e) : dash(l, e);
    const mark = r.ns.length > 1 ? ' ‡' : ''; s += `<g data-label="row${r.s.n}" data-people="${r.ns}">${T(l - 14, base + r.z * .34, r.name + mark, { z: r.z, a: 'end', w: 600, f: P.ink })}${r.end ? T(e + 12, base + z * .3, r.end, { z: z * .88, f: P.ink }) : ''}</g>`;
  });
  return { s, rows: all };
}
export function poster(F, tr, note, warn) {
  const t = words(F), P = pal(F), font = { ff: `${ff},${F.stack}`, w: 500 }, tf = { ff: `${titleFf},${F.serif}`, w: 400, f: P.ink }, p = tr.slots[1].person, title = F.title || t.title(p.withheld ? t.living : p.given || fullName(p));
  // Few people need few rows, so the map takes the space instead.
  const n = new Set(tr.list.filter(s => s.id).map(s => s.id)).size, mh = Math.max(1100, Math.min(1270, 1825 - 170 - n * 54)), top = mh + 78, m = map(F, tr, 2425, mh, { warn, note }); if (!m) warn('map', 'no place with coordinates, so the poster has no map; another style may suit this family better');
  // Without a map the title fills the water.
  const H = m ? headline(title, { x: 95, y: top - 14, w: 560, h: 1825 - top - 210 }, { ...tf, z: 96, zmin: 26, lead: 1.02, maxLines: 6 }) : headline(title, { x: 180, y: mh * .3, w: 2000, h: mh * .5 }, { ...tf, f: P.land, z: 270, zmin: 60, lead: 1, maxLines: 3 }); if (H.cut) note(title, 'title cut short');
  const foot = [tr.twice && t.twice, tr.earlier && t.earlier(tr.earlier), F.sample && t.sample].filter(Boolean), chart = lives(F, tr, P, 720, top + 12, 2330, 1758, note);
  let key = '', y = 1758 - foot.length * 22 - 30; const st = new Set(chart.rows.map(r => r.p.evidence === 'memory' ? 'memory' : r.s.state)), gaps = tr.list.filter(s => s.state === 'gap').length;
  const item = (icon, l) => { key = icon(y) + `<g data-label="key${l}">${T(150, y + 6, l, { z: 17, f: P.ink })}</g>` + key; y -= 32; };
  if (gaps || chart.rows.some(r => !r.p.living && (!r.b || !r.d))) item(y => `<path d="M95 ${y}h40" stroke="${P.ink}" stroke-width="2.4" stroke-dasharray="6 6"/>`, t.gap + (gaps ? `: ${gaps}` : ''));
  if (st.has('memory')) item(y => `<rect x="96" y="${y - 7}" width="38" height="14" rx="7" fill="#fff" stroke="${P.bar[0]}" stroke-width="2"/>`, t.memory); if (st.has('record')) item(y => `<rect x="95" y="${y - 8}" width="40" height="16" rx="8" fill="${P.bar[0]}"/>`, t.record);
  return band(0, 0, 2425, mh, m || waves(P, 2425, mh, .35)) + `<g data-label="title" font-family="${tf.ff}">${H.svg}</g>` + chart.s + key + `<g data-label="foot">${foot.map((l, i) => T(95, 1758 - (foot.length - 1 - i) * 21, l, { z: 14, f: P.ink })).join('')}</g>`;
}
export function cover(F, tr, note, warn) {
  const t = words(F), P = pal(F), p = tr.slots[1].person, m = map(F, tr, 875, 790, { names: false, warn, pad: [120, 130], lw: 6 }), tf = { ff: `${titleFf},${F.serif}`, w: 400, f: P.ink, a: 'middle' };
  const put = y => { const H = headline(F.cover || F.title || t.title(p.withheld ? t.living : p.given || fullName(p)), { x: 437, y, w: 740, h: 165 }, { ...tf, z: 112, zmin: 26, lead: 1, maxLines: 3 }), sub = F.subtitle ? headline(F.subtitle, { x: 437, y: y + H.h + 18, w: 720, h: 62 }, { ff: `${ff},${F.stack}`, w: 500, f: P.ink, a: 'middle', z: 26, zmin: 16, lead: 1.2, maxLines: 2 }) : null; return { H, sub, h: H.h + (sub ? 18 + sub.h : 0) }; };
  const { H, sub } = put(790 + (335 - 12 - put(0).h) / 2); if (H.cut) note(F.cover, 'cover title cut short');
  return band(0, 0, 875, 790, m || waves(P, 875, 790)) + `<g data-label="title" font-family="${tf.ff}">${H.svg}</g>` + (sub ? `<g data-label="sub">${sub.svg}</g>` : '');
}
export const art = (F, tr, id, warn) => map(F, tr, 875, 1125, { only: id, warn, pad: [170, 260], z: 27 }) || waves(pal(F), 875, 1125);
export const page = F => ({ ff, ink: pal(F).ink, h: { ff: titleFf, z: 84, w: 400, track: 0, lead: .98 }, ask: pal(F).ask, askInk: pal(F).ink });
