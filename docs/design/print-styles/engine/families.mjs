// Deliberately difficult families. Every person here is invented.
// Format: see README.md. `P` adds a person, `L` links a parent to a child.
function maker(base) {
  const F = { people: {}, parents: [], sample: true, ...base };
  const P = (id, given, family, born, died, more = {}) => ((F.people[id] = { given, family, born, died, evidence: 'record', ...more }), id);
  const L = (child, parent, more = {}) => F.parents.push({ child, parent, kind: 'biological', evidence: 'record', ...more });
  return { F, P, L };
}
// Fills ancestors above `start` from name pools. keep(n, generation) decides whether a slot is known.
function grow({ F, P, L }, start, { pool, gens, year, seed = 7, keep = () => true, familyFirst = false }) {
  let s = seed; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, pick = a => a[Math.floor(r() * a.length)];
  const up = (id, n, g, y) => {
    if (g >= gens) return;
    for (const side of [0, 1]) {
      const m = 2 * n + side, roll = r(); if (!keep(m, g + 1, roll)) continue;
      const by = y - 24 - Math.floor(r() * 10), child = F.people[id];
      const fam = side ? pick(pool.s.filter(x => x !== child.family)) : child.family;
      const ev = r() < .22 ? 'memory' : 'record', pid = `${start}-${m}`;
      P(pid, pick(side ? pool.f : pool.m), fam, String(by), String(by + 45 + Math.floor(r() * 42)), { gender: side ? 'f' : 'm', evidence: ev, familyFirst, place: pick(pool.p) });
      L(id, pid, { evidence: ev }); up(pid, m, g + 1, by);
    }
  };
  up(start, 1, 1, year);
}
const IT = { m: ['Giuseppe', 'Luigi', 'Antonio', 'Pietro', 'Carlo', 'Matteo', 'Stefano'], f: ['Rosa', 'Teresa', 'Caterina', 'Angela', 'Lucia'], s: ['Olivari', 'Schiaffino', 'Bozzo', 'Razeto', 'Ansaldo', 'Senno'], p: ['Camogli', 'Recco'] };
const EN = { m: ['William', 'Robert', 'John', 'Edward', 'George', 'Isaac'], f: ['Mary', 'Alice', 'Hannah', 'Jane', 'Ellen'], s: ['Hale', 'Storr', 'Peart', 'Harland', 'Dryden', 'Coates'], p: ['Whitby', 'Staithes'] };
const story = {
  person: 'gf', life: 'Your grandfather. Camogli 1926, New York 2009',
  body: ['Everyone called him Nino. He grew up four floors above the harbour, the second of five, in a kitchen that smelled of his mother’s lemon peel and his father’s nets.', 'In March 1951 he sailed from Genoa with one suitcase and a cousin’s address. He told the story of the crossing every Christmas, and every Christmas the storm lasted a day longer.'],
  facts: [['1926', 'Born in Camogli', 'Birth record'], ['1951', 'Arrived in New York from Genoa', 'Passenger list'], ['1952', 'Married in Brooklyn', 'Family memory']],
};
export const families = {};

