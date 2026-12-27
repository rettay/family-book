import { buildTree, words, fullName, presumedLiving } from './tree.mjs';
import { esc, width, fit, options } from './text.mjs';
import * as quarters from './quarters.mjs';
import * as orchard from './orchard.mjs';
import * as night from './night.mjs';
import * as crossings from './crossings.mjs';
export const STYLES = { quarters, orchard, night, crossings };
const SIZE = { poster: [24.25, 18.25], cover: [8.75, 11.25], story: [8.75, 11.25] }; // inches, with 0.125 in bleed on every side
const SCRIPTS = [[/[\p{Script=Cyrillic}\p{Script=Greek}]/u, '', ''], [/\p{Script=Hangul}/u, 'Noto Sans KR', 'Noto Serif KR'], [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'Noto Sans JP', 'Noto Serif JP'], [/\p{Script=Han}/u, 'Noto Sans SC', 'Noto Serif SC'], [/\p{Script=Arabic}/u, 'Noto Naskh Arabic', 'Noto Naskh Arabic'], [/\p{Script=Devanagari}/u, 'Noto Sans Devanagari', 'Noto Serif Devanagari'], [/\p{Script=Hebrew}/u, 'Noto Sans Hebrew', 'Noto Serif Hebrew']];
const KNOWN = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Hebrew}\p{Script=Common}\p{Script=Inherited}]/u;

async function fonts(F, style) {
  const text = [...new Set(JSON.stringify(F) + Object.values(words(F)).join('') + '‡–…0123456789')].join(''), S = STYLES[style], i = S.sans || style === 'quarters' ? 1 : 2, wts = S.weights || (i === 1 ? ['500', '700', '800'] : ['500', '600', 'italic 500', 'italic 600']);
  // The plain Noto face comes first: the Chinese ones contain Greek and Cyrillic too, with misplaced accents.
  F.stack = [i === 1 ? 'Noto Sans' : 'Noto Serif', ...SCRIPTS.filter(s => s[i] && s[0].test(text)).map(s => s[i])].join(',');
  F.serif = ['Noto Serif', ...SCRIPTS.filter(s => s[2] && s[0].test(text)).map(s => s[2])].join(',');
  const all = [S.ff, ...F.stack.split(',')];
  await Promise.all([...all.flatMap(f => wts.map(w => [w, f])), ...(S.titleFf ? [['400', S.titleFf], ...F.serif.split(',').map(f => ['500', f])] : [])].map(([w, f]) => document.fonts.load(`${w} 40px "${f}"`, text)));
  return [...text].filter(c => !KNOWN.test(c));
}
const svg = ([w, h], inner, ff, bg = '#fff') => `<svg class="sheet" width="${w}in" height="${h}in" viewBox="0 0 ${w * 100} ${h * 100}" font-family="${ff}"><rect width="100%" height="100%" fill="${bg}"/>${inner}</svg>`;

