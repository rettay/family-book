#!/usr/bin/env node
// Renders families to print PDFs and previews, and checks every page. No packages needed: Node 22+ and a Chromium.
//   node render.mjs                         every test family, every style and page
//   node render.mjs quarters ordinary,tiny  one style, some families
//   node render.mjs all my-family.json      a real family (keep real data outside the repository)
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { globSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, extname, basename, dirname, resolve, sep } from 'node:path';
import { families } from './families.mjs';
const here = import.meta.dirname, [style = 'all', pick = 'all'] = process.argv.slice(2), out = process.env.OUT || join(here, 'out');
const set = pick.endsWith('.json') ? { [basename(pick, '.json')]: JSON.parse(await readFile(pick, 'utf8')) } : Object.fromEntries(Object.entries(families).filter(([k]) => pick === 'all' || pick.split(',').includes(k)));
// A real family's photo is read from beside its JSON file, so it never has to enter the repository.
if (pick.endsWith('.json')) for (const F of Object.values(set)) if (F.story?.photo) { const p = resolve(dirname(resolve(pick)), F.story.photo.src); F.story.photo.src = `data:image/${/\.png$/i.test(p) ? 'png' : 'jpeg'};base64,${(await readFile(p)).toString('base64')}`; }
const bin = process.env.CHROME || globSync(join(homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell')).sort().at(-1);
if (!bin) throw new Error('Set CHROME to a Chrome or Chromium binary');
const type = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer(async (q, r) => { try { const f = resolve(here, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(here + sep)) throw 0; const b = await readFile(f); r.writeHead(200, { 'content-type': type[extname(f)] || 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end(); } }).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r)); const url = `http://127.0.0.1:${server.address().port}/print.html`;
await mkdir(out, { recursive: true }); const dir = await mkdtemp(join(tmpdir(), 'fbprint-'));
// Without this, Linux rounds every letter's width to whole screen dots, which spaces small print unevenly.
const chrome = spawn(bin, ['--headless', '--disable-gpu', '--font-render-hinting=none', '--remote-debugging-port=0', ...(process.env.CHROME_FLAGS || '').split(' ').filter(Boolean), `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws = new WebSocket(await new Promise((ok, no) => { let s = ''; chrome.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); chrome.once('exit', () => no(new Error('Chromium did not start: ' + s))); }));
await new Promise(r => ws.addEventListener('open', r)); let id = 0; const wait = new Map();
// A page or browser that dies, usually for lack of memory, never answers. Stop at once and say so with exit code 3.
let done = false; const lost = () => { if (done) return; console.error('The browser stopped, probably out of memory'); chrome.kill('SIGKILL'); process.exit(3); };
ws.addEventListener('close', lost);
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Target.targetCrashed') lost(); if (wait.has(m.id)) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } });
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
await send('Target.setDiscoverTargets', { discover: true });
const jobs = []; for (const f in set) for (const s of style === 'all' ? ['quarters', 'orchard', 'night', 'crossings'] : style.split(',')) for (const k of ['poster', 'cover', 'story']) if (k !== 'story' || set[f].story) jobs.push([f, s, k]);
const results = {}; let bad = 0;
async function worker() {
  const { targetId } = await send('Target.createTarget', { url }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const run = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  for (let i = 0; i < 200 && !(await run('!!window.ready')); i++) await new Promise(r => setTimeout(r, 50));
  for (let j; (j = jobs.shift());) {
    const [f, s, k] = j, name = `${f}-${s}-${k}`;
    try {
      const r = await run(`renderPage(${JSON.stringify(set[f])},${JSON.stringify(s)},${JSON.stringify(k)})`), { data } = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true }, sessionId);
      await writeFile(join(out, name + '.pdf'), Buffer.from(data, 'base64')); execFileSync('pdftoppm', ['-r', k === 'poster' ? '75' : '60', '-png', join(out, name + '.pdf'), join(out, name)]);
      const type3 = execFileSync('pdffonts', [join(out, name + '.pdf')], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n').filter(l => /Type 3/.test(l)).length; if (type3) r.warnings.push(`${type3} fonts embedded as Type 3`);
      // Only photographs may be pictures; anything else drawn as one would print soft.
      // pdfimages cannot see inside fill patterns, so count picture objects in the file itself as well.
      const pics = (Buffer.from(data, 'base64').toString('latin1').match(/\/Subtype\s*\/Image|\/PatternType\s+1/g) || []).length; if (pics && !(set[f].story?.photo && k === 'story')) r.faults.push(`${pics} parts of the artwork became low-resolution pictures`);
      for (const l of execFileSync('pdfimages', ['-list', join(out, name + '.pdf')]).toString().split('\n').slice(2).filter(Boolean)) { const v = l.trim().split(/\s+/), ppi = +v[12]; if (!set[f].story?.photo || k !== 'story') r.faults.push(`artwork became a ${ppi} ppi picture`); else if (ppi < 150) r.warnings.push(`photo prints at ${ppi} ppi`); }
      results[name] = r; bad += r.faults.length;
    } catch (e) { results[name] = { faults: [String(e.message).split('\n')[0]] }; bad++; }
  }
}
await Promise.all(Array.from({ length: Math.min(+process.env.WORKERS || 4, jobs.length) }, worker));
// The app reads this. It can reveal an adoption, so it stays out of the shared test output.
if (pick.endsWith('.json')) await writeFile(join(out, 'report.json'), JSON.stringify(results));
for (const n of Object.keys(results).sort()) { const r = results[n]; console.log(`${r.faults.length ? 'FAIL' : 'ok  '} ${n}${r.smallest ? `  smallest ${r.smallest} pt` : ''}`); for (const x of [...new Set(r.faults)].slice(0, 6)) console.log('       fault: ' + x); for (const x of new Set(r.warnings || [])) console.log('       note: ' + x); if (r.shortened?.length) console.log(`       shortened (${r.shortened.length}): ${[...new Set(r.shortened)].slice(0, 4).join('; ')}`); if (n.endsWith('poster')) for (const [k, v] of Object.entries(r.report || {})) console.log(`       ${k}: ${v.slice(0, 5).join('; ')}`); }
console.log(`${Object.keys(results).length} documents, ${bad} faults`); // Ask the browser to close: some builds ignore the usual stop signal. Force it if it has not gone in three seconds.
done = true; const gone = new Promise(r => chrome.once('exit', r)); send('Browser.close').catch(() => {}); const force = setTimeout(() => chrome.kill('SIGKILL'), 3000); await gone; clearTimeout(force);
server.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); process.exit(bad ? 1 : 0);
