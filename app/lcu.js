// Verbindung zum LoL-Client (LCU-API, lokal). Wird von Tools wie Blitz/Mobalytics genauso für den Runen-Import genutzt.
const https = require('https');
const fs = require('fs');
const { execFile } = require('child_process');

let creds = null; // { port, token }

function fromCommandLine() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(null);
    execFile('powershell.exe', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"name='LeagueClientUx.exe'\" | Select-Object -ExpandProperty CommandLine"],
      { windowsHide: true, timeout: 5000 }, (err, out) => {
        if (err || !out) return resolve(null);
        const port = out.match(/--app-port=(\d+)/)?.[1];
        const token = out.match(/--remoting-auth-token=([\w-]+)/)?.[1];
        resolve(port && token ? { port, token } : null);
      });
  });
}

function fromLockfile() {
  const paths = [
    'C:\\Riot Games\\League of Legends\\lockfile',
    'D:\\Riot Games\\League of Legends\\lockfile',
    'C:\\Program Files\\Riot Games\\League of Legends\\lockfile',
    process.env.LOL_LOCKFILE
  ].filter(Boolean);
  for (const p of paths) {
    try {
      const [, , port, token] = fs.readFileSync(p, 'utf8').split(':');
      if (port && token) return { port, token };
    } catch {}
  }
  return null;
}

async function connect() {
  creds = fromLockfile() || (await fromCommandLine());
  return !!creds;
}

function request(method, path, body) {
  return new Promise((resolve) => {
    if (!creds) return resolve({ ok: false, status: 0 });
    const data = body ? JSON.stringify(body) : null;
    const req = https.request({
      host: '127.0.0.1', port: creds.port, path, method,
      rejectUnauthorized: false, // lokales, selbstsigniertes Riot-Zertifikat
      timeout: 3000,
      headers: {
        Authorization: 'Basic ' + Buffer.from('riot:' + creds.token).toString('base64'),
        'Content-Type': 'application/json', Accept: 'application/json',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {})
      }
    }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        let json = null; try { json = d ? JSON.parse(d) : null; } catch {}
        resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data: json });
      });
    });
    req.on('error', () => { creds = null; resolve({ ok: false, status: 0 }); });
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 0 }); });
    if (data) req.write(data);
    req.end();
  });
}

async function ensure() { if (!creds) await connect(); return !!creds; }

// Phase + Champ-Auswahl
async function state() {
  if (!(await ensure())) return { client: false };
  const ph = await request('GET', '/lol-gameflow/v1/gameflow-phase');
  if (!ph.ok) return { client: false };
  const out = { client: true, phase: ph.data };
  if (ph.data === 'ChampSelect') {
    const s = await request('GET', '/lol-champ-select/v1/session');
    if (s.ok && s.data) {
      const d = s.data;
      const me = (d.myTeam || []).find((p) => p.cellId === d.localPlayerCellId);
      if (me) { out.championId = me.championId || me.championPickIntent || 0; out.position = me.assignedPosition || ''; }
      // Teams, Banns und Phase für die Bann-Empfehlung
      out.myTeam = (d.myTeam || []).map((p) => ({ cellId: p.cellId, me: p.cellId === d.localPlayerCellId, championId: p.championId || 0, intent: p.championPickIntent || 0, position: p.assignedPosition || '' }));
      out.theirTeam = (d.theirTeam || []).map((p) => ({ championId: p.championId || 0, position: p.assignedPosition || '' }));
      const acts = (d.actions || []).flat();
      out.bans = [...new Set([...(d.bans?.myTeamBans || []), ...(d.bans?.theirTeamBans || []),
        ...acts.filter((a) => a.type === 'ban' && a.completed).map((a) => a.championId)].filter((x) => x > 0))];
      const mine = acts.find((a) => a.actorCellId === d.localPlayerCellId && a.isInProgress);
      out.myTurn = mine ? mine.type : '';
      out.timerPhase = d.timer?.phase || '';
    }
  }
  return out;
}

async function importRunes(page) {
  if (!(await ensure())) return { ok: false, msg: 'LoL-Client nicht gefunden.' };
  const pages = await request('GET', '/lol-perks/v1/pages');
  if (!pages.ok) return { ok: false, msg: 'Runenseiten konnten nicht gelesen werden.' };
  for (const p of pages.data || []) {
    if (p.isDeletable && String(p.name).startsWith('Overlay:')) await request('DELETE', `/lol-perks/v1/pages/${p.id}`);
  }
  let r = await request('POST', '/lol-perks/v1/pages', { ...page, current: true });
  if (!r.ok) {
    // Alle Seiten belegt: aktuelle (editierbare) Seite ersetzen
    const cur = await request('GET', '/lol-perks/v1/currentpage');
    if (cur.ok && cur.data?.isDeletable) {
      await request('DELETE', `/lol-perks/v1/pages/${cur.data.id}`);
      r = await request('POST', '/lol-perks/v1/pages', { ...page, current: true });
    }
  }
  return r.ok ? { ok: true, msg: 'Runen übernommen' } : { ok: false, msg: `Import fehlgeschlagen (${r.status}). Ist eine Runenseite frei?` };
}

async function setSpells(spell1Id, spell2Id) {
  if (!(await ensure())) return { ok: false, msg: 'LoL-Client nicht gefunden.' };
  const r = await request('PATCH', '/lol-champ-select/v1/session/my-selection', { spell1Id, spell2Id });
  return r.ok ? { ok: true, msg: 'Zauber übernommen' } : { ok: false, msg: 'Zauber nur in der Champ-Auswahl möglich.' };
}

module.exports = { state, importRunes, setSpells, _setCreds: (c) => (creds = c) };
