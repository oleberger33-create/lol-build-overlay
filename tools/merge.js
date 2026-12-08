const fs = require('fs');
const b = JSON.parse(fs.readFileSync('/home/claude/scrape/builds2.json', 'utf8'));
const DIFF = { E: 'Easy', A: 'Average', H: 'Hard', S: 'Severe' };
const combos = {};
for (const f of ['combos.jsonl', 'combos2.jsonl']) {
  for (const line of fs.readFileSync('/home/claude/scrape/' + f, 'utf8').split('\n').filter(Boolean)) {
    const [slug, total, list] = JSON.parse(line);
    combos[slug] = {
      slug, total,
      list: list.map((x) => ({
        name: x[0].replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
        diff: DIFF[x[1]] || x[1],
        seq: (x[2].includes('>') ? x[2].split('>') : x[2].split(' ')).map((t) => t.trim()).filter(Boolean),
        desc: x[3] || ''
      }))
    };
  }
}
const out = {
  patch: '26.23',
  dataVersion: '2026-12-08.1',
  ddragon: b.ddragon,
  generated: new Date().toISOString().slice(0, 10),
  source: 'Builds/Runen: op.gg (Ranked Solo/Duo, Emerald+, Patch 26.23, abgerufen 07.12.2026) · Combos: mobalytics.gg',
  champions: {}
};
let nC = 0, nB = 0;
for (const [id, c] of Object.entries(b.champions)) {
  if (!c.roles || !Object.keys(c.roles).length) continue;
  // leere Rollen (ohne Core-Build) rauswerfen
  for (const [r, v] of Object.entries(c.roles)) if (!v.core?.length) delete c.roles[r];
  if (!Object.keys(c.roles).length) continue;
  const slug = id.toLowerCase();
  out.champions[id] = { name: c.name, main: c.main, positions: c.positions, roles: c.roles, combos: combos[slug] || { slug } };
  nB++; if (combos[slug]) nC++;
}
// Matchups + Tierlisten (op.gg-Keys -> Data-Dragon-IDs)
if (fs.existsSync('/home/claude/scrape/counters.json')) {
  const cnt = JSON.parse(fs.readFileSync('/home/claude/scrape/counters.json', 'utf8'));
  const bySlug = {};
  for (const [id, c] of Object.entries(b.champions)) { bySlug[c.slug] = id; bySlug[id.toLowerCase()] = id; }
  const miss = new Set();
  const map = (k) => { const id = bySlug[k]; if (!id) miss.add(k); return id; };
  out.counters = {};
  for (const [k, list] of Object.entries(cnt.counters)) out.counters[k] = list.map((x) => [map(x[0]), x[1], x[2]]).filter((x) => x[0]);
  out.tiers = {};
  for (const [r, list] of Object.entries(cnt.tiers)) out.tiers[r] = list.map((x) => [map(x[0]), x[1], x[2], x[3]]).filter((x) => x[0]);
  console.log('counters', Object.keys(out.counters).length, 'tiers', Object.keys(out.tiers).join(','), 'unmapped', [...miss].join(','));
}
fs.writeFileSync('/home/claude/lol-support-overlay/builds.json', JSON.stringify(out));
console.log('champs', nB, 'with combos', nC, 'size', fs.statSync('/home/claude/lol-support-overlay/builds.json').size);
