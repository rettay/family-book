# Print engine: four styles for any family

**Quarters** (a colour fan), **Orchard** (a drawn tree), **Night sky** (constellations) and **Crossings** (a map and a timeline).

Turns a family's data into print files: a 24 × 18 in tree poster, an 8.5 × 11 in cover and story pages, each with 0.125 in bleed. The app's Print page (`/prints`) uses it, and it also runs alone.

```bash
node render.mjs                          # 10 test families, all four styles (under a minute)
node render.mjs orchard ordinary,tiny    # one style, some families
node render.mjs all ~/private/ours.json  # a real family
node --test test.mjs                     # rules for parents, privacy and gaps
```

Needs Node 22+, Poppler, a Chromium (set `CHROME`) and an internet connection for fonts. Files go to `out/`, or to `OUT`. **Keep real family data, photos and output outside this repository.** With real data, set `OUT` too.

## Data

```js
{
  root: 'clara',                 // whoever the print is for
  lang: 'en',                    // en, es, it, ru, zh
  title, cover, subtitle,        // optional; a title is made if missing
  palette: 'bold',               // Quarters: bold, coast, garden. Night: midnight, dusk, aurora. Crossings: ocean, chart, ember
  fruit: 'lemon',                // Orchard: lemon, orange, apple, pear, cherry, olive, plum, acorn
  follow: 'birth',               // or 'raised', to prefer adoptive parents
  livingNames: true,             // false prints "Living" instead of names
  people: { clara: { given, family, familyFirst, gender: 'm' | 'f', born, died, living, place, region,
                     evidence: 'record' | 'memory', fruit, closedParents } },
  parents: [{ child, parent, kind, evidence }],   // kinds as in the app's ParentChild model
  places: { Camogli: { lat: 44.35, lon: 9.15 } }, // Crossings: names must match people's `place` and the moves
  moves: [{ person, from, to, year, evidence }],  // Crossings: one line on the map for each journey
  story: { person, title, life, body: [], facts: [[when, what, source]], ask: { title, text }, photo: { src, caption, focus } }
}
```

Dates are printed as written, so "about 1931" works. Birth and death years are never printed for living people. Someone not marked either way, with no death date, is presumed living if born in the last 110 years, or if undated and no further back than great-grandparents. Each case is reported; set `living: false` to correct it. With `livingNames: false`, a story about someone living is refused, but titles, captions and story text you write yourself are printed as given. A grandparent's `fruit` is used on their whole side of the tree. `closedParents` stops a donor or a private matter being shown as "Not yet found".

## Rules it follows

- It never picks between two equally supported parents. It connects neither and reports it.
- Step, foster and guardian parents are reported, not drawn. **The report can reveal an adoption, so show it only to the person making the book.**
- A person reached by two routes is marked ‡ and explained.
- Quarters shows up to 7 generations, Orchard 6 and Crossings 5. Night sky names 6 and shows up to 9, the last three as unnamed stars. The rest are counted in a note.
- Crossings gives living people a row with no dates, ordered by place in the tree and not by age. It never uses their birthplace, but does draw moves entered for them, unless `livingNames` is false.
- Crossings never guesses where a place is. Places without coordinates are reported. With none at all, the poster has no map and says another style may suit better.
- Inland families get a wider map, so that some coast shows where they are.
- Long names wrap, then shrink to about 7 pt, then are shortened and reported.

## What the checks cover

Overlapping names, names outside their space, text near the trim, tiny type, missing labels, overflowing story text, fonts some printers reject, soft artwork, names covering a dot, maps with no recognisable coast, places off the map, and photos below 150 dots per inch. Each run lists faults, and decisions a person must make.

## Connecting to the app

`app/services/print_service.py` turns the app's people into the data above and runs `render.mjs`. Setup and rules are in `docs/ops/print-styles.md`. Changing a palette's name here means changing it there too; a test checks.

## Not covered yet

- No paper proof. Colours are RGB; ask the printer how it converts them.
- No wraparound cover with a spine and back; that needs the page count and the printer's template.
- No index of ancestors who do not fit the poster, although the note promises one.
- Tested scripts: Latin, Cyrillic, Greek, Chinese, Arabic and Devanagari. Hebrew, Korean and Japanese fonts are set up but untested. A native reader should check the Spanish, Italian, Russian and Chinese labels.
- White outlines around names are made of repeated copies of the word, so searching the PDF finds a name more than once.

Map code and coastlines (d3, topojson, Natural Earth through world-atlas) load from jsDelivr with pinned versions and checksums. No name or place is sent.

`fonts.css` points to non-variable Google Fonts files, fetched with an old browser name (`curl -A 'Mozilla/4.0'`) so that PDFs embed ordinary fonts.