{ // Ordinary: a well-researched family with a few gaps.
  const m = maker({ root: 'me', title: 'Clara’s four quarters', cover: 'The Morettis', subtitle: 'Four harbours, six generations', story: { ...story, ask: { title: 'What was Rosa’s mother called?', text: 'Carla, Nino’s youngest sister, may remember. If you know, write it here and tell the family.' } } }), { P, L } = m;
  P('me', 'Clara', 'Moretti', null, null, { living: true }); P('d', 'Paul', 'Moretti', null, null, { living: true, gender: 'm' }); P('m', 'Helen', 'Hale', null, null, { living: true, gender: 'f' });
  L('me', 'd'); L('me', 'm');
  P('gf', 'Giovanni', 'Moretti', '1926', '2009', { gender: 'm', place: 'Camogli', region: 'the Ligurian coast', fruit: 'lemon' }); P('gm', 'Ingrid', 'Lindqvist', '1929', '2015', { gender: 'f', place: 'Göteborg', region: 'the Swedish west coast', fruit: 'cherry' });
  P('hf', 'Thomas', 'Hale', '1924', '1998', { gender: 'm', place: 'Whitby', region: 'the Yorkshire coast', fruit: 'apple' }); P('hm', 'Beatriz', 'Ferreira', '1931', '2020', { gender: 'f', place: 'Funchal', region: 'Madeira', fruit: 'orange' });
  L('d', 'gf'); L('d', 'gm'); L('m', 'hf'); L('m', 'hm');
  const SE = { m: ['Karl', 'Erik', 'Johan', 'Nils', 'Anders'], f: ['Kristina', 'Elin', 'Sofia', 'Hilda'], s: ['Åkesson', 'Berg', 'Nyström', 'Hallberg', 'Dahl'], p: ['Marstrand'] }, PT = { m: ['João', 'António', 'José', 'Henrique'], f: ['Isabel', 'Graça', 'Joana', 'Inês'], s: ['Câmara', 'Freitas', 'Gouveia', 'Abreu'], p: ['Machico'] };
  [['gf', IT, 1926], ['gm', SE, 1929], ['hf', EN, 1924], ['hm', PT, 1931]].forEach(([id, pool, year], i) => grow(m, id, { pool, gens: 4, year, seed: 91 + i, keep: (n, g, r) => g < 3 || r > .14 }));
  families.ordinary = m.F;
}
{ // Tiny: two parents and one grandparent. No title, no story, no fruit given.
  const { F, P, L } = maker({ root: 'a' });
  P('a', 'Mia', 'Brandt', null, null, { living: true }); P('b', 'Jonas', 'Brandt', null, null, { living: true, gender: 'm' }); P('c', 'Lena', 'Vogt', null, null, { living: true, gender: 'f' }); P('d', 'Hanne', 'Vogt', '1948', '2019', { gender: 'f', evidence: 'memory' });
  L('a', 'b'); L('a', 'c'); L('c', 'd', { evidence: 'memory' }); families.tiny = F;
}
{ // Lopsided: seven generations on one side, only a name on the other.
  const m = maker({ root: 'a', title: 'Everything we know about where Sam comes from', cover: 'Harland & Peart', fruit: 'apple' }), { P, L } = m;
  P('a', 'Sam', 'Peart', null, null, { living: true }); P('b', 'Rob', '', null, null, { gender: 'm', evidence: 'memory' }); P('c', 'Judith', 'Peart', '1951', '2022', { gender: 'f' }); L('a', 'b', { evidence: 'memory' }); L('a', 'c');
  grow(m, 'c', { pool: EN, gens: 6, year: 1951, seed: 5 }); families.lopsided = m.F;
}
{ // Long names, particles and double surnames in every slot.
  const m = maker({ root: 'a', title: 'The ancestors of María Guadalupe Fernández de Córdoba y Schleswig-Holstein-Sonderburg', cover: 'Fernández de Córdoba y Schleswig-Holstein', subtitle: 'Seven surnames, four countries, and one very long wedding invitation', fruit: 'orange' }), { P, L } = m;
  P('a', 'María Guadalupe', 'Fernández de Córdoba y Schleswig-Holstein-Sonderburg', null, null, { living: true });
  P('b', 'José Francisco de Paula', 'Fernández de Córdoba', '1938', '2011', { gender: 'm' }); P('c', 'Friederike Wilhelmine Charlotte', 'von Schleswig-Holstein-Sonderburg', '1941', '2017', { gender: 'f' }); L('a', 'b'); L('a', 'c');
  const X = { m: ['Juan Nepomuceno María', 'Karl-Friedrich Maximilian', 'Kamehameha Keaweʻīkekahialiʻi', 'Francisco Javier'], f: ['María de los Dolores', 'Wilhelmine Auguste', 'Keʻelikōlani Kekūanaōʻa', 'Ana Concepción'], s: ['Papadimitrakopoulos', 'García-Huidobro Errázuriz', 'von Hohenlohe-Langenburg', 'Kalanianaʻole', 'Featherstonehaugh', 'de la Santísima Trinidad'], p: ['San Miguel de Allende'] };
  grow(m, 'b', { pool: X, gens: 5, year: 1938, seed: 12 }); grow(m, 'c', { pool: X, gens: 5, year: 1941, seed: 33 });
  m.F.story = { person: 'c', life: 'Your mother, and the reason nobody could fit the family on one envelope', body: Array.from({ length: 11 }, (_, i) => `${['She kept every letter', 'The house had nine clocks', 'Nobody agreed about the horse', 'In the winter of 1962 the road closed'][i % 4]}, and this paragraph is here to be long. It carries on past the point where a designer would like it to stop, because families write what they remember and not what fits. The page has to make room, without shrinking the words until a grandparent cannot read them.`), facts: [['about 1941', 'Born at home, according to two sisters who disagree about the month', 'Family memory'], ['1962–1963', 'Snowed in at the farm for eleven weeks with nine clocks and a horse', 'Letter to her aunt, private collection']] };
  families.longnames = m.F;
}
{ // Russian: patronymics, Cyrillic, Russian labels.
  const m = maker({ root: 'a', lang: 'ru', title: 'Предки Анны Соколовой', cover: 'Соколовы', subtitle: 'Шесть поколений', fruit: 'cherry' }), { P, L } = m;
  P('a', 'Анна Сергеевна', 'Соколова', null, null, { living: true }); P('b', 'Сергей Александрович', 'Соколов', '1958', '2021', { gender: 'm' }); P('c', 'Екатерина Владимировна', 'Преображенская', '1961', '', { gender: 'f', living: true }); L('a', 'b'); L('a', 'c');
  const RU = { m: ['Александр Константинович', 'Владимир Николаевич', 'Пётр Иванович', 'Иван Фёдорович'], f: ['Мария Александровна', 'Ольга Петровна', 'Анастасия Михайловна'], s: ['Преображенская', 'Иванова', 'Белая', 'Рождественская'], p: ['Кострома'] };
  grow(m, 'b', { pool: RU, gens: 5, year: 1958, seed: 4, keep: (n, g, r) => r > .12 }); grow(m, 'c', { pool: RU, gens: 5, year: 1961, seed: 19, keep: (n, g, r) => r > .12 });
  m.F.story = { person: 'b', life: 'Твой отец. Кострома 1958, Москва 2021', body: ['Он помнил каждое имя на старых фотографиях и записывал их карандашом на обороте.', 'По воскресеньям он пёк пироги и рассказывал про реку.'], facts: [['1958', 'Родился в Костроме', 'Запись о рождении']], ask: { title: 'Как звали мать Ивана?', text: 'Если вы знаете, напишите здесь и расскажите семье.' } };
  families.russian = m.F;
}
{ // Many scripts in one family, family name first where that is the custom.
  const { F, P, L } = maker({ root: 'a', lang: 'zh', title: '陈美玲的家族', cover: '陈家', subtitle: '四代人', fruit: 'plum' });
  P('a', '美玲', '陈', null, null, { living: true, familyFirst: true }); P('b', '建国', '陈', '1949', '2018', { gender: 'm', familyFirst: true }); P('c', 'ليلى', 'الحداد', '1955', '2020', { gender: 'f' }); L('a', 'b'); L('a', 'c');
  P('d', '志明', '陈', '1920', '1989', { gender: 'm', familyFirst: true, region: '广东' }); P('e', 'Thị Hồng Nhung', 'Nguyễn', '1924', '2001', { gender: 'f', familyFirst: true, region: 'Huế' }); P('f', 'عبد الرحمن', 'الحداد', '1922', '1990', { gender: 'm', region: 'دمشق' }); P('g', 'Ελευθερία', 'Παπαδοπούλου', '1930', '2008', { gender: 'f', region: 'Θεσσαλονίκη' }); L('b', 'd'); L('b', 'e'); L('c', 'f'); L('c', 'g', { evidence: 'memory' });
  P('h', '德福', '欧阳', '1890', '1951', { gender: 'm', familyFirst: true }); P('i', 'आनंदी', 'कुलकर्णी', '1898', '1970', { gender: 'f' }); P('j', 'Ιωάννης', 'Παπαδόπουλος', '1899', '1966', { gender: 'm', evidence: 'memory' }); L('d', 'h'); L('f', 'i'); L('g', 'j', { evidence: 'memory' });
  F.story = { person: 'd', life: '你的祖父', body: ['他每天早上都在院子里浇花，然后给我们讲村子里的故事。', '他说，名字是最重要的东西。'], facts: [['1920', '出生于广东', '族谱']] };
  families.scripts = F;
}
{ // Cousins married: the same great-grandparents reached by two paths.
  const m = maker({ root: 'a', title: 'Nora’s family', fruit: 'olive' }), { P, L } = m;
  P('a', 'Nora', 'Haddad', null, null, { living: true }); P('b', 'Elias', 'Haddad', '1940', '2005', { gender: 'm' }); P('c', 'Salma', 'Haddad', '1944', '2016', { gender: 'f' }); L('a', 'b'); L('a', 'c');
  P('d', 'Yusuf', 'Haddad', '1910', '1980', { gender: 'm' }); P('e', 'Mariam', 'Khoury', '1915', '1999', { gender: 'f' }); P('f', 'Tannous', 'Haddad', '1912', '1977', { gender: 'm' }); P('g', 'Layla', 'Nassar', '1920', '2003', { gender: 'f' }); L('b', 'd'); L('b', 'e'); L('c', 'f'); L('c', 'g');
  P('s', 'Butrus', 'Haddad', '1880', '1944', { gender: 'm' }); P('t', 'Wadad', 'Saab', '1886', '1960', { gender: 'f' }); for (const x of ['d', 'f']) { L(x, 's'); L(x, 't'); }
  grow(m, 's', { pool: { m: ['Girgis', 'Mikhail'], f: ['Hanna', 'Sitt'], s: ['Saab', 'Maalouf'], p: ['Zahle'] }, gens: 3, year: 1880, seed: 3 });
  m.F.story = { person: 'g', life: 'Your grandmother', body: ['She remembered everyone’s birthday and wrote them inside a kitchen cupboard door.'], photo: { src: 'test-photos/large-portrait.jpg' } };
  families.cousins = m.F;
}
{ // Adoption, two mothers, a donor who must not be shown as "missing", a step-parent, and three competing fathers.
  const { F, P, L } = maker({ root: 'a', title: 'Theo’s people', follow: 'raised', fruit: 'pear' });
  P('a', 'Theo', 'Okafor-Reyes', null, null, { living: true }); P('m1', 'Adaeze', 'Okafor', null, null, { living: true, gender: 'f' }); P('m2', 'Lucía', 'Reyes', null, null, { living: true, gender: 'f' }); L('a', 'm1'); L('a', 'm2', { kind: 'adoptive' });
  P('g1', 'Chukwuemeka', 'Okafor', '1939', '2012', { gender: 'm', closedParents: true }); P('g2', 'Ngozi', 'Eze', '1945', '', { gender: 'f' }); L('m1', 'g1'); L('m1', 'g2');
  P('g3', 'Ramón', 'Reyes', '1936', '2001', { gender: 'm' }); P('g4', 'Pilar', 'Soto', '1941', '2019', { gender: 'f' }); P('st', 'Hugo', 'Lang', '1940', '2010', { gender: 'm' }); P('bio', 'Unnamed', 'Vidal', '1935', '', { gender: 'm' }); L('m2', 'g3', { kind: 'adoptive' }); L('m2', 'g4'); L('m2', 'st', { kind: 'step' }); L('m2', 'bio');
  P('x1', 'Tomás', 'Reyes', '1901', '1970', { gender: 'm', evidence: 'memory' }); P('x2', 'Tomás', 'Reyes Gil', '1903', '1966', { gender: 'm', evidence: 'memory' }); P('x3', 'Inés', 'Mora', '1908', '1990', { gender: 'f' }); L('g3', 'x1', { evidence: 'memory' }); L('g3', 'x2', { evidence: 'memory' }); L('g3', 'x3');
  F.story = { person: 'm1', life: 'Your mum', body: ['She sings while she cooks.'], photo: { src: 'test-photos/small-landscape.jpg', caption: 'A small, wide photo. It is mounted at the size it can carry.' } };
  families.adoption = F;
}
{ // Bad and partial data: missing dates, one-word names, no names, HTML in a name, a loop, a link to nobody.
  const { F, P, L } = maker({ root: 'a', title: 'Unfinished', livingNames: false });
  P('a', 'Ida', 'Quist', null, null, { living: true }); P('b', '', '', '', '', { gender: 'm' }); P('c', 'Tom & "Bea" <Quist>', '', 'about 1931', 'before 1990', { gender: 'f', evidence: 'memory' }); L('a', 'b'); L('a', 'c');
  P('d', '', 'Quist', '', '1950', { gender: 'm' }); P('e', 'Bo', '', 'c. 1899', '', { evidence: 'memory' }); P('f', 'Living', 'Aunt', '1950', '', { living: true, gender: 'f' }); L('b', 'd'); L('b', 'f'); L('c', 'e', { evidence: 'memory' }); L('d', 'a'); L('e', 'ghost');
  families.messy = F;
}
{ // Full: all 126 ancestors across seven generations.
  const m = maker({ root: 'a', title: 'Seven generations of Edith Coates', cover: 'The Coates Family', fruit: 'acorn' }); m.P('a', 'Edith', 'Coates', '1950', '2020');
  grow(m, 'a', { pool: EN, gens: 7, year: 1950, seed: 77 }); families.full = m.F;
}

