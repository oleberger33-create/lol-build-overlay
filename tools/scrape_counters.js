// Holt Matchup-Daten (Siegrate des Champs gegen jeden Lane-Gegner) und die Rollen-Tierlisten (Win/Pick/Ban) von op.gg
const fs = require('fs');
const cheerio = require('cheerio');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG = '/home/claude/scrape/counters.log';
const OUT = '/home/claude/scrape/counters.json';
const log = (s) => fs.appendFileSync(LOG, s + '\n');

async function get(url) {
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US' } });
      if (r.status === 200) return await r.text();
      if (r.status === 404) return null;
      log(`  HTTP ${r.status} ${url}`);
    } catch (e) { log(`  ERR ${e.message}`); }
    await sleep(4000 * (a + 1));
  }
  return null;
}
function decode(html) {
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g; let m, out = '';
  while ((m = re.exec(html))) { try { out += JSON.parse(m[1]); } catch {} }
  return out;
}
const pct = (s) => { const m = (s || '').match(/(\d{1,3}(?:\.\d+)?)%/); return m ? parseFloat(m[1]) : null; };

(async () => {
  const builds = JSON.parse(fs.readFileSync('/home/claude/scrape/builds2.json', 'utf8')).champions;
  const out = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { tiers: {}, counters: {} };
  // Tierlisten je Rolle
  for (const role of ['top', 'jungle', 'mid', 'adc', 'support']) {
    if (out.tiers[role]) continue;
    const html = await get(`https://op.gg/lol/champions?position=${role}`); await sleep(1500);
    if (!html) { log(`FAIL tier ${role}`); continue; }
    const $ = cheerio.load(html);
    const rows = [];
    $('table').first().find('tbody tr').each((_, tr) => {
      const href = $(tr).find('a').attr('href') || '';
      const key = (href.match(/\/champions\/([^/]+)\//) || [])[1];
      const td = $(tr).find('td').map((_, x) => $(x).text().trim()).get();
      if (key) rows.push([key, pct(td[4]), pct(td[5]), pct(td[6])]);
    });
    out.tiers[role] = rows; // [opgg-key, win, pick, ban]
    log(`TIER ${role} ${rows.length}`);
    fs.writeFileSync(OUT, JSON.stringify(out));
  }
  // Matchups je Champ und Rolle
  for (const [id, c] of Object.entries(builds)) {
    for (const role of Object.keys(c.roles || {})) {
      const k = `${id}|${role}`;
      if (out.counters[k]) continue;
      const html = await get(`https://op.gg/lol/champions/${c.slug}/counters/${role}`); await sleep(1400);
      if (!html) { log(`FAIL ${k}`); continue; }
      const s = decode(html);
      const re = /\{"play":(\d+),"win":(\d+),"win_rate":([\d.]+),"champion":\{"image_url":"[^"]*","name":"([^"]+)","key":"([^"]+)"\}\}/g;
      let m; const list = [];
      while ((m = re.exec(s))) if (!list.some((x) => x[0] === m[5])) list.push([m[5], +m[1], +m[3]]);
      out.counters[k] = list; // [opgg-key, Spiele, eigene Siegrate in %]
      log(`OK ${k} ${list.length}`);
      fs.writeFileSync(OUT, JSON.stringify(out));
    }
  }
  log('DONE');
})();