async function story(F, tr, S, style, warn) {
  const st = F.story, p = F.people[st.person], c = S.page(F), t = words(F), ff = `'${c.ff}',${F.stack.split(',').map(f => `'${f}'`)},serif`, pages = [], ph = st.photo;
  if (!p) throw new Error(`Story person "${st.person}" is not in people`);
  // A story cannot be anonymised by hiding its heading: the text and photo identify the person too.
  if (F.livingNames === false && presumedLiving(p, 1)) throw new Error(`Story is about "${st.person}", who is or may be living, but living names are withheld`);
  let left;
  if (ph) {
    const im = new Image(); im.src = ph.src; await im.decode().catch(() => { throw new Error(`Photo could not be read: ${ph.src}`); });
    const [w, h] = [im.naturalWidth, im.naturalHeight], full = Math.min(w / 8.75, h / 11.25), keep = Math.min(w / h / (8.75 / 11.25), 8.75 / 11.25 / (w / h));
    // Full page only when the photo is sharp enough and little is cropped away; otherwise mounted at a size it can carry.
    if (full >= 200 && keep >= .72 && !ph.mount) left = `<div class="full" style="background-image:url('${ph.src}');background-position:${ph.focus || '50% 35%'}"></div>`;
    else {
      const a = w / h, W = Math.max(3, Math.min(6.5, 8.2 * a, w / 200)), dpi = Math.round(w / W); if (dpi < 150) warn('photo', `${dpi} dots per inch at ${W.toFixed(1)} in wide; ask for a better scan`);
      left = `<div class="mount"><img src="${ph.src}" style="width:${W}in;height:${(W / a).toFixed(3)}in">${ph.caption ? `<p dir="auto" style="width:${Math.max(W, 4.5)}in">${esc(ph.caption)}</p>` : ''}</div>`;
    }
  } else left = `<svg class="full" viewBox="0 0 875 1125" font-family="${c.ff},${F.stack}">${S.art(F, tr, st.person, warn)}</svg>`;
  document.body.insertAdjacentHTML('beforeend', `<div class="page left">${left}</div>`);
  const open = () => { const d = document.createElement('div'); d.className = `page text ${pages.length % 2 ? 'left' : 'right'}`; d.style.cssText = `font-family:${ff};color:${c.ink}`; d.innerHTML = '<div class="flow"></div>'; document.body.append(d); pages.push(d.firstChild); return d.firstChild; };
  let box = open(); const over = () => box.scrollHeight > box.clientHeight + 1;
  const nm = [p.familyFirst ? p.family : p.given, p.familyFirst ? p.given : p.family].filter(Boolean), pt = 100 / 72, f = { ff: `${c.h.ff ? `${c.h.ff},${F.serif}` : `${c.ff},${F.stack}`}`, w: c.h.w };
  const H = fit(options(nm.length ? nm : [t.noname], f, 4), '', h => h <= 330 ? 640 : 0, c.h.z * pt, 24, f, c.h.lead) || { lines: [fullName(p)], z: 30 };
  // Two lines (given, family) unless that is much smaller than another break.
  box.insertAdjacentHTML('beforeend', `<h1 dir="auto" style="${c.h.ff ? `font-family:'${c.h.ff}',${F.serif.split(',').map(f => `'${f}'`)},serif;` : ''}font-size:${H.z / pt}pt;font-weight:${c.h.w};line-height:${/[\p{Script=Arabic}\p{Script=Devanagari}]/u.test(fullName(p)) ? 1.3 : c.h.lead};letter-spacing:${/[\p{Script=Arabic}\p{Script=Devanagari}]/u.test(fullName(p)) ? 0 : c.h.track}em">${H.lines.map(esc).join('<br>')}</h1>${st.life ? `<p class="life" dir="auto">${esc(st.life)}</p>` : ''}${st.title ? `<p class="body" dir="auto" style="font-weight:700">${esc(st.title)}</p>` : ''}`);
  const facts = (st.facts || []).length ? `<ul class="facts">${st.facts.map(r => `<li dir="auto"><b>${esc(r[0])}</b><span>${esc(r[1])}</span><span>${esc(r[2] || '')}</span></li>`).join('')}</ul>` : '';
  const ask = st.ask ? `<div class="ask" style="background:${c.ask};color:${c.askInk}"><h2 dir="auto">${esc(st.ask.title)}</h2><p dir="auto">${esc(st.ask.text)}</p><i></i><i></i></div>` : '';
  for (const para of st.body || []) {
    let el = document.createElement('p'); el.dir = 'auto'; el.className = 'body'; el.textContent = para; box.append(el); if (!over()) continue;
    // Split at a word so that at least two lines stay on each page.
    const w = para.split(/(?<=\s)|(?<=[。，、；！？])/); let lo = 0, hi = w.length; while (lo < hi) { const m = (lo + hi + 1) >> 1; el.textContent = w.slice(0, m).join(''); over() ? hi = m - 1 : lo = m; }
    el.textContent = w.slice(0, lo).join(''); const lines = Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
    if (lines < 2 || w.length - lo < 9) { el.remove(); lo = 0; } box = open(); el = document.createElement('p'); el.dir = 'auto'; el.className = 'body' + (lo ? ' cont' : ''); el.textContent = w.slice(lo).join(''); box.append(el);
    if (over()) warn('story', 'one paragraph is longer than a page; break it up');
  }
  for (const html of [facts, ask]) if (html) { box.insertAdjacentHTML('beforeend', html); if (over()) { box.lastElementChild.remove(); box = open(); box.insertAdjacentHTML('beforeend', html); if (over()) warn('story', 'facts or question box is longer than a page'); } }
  // A short story is set larger instead of leaving most of the page empty.
  if (pages.length === 1) { const used = [...box.children].filter(e => !e.matches('.ask')).reduce((h, e) => h + e.offsetHeight, 0); if (used < box.clientHeight * .5) { box.classList.add('big'); if (over()) box.classList.remove('big'); } }
  // Otherwise a mostly empty last page becomes room for corrections.
  else { const last = box.lastElementChild, end = last.offsetTop + last.offsetHeight, room = box.clientHeight - end - 90; if (!st.ask && room > box.clientHeight * .45) box.insertAdjacentHTML('beforeend', `<h2 class="notes" style="margin-top:.45in">${t.notes}</h2>` + '<i class="rule"></i>'.repeat(Math.floor(room / 36.5) - 1)); }
  if (pages.length % 2 === 0) { box = open(); box.innerHTML = `<h2 class="notes">${t.notes}</h2>` + '<i class="rule"></i>'.repeat(18); }
  if (F.sample) pages[0].parentNode.insertAdjacentHTML('beforeend', `<p class="fic">${t.sample}</p>`);
}

