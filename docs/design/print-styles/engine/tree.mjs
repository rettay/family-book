// Turns people and parent links into numbered places on a tree: n's parents are 2n and 2n+1.
// Never guesses: anything it leaves out or cannot decide is listed in `report`.
export const gen = n => Math.floor(Math.log2(n)) + 1;
export const quarter = n => { while (n > 7) n >>= 1; return n >= 4 ? n - 4 : -1; };
const RANK = { birth: { biological: 0, unknown: 0, adoptive: 1 }, raised: { adoptive: 0, biological: 1, unknown: 1 } };

export function parentsOf(F, id, report) {
  const rank = RANK[F.follow || 'birth'], c = F.people[id];
  let links = F.parents.filter(l => l.child === id && (F.people[l.parent] || (report.broken.push(`${id} → ${l.parent}`), false)));
  links = links.filter((l, i) => links.findIndex(m => m.parent === l.parent) === i);
  const usable = links.filter(l => l.kind in rank), known = l => (l.evidence === 'record' ? 0 : 1), g = l => F.people[l.parent].gender;
  // Birth trees use adoptive parents only when no birth parent is recorded.
  const pool = (F.follow || 'birth') === 'birth' && usable.some(l => rank[l.kind] === 0) ? usable.filter(l => rank[l.kind] === 0) : usable;
  const sorted = pool.map((l, i) => [l, i]).sort((a, b) => rank[a[0].kind] - rank[b[0].kind] || known(a[0]) - known(b[0]) || a[1] - b[1]).map(x => x[0]);
  let chosen = [];
  for (const l of sorted) {
    if (chosen.length === 2) break;
    // Two candidates for the same place with equal support: connect neither.
    const rivals = sorted.filter(m => m !== l && g(m) && g(m) === g(l) && rank[m.kind] === rank[l.kind] && known(m) === known(l));
    if (rivals.length && sorted.length > 2) { report.conflicts.push(`${id}: ${[l, ...rivals].map(m => m.parent).sort().join(' or ')}`); continue; }
    const same = chosen.find(m => g(m) && g(m) === g(l));
    if (same && sorted.length > 2) continue;
    // Two mothers or two fathers is a family, not an error. A birth and an adoptive parent of the same gender could be either, so ask.
    if (same && same.kind !== l.kind) report.confirm.push(`${id}: are ${same.parent} (${same.kind}) and ${l.parent} (${l.kind}) both parents?`);
    chosen.push(l);
  }
  for (const l of links) if (!chosen.includes(l)) report.leftOut.push(`${l.parent} (${l.kind} parent of ${id})`);
  report.conflicts = [...new Set(report.conflicts)];
  const out = [null, null];
  if (chosen.length === 2) { const [a, b] = chosen, swap = g(a) === 'f' && g(b) !== 'f' || g(b) === 'm' && g(a) !== 'm'; out[0] = swap ? b : a; out[1] = swap ? a : b; }
  else if (chosen.length) out[g(chosen[0]) === 'f' ? 1 : 0] = chosen[0];
  return out.map(l => l || (c.closedParents ? 'closed' : 'gap'));
}