// Places and moves for the Crossings map. Some are missing or wrong on purpose.
const at = (F, places, moves = []) => Object.assign(F, { places: Object.fromEntries(Object.entries(places).map(([k, [lat, lon]]) => [k, { lat, lon }])), moves: moves.map(([person, from, to, year, evidence]) => ({ person, from, to, year, evidence })) });
at(families.ordinary, { Camogli: [44.35, 9.15], Recco: [44.36, 9.14], 'Göteborg': [57.7, 11.97], Marstrand: [57.89, 11.58], Whitby: [54.48, -.62], Staithes: [54.56, -.79], Funchal: [32.65, -16.92], Machico: [32.72, -16.77], 'New York': [40.7, -74] }, [['gf', 'Camogli', 'New York', '1951'], ['gm', 'Göteborg', 'New York', '1948'], ['hf', 'Whitby', 'New York', '1946'], ['hm', 'Funchal', 'New York', '1953', 'memory']]);
at(families.lopsided, { Whitby: [54.48, -.62], Staithes: [54.56, -.79] }); // everyone within ten miles, nobody moved
at(families.longnames, { 'San Miguel de Allende': [20.91, -100.74], 'Honolulu, Hawaiʻi': [21.31, -157.86], 'Lübeck-Travemünde': [53.96, 10.87] }, [['c', 'Lübeck-Travemünde', 'San Miguel de Allende', '1963'], ['b-2', 'Honolulu, Hawaiʻi', 'San Miguel de Allende', '1934'], ['c-2', 'Lübeck-Travemünde', 'San Miguel de Allende', '1935']]);
at(families.russian, { 'Кострома': [57.77, 40.93], 'Москва': [55.75, 37.62] }, [['b', 'Кострома', 'Москва', '1976']]);
at(families.scripts, { '广州': [23.13, 113.26], 'Huế': [16.46, 107.59], 'دمشق': [33.51, 36.29], 'Θεσσαλονίκη': [40.64, 22.94], 'Vancouver': [49.28, -123.12] }, [['d', '广州', 'Vancouver', '1951'], ['e', 'Huế', 'Vancouver', '1954'], ['f', 'دمشق', 'Vancouver', '1956'], ['g', 'Θεσσαλονίκη', 'Vancouver', '1955', 'memory']]);
at(families.cousins, { 'Buenos Aires': [-34.6, -58.38], Beirut: [33.89, 35.5] }, [['d', 'Beirut', 'Buenos Aires', '1931'], ['e', 'Beirut', 'Buenos Aires', '1935'], ['f', 'Beirut', 'Buenos Aires', '1931'], ['g', 'Beirut', 'Buenos Aires', '1938']]); // Zahle has no coordinates
at(families.adoption, { Lagos: [6.45, 3.39], London: [51.51, -.13], Sevilla: [37.39, -5.98], Auckland: [-36.85, 174.76] }, [['m1', 'Lagos', 'London', '1998'], ['m2', 'Sevilla', 'London', '2001'], ['g1', 'Lagos', 'Auckland', '1970']]);
at(families.messy, { Bergen: [60.39, 5.32], Nowhere: [912, 5] }, [['f', 'Bergen', 'Nowhere', '1970'], ['d', 'Bergen', 'Nowhere', '1921'], ['ghost', 'Bergen', 'Bergen', '']]);
at(families.full, { Whitby: [54.48, -.62], Staithes: [54.56, -.79], Hobart: [-42.88, 147.33], 'St. John’s': [47.56, -52.71] }, [['a-2', 'St. John’s', 'Whitby', '1946'], ['a-6', 'Hobart', 'Whitby', '1911']]);