// Print checks. Everything here is a fault or something a person must decide.
function check(size, out, min = 6.4) {
  const W = size[0] * 96, H = size[1] * 96, m = 96 * .37, G = [...document.querySelectorAll('[data-label]')].map(g => ({ id: g.dataset.label, g, q: [...g.querySelectorAll('text')].filter(t => !t.closest('.halo')).map(t => { const b = t.getBBox(), M = t.getScreenCTM(), z = +t.getAttribute('font-size'), y0 = b.y + (b.height - z) * .62; return { s: t.textContent, z: z * .72, p: [[b.x, y0], [b.x + b.width, y0], [b.x + b.width, y0 + z * .92], [b.x, y0 + z * .92]].map(([x, y]) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f]) }; }) }));
  const axes = p => [[p[1][0] - p[0][0], p[1][1] - p[0][1]], [p[3][0] - p[0][0], p[3][1] - p[0][1]]].map(([x, y]) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
  const hit = (a, b) => [...axes(a), ...axes(b)].every(([x, y]) => { const A = a.map(p => p[0] * x + p[1] * y), B = b.map(p => p[0] * x + p[1] * y); return Math.min(Math.max(...A) - Math.min(...B), Math.max(...B) - Math.min(...A)) > 1.5; });
  out.faults = []; const T = G.flatMap(g => g.q.map(q => ({ ...q, id: g.id, cell: g.g.dataset.cell })));
  out.smallest = T.length ? +Math.min(...T.map(t => t.z)).toFixed(1) : null; // Light type on a dark page fills in on press, so it needs to be larger.
  if (out.smallest !== null && out.smallest < min) out.faults.push(`type below ${min} pt: ${out.smallest}`);
  T.forEach((a, i) => {
    if (a.p.some(([x, y]) => x < m || y < m || x > W - m || y > H - m)) out.faults.push(`too close to the trim: ${a.s}`);
    for (const b of T.slice(i + 1)) if (a.id !== b.id && hit(a.p, b.p)) out.faults.push(`overlap: "${a.s}" and "${b.s}"`);
    if (a.cell) { const [cx, cy, r0, r1, a0, a1] = a.cell.split(',').map(Number); for (const [px, py] of a.p) { const x = px / .96 - cx, y = py / .96 - cy, r = Math.hypot(x, y), d = Math.atan2(x, -y) * 180 / Math.PI, s = 1.5 / r * 57; if (r < r0 - 1 || r > r1 + 1 || d < a0 - s || d > a1 + s) { out.faults.push(`outside its cell: ${a.s}`); break; } } }
  });
  // A map must show both land and water, and every dot must be on the page.
  for (const e of document.querySelectorAll('[data-sea]')) if (e.dataset.sea < .08 || e.dataset.sea > .97) out.faults.push(`the map is ${Math.round(e.dataset.sea * 100)}% water, so it shows nothing recognisable`);
  if (document.querySelector('[data-sea]')) { const d = [...document.querySelectorAll('[data-dot]')].map(e => e.getBoundingClientRect()); if (!d.length || d.some(b => !(b.left > 0 && b.top > 0 && b.right < W && b.bottom < H))) out.faults.push('a place is off the map'); }
  // A name may touch neither its own dot nor anyone else's.
  for (const d of document.querySelectorAll('[data-dot]')) { const b = d.getBoundingClientRect(), i = b.width * .1, p = [[b.left + i, b.top + i], [b.right - i, b.top + i], [b.right - i, b.bottom - i], [b.left + i, b.bottom - i]]; for (const a of T) if (hit(a.p, p)) out.faults.push(`"${a.s}" covers a dot`); }
  for (const e of document.querySelectorAll('.flow')) { if (e.scrollHeight > e.clientHeight + 1) out.faults.push('story text runs off the page'); for (const c of e.querySelectorAll('h1,h2,p,span,b')) if (c.scrollWidth > c.clientWidth + 2 && getComputedStyle(c).display !== 'inline') out.faults.push(`too wide: ${c.textContent.slice(0, 40)}`); }
}
window.renderPage = async (F, style, kind) => {
  document.body.innerHTML = ''; document.querySelector('#pg')?.remove(); const size = SIZE[kind], out = { shortened: [], warnings: [] };
  document.head.insertAdjacentHTML('beforeend', `<style id="pg">@page{size:${size[0]}in ${size[1]}in;margin:0}</style>`);
  const odd = await fonts(F, style); if (odd.length) out.warnings.push(`no print font for: ${odd.join(' ')}`);
  const S = STYLES[style], tr = buildTree(F, S.maxGen), warn = (a, b) => out.warnings.push(`${a}: ${b}`), note = (a, b) => out.shortened.push(b ? `${a} → ${b}` : `${a} → not printed`);
  if (kind === 'story') { if (!F.story) return { skipped: true }; await S.prepare?.(F, tr); await story(F, tr, S, style, warn); }
  else { await S.prepare?.(F, tr); document.body.innerHTML = svg(size, S[kind](F, tr, note, warn), `${S.ff},${F.stack}`, S.bg?.(F)); }
  await document.fonts.ready; check(size, out, S.bg && kind === 'poster' ? 7 : 6.4);
  if (kind === 'poster') { const named = new Set([...document.querySelectorAll('[data-people]')].flatMap(e => e.dataset.people.split(','))); const want = (S.labels ? S.labels(tr) : tr.list.map(s => s.n)).filter(n => !named.has(String(n)) && !document.querySelector(`[data-label="${n}"]`)); if (want.length) out.faults.push(`no label for places ${want}`); }
  return { ...out, people: tr.people, generations: tr.depth, report: Object.fromEntries(Object.entries(tr.report).filter(([, v]) => v.length)) };
};
window.ready = true;