// Nobody is treated as dead for lack of a date. Unmarked people count as living if born within 110 years, or if undated and no further back than great-grandparents.
export function presumedLiving(p, g) {
  if (p.living != null) return !!p.living;
  if ((p.died || '').trim()) return false;
  const y = (p.born || '').match(/\d{4}/);
  return y ? new Date().getFullYear() - y[0] < 110 : g <= 3;
}
export function buildTree(F, max) {
  const report = { conflicts: [], confirm: [], presumed: [], leftOut: [], broken: [], loops: [], withheld: [] }, slots = {}, deep = new Set();
  if (!F.people?.[F.root]) throw new Error(`Root person "${F.root}" is not in people`);
  const place = (id, n, evidence, path) => {
    const g = gen(n), living = presumedLiving(F.people[id], g), p = { ...F.people[id], living }, hide = living && F.livingNames === false;
    if (living && F.people[id].living == null && !report.presumed.includes(id)) report.presumed.push(id);
    if (g > max) deep.add(id);
    else slots[n] = { n, g, k: quarter(n), id, state: evidence === 'record' && p.evidence !== 'memory' ? 'record' : 'memory', person: hide ? { living: true, withheld: true } : p };
    if (hide) report.withheld.push(id);
    if (g > 24) return;
    parentsOf(F, id, report).forEach((l, i) => {
      const m = 2 * n + i;
      if (l === 'closed') return;
      if (l === 'gap') { if (g < max) slots[m] = { n: m, g: g + 1, k: quarter(m), state: 'gap' }; return; }
      if (path.has(l.parent)) { report.loops.push(`${l.parent} is recorded as an ancestor of themself`); if (g < max) slots[m] = { n: m, g: g + 1, k: quarter(m), state: 'gap' }; return; }
      place(l.parent, m, l.evidence, new Set([...path, l.parent]));
    });
  };
  place(F.root, 1, 'record', new Set([F.root]));
  const real = Object.values(slots).filter(s => s.state !== 'gap');
  if (real.length < 2) throw new Error('A tree needs at least one parent');
  const depth = Math.max(3, ...real.map(s => s.g));
  for (const n in slots) if (slots[n].g > depth) delete slots[n];
  const seen = {}; real.forEach(s => (seen[s.id] = (seen[s.id] || 0) + 1)); real.forEach(s => (s.twice = seen[s.id] > 1));
  const shown = new Set(real.map(s => s.id)), earlier = [...deep].filter(id => !shown.has(id)).length;
  for (const k in report) report[k] = [...new Set(report[k])];
  return { slots, list: Object.values(slots).sort((a, b) => a.n - b.n), depth, people: shown.size, earlier, twice: real.some(s => s.twice), report };
}

const W = {
  en: { record: 'Record found', memory: 'Family memory', gap: 'Not yet found', noname: 'Name unknown', living: 'Living', born: 'born', died: 'died', twice: '‡ Shown more than once, because two relatives had children together', earlier: n => `${n} earlier ${n === 1 ? 'ancestor is' : 'ancestors are'} listed in the book`, title: n => `The family of ${n}`, notes: 'Notes and corrections', sample: 'Design sample. This family is fictional.' },
  es: { record: 'Con documento', memory: 'Memoria familiar', gap: 'Aún sin encontrar', noname: 'Nombre desconocido', living: 'Vive', born: 'n.', died: 'm.', twice: '‡ Aparece más de una vez, porque dos parientes tuvieron hijos juntos', earlier: n => `Antepasados anteriores en el libro: ${n}`, title: n => `La familia de ${n}`, notes: 'Notas y correcciones', sample: 'Muestra de diseño. Esta familia es ficticia.' },
  it: { record: 'Documento trovato', memory: 'Memoria di famiglia', gap: 'Non ancora trovato', noname: 'Nome sconosciuto', living: 'Vivente', born: 'n.', died: 'm.', twice: '‡ Compare più di una volta, perché due parenti hanno avuto figli insieme', earlier: n => `Altri antenati elencati nel libro: ${n}`, title: n => `La famiglia di ${n}`, notes: 'Note e correzioni', sample: 'Campione grafico. Questa famiglia è inventata.' },
  ru: { record: 'Найден документ', memory: 'Семейная память', gap: 'Пока не найдено', noname: 'Имя неизвестно', living: 'Живёт', born: 'р.', died: 'ум.', twice: '‡ Встречается несколько раз: у двух родственников были общие дети', earlier: n => `Более ранние предки перечислены в книге: ${n}`, title: n => `Семья: ${n}`, notes: 'Заметки и исправления', sample: 'Образец оформления. Семья вымышлена.' },
  zh: { record: '有文献记录', memory: '家族记忆', gap: '尚未找到', noname: '姓名不详', living: '在世', born: '生于', died: '卒于', twice: '‡ 因亲属通婚，此人出现多次', earlier: n => `另有 ${n} 位更早的祖先列于书中`, title: n => `${n}的家族`, notes: '笔记与更正', sample: '设计样稿，家族为虚构。' },
};
export const words = F => W[F.lang] || W.en;
export const display = p => (p.familyFirst ? [p.family, p.given] : [p.given, p.family]).map(s => (s || '').trim()).filter(Boolean);
const HAN = /\p{Script=Han}/u;
export const fullName = p => { const d = display(p); return d.length && d.every(x => HAN.test(x)) ? d.join('') : d.join(' '); };
export function years(p, t) {
  if (p.living) return ''; const b = (p.born || '').trim(), d = (p.died || '').trim();
  return b && d ? (/^\d+$/.test(b) && /^\d+$/.test(d) ? `${b}–${d}` : `${b} – ${d}`) : b ? `${t.born} ${b}` : d ? `${t.died} ${d}` : '';
}
