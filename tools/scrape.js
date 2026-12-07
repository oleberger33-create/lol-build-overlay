// Holt für alle Champions die op.gg-Builds (Ranked Solo/Duo, Emerald+) von den öffentlichen Build-Seiten.
// Aufruf: node scrape.js [maxChamps]
const fs = require('fs');
const cheerio = require('cheerio');
const { objsWithKey } = require('./lib');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const POS = { top: 'top', jungle: 'jungle', mid: 'mid', adc: 'adc', support: 'support' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = '/home/claude/scrape/builds2.json';
const LOG = '/home/claude/scrape/progress.log';
const log = (s) => fs.appendFileSync(LOG, s + '\n');

async function get(url) {
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US' }, redirect: 'follow' });
      if (r.status === 200) return { html: await r.text(), url: r.url };
      if (r.status === 404) return null;
      log(`  HTTP ${r.status} ${url}`);
    } catch (e) { log(`  ERR ${e.message} ${url}`); }
    await sleep(4000 * (a + 1));
  }
  return null;
}

function decodeRsc(html) {
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g; let m, out = '';
  while ((m = re.exec(html))) { try { out += JSON.parse(m[1]); } catch {} }
  return out;
}

const idFromSrc = (src) => (src || '').split('/').pop().split('.')[0];
const pct = (s) => { const m = (s || '').match(/(\d{1,3}(?:\.\d+)?)%/); return m ? parseFloat(m[1]) : null; };
const games = (s) => { const m = (s || '').match(/([\d,]+)\s*games/); return m ? parseInt(m[1].replace(/,/g, '')) : null; };

function parse(html, spellKeyByName) {
  const $ = cheerio.load(html);
  const tables = {};
  $('table').each((_, t) => {
    const cap = $(t).find('caption').first().text().trim() || $(t).find('thead').first().text().trim();
    (tables[cap] ||= []).push(t);
  });
  const rows = (cap, n = 1, which = 0) => {
    const t = tables[cap]?.[which]; if (!t) return [];
    return $(t).find('tbody tr').slice(0, n).map((_, tr) => {
      const tds = $(tr).find('td').map((_, td) => $(td).text().trim()).get();
      const imgs = $(tr).find('img').map((_, im) => ({ id: idFromSrc($(im).attr('src')), name: $(im).attr('alt') || '' })).get();
      return { tds, imgs, strongs: $(tr).find('strong').map((_, s) => $(s).text().trim()).get() };
    }).get();
  };
  const b = {};
  const sp = rows('SummonerSpells Table')[0];
  if (sp) { b.spells = sp.imgs.map((i) => i.id); b.spellsStats = { pick: pct(sp.tds[1]), win: pct(sp.tds[2]), games: games(sp.tds[1]) }; }
  const sk = rows('SkillOrder Table')[0];
  if (sk) { const s = sk.strongs.filter((x) => /^[QWER]$/.test(x)); b.skillMax = s.slice(0, 3).join(' > '); b.skillPath = s.slice(3).join(''); }
  const st = rows('Items Table')[0];
  if (st) {
    const $ = cheerio.load('');
    b.start = [];
    // Anzahl steht als kleine Zahl im Icon (z. B. 2× Heiltrank)
    const cnt = parseInt((st.tds[0] || '').replace(/\D/g, '')) || 1;
    st.imgs.forEach((im, k) => { const n = st.imgs.length === 1 ? cnt : 1; for (let x = 0; x < n; x++) b.start.push({ id: im.id, name: im.name }); });
  }
  const bo = rows('Boots Table')[0];
  if (bo) b.boots = bo.imgs.map((i) => ({ id: i.id, name: i.name }))[0];
  const su = rows('Support Table', 2);
  if (su.length) b.supportItem = su.map((r) => ({ id: r.imgs[0]?.id, name: (r.tds[0] || '').replace(/\d.*$/, '').trim(), pick: pct(r.tds[0]) }))
    .filter((x) => x.id && (x.pick == null || x.pick >= 10));
  const co = rows('Builds Table', 3);
  if (co.length) {
    b.core = co[0].imgs.map((i) => ({ id: i.id, name: i.name }));
    b.coreStats = { pick: pct(co[0].tds[1]), win: pct(co[0].tds[2]), games: games(co[0].tds[1]) };
  }
  const sit = [];
  for (const d of ['Depth 4 Items Table', 'Depth 5 Items Table', 'Depth 6 Items Table']) {
    for (const r of rows(d, 3)) for (const im of r.imgs) if (!sit.some((x) => x.id === im.id) && !(b.core || []).some((x) => x.id === im.id)) sit.push({ id: im.id, name: im.name });
  }
  b.situational = sit.slice(0, 5);

  const rsc = decodeRsc(html);
  const rp = objsWithKey(rsc, 'primary_rune').filter((o) => Array.isArray(o.builds))[0];
  if (rp && rp.builds[0]) {
    const page = rp.builds[0];
    const act = (x) => (x || []).flat().filter((r) => r && r.isActive).map((r) => ({ id: r.id, name: r.name }));
    const main = act(page.main_runes);
    b.runes = {
      primaryStyle: page.primary_perk_style?.name, subStyle: page.perk_sub_style?.name,
      primaryStyleId: page.primary_perk_style?.id, subStyleId: page.perk_sub_style?.id,
      shardIds: act(page.shards).map((s) => s.id),
      keystone: main[0], primary: main.slice(1), secondary: act(page.sub_runes), shards: act(page.shards).map((s) => s.name),
      pick: rp.pick_rate != null ? Math.round(rp.pick_rate * 1000) / 10 : null, win: rp.win_rate != null ? Math.round(rp.win_rate * 1000) / 10 : null
    };
  }
  const posObj = objsWithKey(rsc, 'positions').find((o) => Array.isArray(o.positions) && o.position);
  return { build: b, positions: posObj?.positions || [], position: posObj?.position };
}

(async () => {
  const max = parseInt(process.argv[2] || '9999');
  const v = (await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json())[0];
  const champs = Object.values((await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/champion.json`)).json()).data);
  const result = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { champions: {} };
  result.ddragon = v;
  let n = 0;
  for (const ch of champs) {
    if (n++ >= max) break;
    if (result.champions[ch.id]?.done) continue;
    const slugs = [...new Set([ch.id.toLowerCase(), ch.name.toLowerCase().replace(/[^a-z0-9]/g, '')])];
    let page = null, slug;
    for (slug of slugs) { page = await get(`https://op.gg/lol/champions/${slug}/build`); await sleep(1500); if (page) break; }
    if (!page) { log(`FAIL ${ch.id}`); continue; }
    const first = parse(page.html);
    const entry = { name: ch.name, slug, main: first.position, positions: first.positions, roles: {} };
    if (first.position) entry.roles[first.position] = first.build;
    for (const p of first.positions) {
      const key = POS[(p.name || '').toLowerCase()] || (p.name || '').toLowerCase();
      if (!key || entry.roles[key]) continue;
      if (parseFloat(p.percentage) < 8) continue;
      const pg = await get(`https://op.gg/lol/champions/${slug}/build/${key}`); await sleep(1500);
      if (pg) entry.roles[key] = parse(pg.html).build;
    }
    entry.done = true;
    result.champions[ch.id] = entry;
    fs.writeFileSync(OUT, JSON.stringify(result));
    log(`OK ${ch.id} main=${entry.main} roles=${Object.keys(entry.roles).join(',')} core=${(entry.roles[entry.main]?.core || []).map((x) => x.name).join(' > ')}`);
  }
  log('DONE');
})();
