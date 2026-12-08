const { app, BrowserWindow, globalShortcut, ipcMain, screen, shell, Tray, Menu, nativeImage, net } = require('electron');
const os = require('os');
const { spawn } = require('child_process');
const REPO = 'oleberger33-create/lol-build-overlay';
const path = require('path');
const fs = require('fs');
const https = require('https');
const lcu = require('./lcu');

if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('de.ole.lolbuildoverlay');

let win, tray;
const userDir = () => app.getPath('userData');
const statePath = () => path.join(userDir(), 'window.json');
const userBuilds = () => path.join(userDir(), 'builds.json');
const bundledBuilds = path.join(__dirname, 'builds.json');
const remoteBuilds = () => path.join(userDir(), 'remote-builds.json');
const ICON = path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png');

// Fensterpositionen getrennt für Panel und HUD merken
let saved = {};
try { saved = JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch {}
let mode = 'panel';
const SIZES = { panel: { w: 400, h: 720 }, hud: { w: 380, h: 250 } };
function saveBounds() {
  if (!win) return;
  saved[mode] = win.getBounds();
  try { fs.writeFileSync(statePath(), JSON.stringify(saved)); } catch {}
}
function applyMode(m) {
  if (!win || m === mode && win.__init) return;
  saveBounds();
  mode = m; win.__init = true;
  const wa = screen.getPrimaryDisplay().workArea;
  const keep = saved[m] && saved[m].height >= SIZES[m].h - 10 ? saved[m] : (saved[m] ? { ...saved[m], height: SIZES[m].h } : null);
  const b = keep || {
    width: SIZES[m].w, height: SIZES[m].h,
    x: wa.x + wa.width - SIZES[m].w - 20,
    y: m === 'hud' ? wa.y + 60 : wa.y + 60
  };
  win.setBounds(b);
  win.webContents.send('mode', m);
}

function createWindow() {
  win = new BrowserWindow({
    width: SIZES.panel.w, height: SIZES.panel.h, minWidth: 300, minHeight: 150,
    frame: false, transparent: true, resizable: true, skipTaskbar: false,
    alwaysOnTop: true, hasShadow: false, show: false,
    title: 'LoL Build Overlay',
    icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile('index.html');
  win.once('ready-to-show', () => { applyMode('panel'); win.showInactive(); });
  win.on('moved', saveBounds);
  win.on('resized', saveBounds);
}

function toggleVisible() {
  if (win.isVisible()) win.hide(); else { win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); }
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray.png')).resize({ width: 16, height: 16 }));
  tray.setToolTip('LoL Build Overlay');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Anzeigen / Ausblenden   Strg+Shift+L', click: toggleVisible },
    { label: 'Durchklicken an/aus   Strg+Shift+K', click: () => setClickThrough(!clickThrough) },
    { label: 'Panel ↔ HUD   Strg+Shift+J', click: () => win.webContents.send('toggle-mode') },
    { label: 'Auf Bildschirm verschieben', submenu: screen.getAllDisplays().map((d, i) => ({ label: `Bildschirm ${i + 1} (${d.size.width}×${d.size.height})${d.id === screen.getPrimaryDisplay().id ? ' – Haupt' : ''}`, click: () => moveToDisplay(d) })) },
    { label: 'Nach Updates suchen', click: () => checkUpdate(true) },
    { type: 'separator' },
    { label: `Version ${app.getVersion()}`, enabled: false },
    { label: 'Fensterpositionen zurücksetzen', click: () => { saved = {}; win.__init = false; applyMode(mode); } },
    { label: 'Beenden', click: () => app.quit() }
  ]));
  tray.on('click', toggleVisible);
}

function moveToDisplay(d) {
  const b = win.getBounds(); const wa = d.workArea;
  win.setBounds({ ...b, x: wa.x + wa.width - b.width - 20, y: wa.y + 60 });
  win.showInactive(); saveBounds();
}

let clickThrough = false;
function setClickThrough(on) {
  clickThrough = on;
  win.setIgnoreMouseEvents(on, { forward: true });
  win.webContents.send('clickthrough', on);
}

function registerHotkeys() {
  globalShortcut.register('CommandOrControl+Shift+L', toggleVisible);
  globalShortcut.register('CommandOrControl+Shift+K', () => setClickThrough(!clickThrough));
  globalShortcut.register('CommandOrControl+Shift+J', () => win.webContents.send('toggle-mode'));
  globalShortcut.register('CommandOrControl+Shift+Right', () => win.webContents.send('nav', 1));
  globalShortcut.register('CommandOrControl+Shift+Left', () => win.webContents.send('nav', -1));
}

// ---- Riot Live Client Data API (offiziell, lokal, nur während einer Partie) ----
function getLive(p) {
  return new Promise((resolve) => {
    const req = https.get({ host: '127.0.0.1', port: 2999, path: p, rejectUnauthorized: false, timeout: 1500 }, (res) => {
      let d = ''; res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

async function pollLive() {
  const ap = await getLive('/liveclientdata/activeplayer');
  if (!ap || typeof ap !== 'object' || !ap.abilities) return null;
  const meName = (ap.riotId || ap.summonerName || '').toLowerCase();
  const list = await getLive('/liveclientdata/playerlist');
  const me = Array.isArray(list) && list.find((x) => {
    const rid = (x.riotId || (x.riotIdGameName ? `${x.riotIdGameName}#${x.riotIdTagLine}` : '')).toLowerCase();
    return [rid, (x.summonerName || '').toLowerCase(), (x.riotIdGameName || '').toLowerCase()].some((n) => n && (n === meName || meName.startsWith(n + '#')));
  });
  if (!me) return null;
  // Spielzeit + Ziel-Ereignisse (für alle Spieler sichtbare Ansagen)
  const stats = await getLive('/liveclientdata/gamestats');
  const ev = await getLive('/liveclientdata/eventdata');
  const teams = {};
  for (const p of list) for (const n of [p.riotIdGameName, p.summonerName, (p.riotId || '').split('#')[0]]) if (n) teams[n] = p.team;
  const events = (ev?.Events || []).filter((e) => /^(DragonKill|BaronKill|HeraldKill|HordeKill|GameStart)$/.test(e.EventName))
    .map((e) => ({ n: e.EventName, t: e.EventTime, type: e.DragonType || '', team: teams[e.KillerName] || '' }));
  const raw = me.rawChampionName || '';
  return {
    champion: raw.includes('_') ? raw.split('_').pop() : me.championName,
    position: me.position || '',
    level: ap.level,
    abilities: Object.fromEntries(['Q', 'W', 'E', 'R'].map((k) => [k, ap.abilities?.[k]?.abilityLevel || 0])),
    items: (me.items || []).map((i) => String(i.itemID)),
    team: me.team || '',
    gameTime: stats?.gameTime || 0,
    mapNumber: stats?.mapNumber || 0,
    gameMode: stats?.gameMode || '',
    events
  };
}

let lastSent = '';
async function poll() {
  let msg;
  const live = await pollLive();
  if (live) msg = { state: 'ingame', ...live };
  else {
    const s = await lcu.state();
    if (s.client && s.phase === 'ChampSelect') msg = { ...s, state: 'champselect' };
    else msg = { state: s.client ? 'client' : 'offline', phase: s.phase };
  }
  const key = JSON.stringify(msg);
  if (key !== lastSent) { lastSent = key; win?.webContents.send('game', msg); }
}

function newestBuildsPath() {
  if (fs.existsSync(userBuilds())) return userBuilds(); // eigene Änderungen haben Vorrang
  try {
    const r = JSON.parse(fs.readFileSync(remoteBuilds(), 'utf8'));
    const b = JSON.parse(fs.readFileSync(bundledBuilds, 'utf8'));
    if ((r.dataVersion || '') > (b.dataVersion || '')) return remoteBuilds();
  } catch {}
  return bundledBuilds;
}
ipcMain.handle('get-builds', () => {
  const p = newestBuildsPath();
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { return { error: `Fehler in ${p}: ${e.message}`, champions: {} }; }
});
ipcMain.handle('open-builds', () => {
  if (!fs.existsSync(userBuilds())) fs.copyFileSync(bundledBuilds, userBuilds());
  return shell.openPath(userBuilds());
});
ipcMain.handle('reset-builds', () => { try { fs.unlinkSync(userBuilds()); } catch {} return true; });
ipcMain.handle('import-runes', (_e, page) => lcu.importRunes(page));
ipcMain.handle('set-spells', (_e, a, b) => lcu.setSpells(a, b));
// ---------- Updates (GitHub Releases) ----------
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
let pendingUpdate = null;
async function checkUpdate(manual) {
  try {
    const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'LoL-Build-Overlay', Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rel = await r.json();
    const v = String(rel.tag_name || '').replace(/^v/, '');
    const asset = (rel.assets || []).find((a) => /Setup.*\.exe$/i.test(a.name));
    if (v && asset && newer(v, app.getVersion())) {
      pendingUpdate = { version: v, url: asset.browser_download_url, size: asset.size, notes: rel.body || '' };
      win?.webContents.send('update', { state: 'available', version: v, notes: pendingUpdate.notes });
    } else if (manual) win?.webContents.send('update', { state: 'none', version: app.getVersion() });
  } catch (e) { if (manual) win?.webContents.send('update', { state: 'error', msg: 'Update-Server nicht erreichbar.' }); }
  await checkData();
}
async function checkData() {
  try {
    const r = await net.fetch(`https://raw.githubusercontent.com/${REPO}/main/builds.json`, { headers: { 'User-Agent': 'LoL-Build-Overlay' } });
    if (!r.ok) return;
    const txt = await r.text(); const remote = JSON.parse(txt);
    const cur = JSON.parse(fs.readFileSync(newestBuildsPath(), 'utf8'));
    if ((remote.dataVersion || '') > (cur.dataVersion || '') && remote.champions) {
      fs.writeFileSync(remoteBuilds(), txt);
      win?.webContents.send('builds-updated', remote.patch);
    }
  } catch {}
}
ipcMain.handle('install-update', async () => {
  if (!pendingUpdate || !/^https:\/\/github\.com\//.test(pendingUpdate.url)) return { ok: false, msg: 'Kein Update gefunden.' };
  try {
    const r = await net.fetch(pendingUpdate.url, { headers: { 'User-Agent': 'LoL-Build-Overlay' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const total = Number(r.headers.get('content-length')) || pendingUpdate.size || 0;
    const file = path.join(os.tmpdir(), `LoL-Build-Overlay-Setup-${pendingUpdate.version}.exe`);
    const out = fs.createWriteStream(file); const reader = r.body.getReader(); let got = 0, last = 0;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      out.write(Buffer.from(value)); got += value.length;
      const pct = total ? Math.floor(got / total * 100) : 0;
      if (pct !== last) { last = pct; win?.webContents.send('update', { state: 'downloading', pct }); }
    }
    await new Promise((res) => out.end(res));
    win?.webContents.send('update', { state: 'installing' });
    spawn(file, ['/S'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 800);
    return { ok: true };
  } catch (e) { return { ok: false, msg: 'Download fehlgeschlagen: ' + e.message }; }
});
ipcMain.handle('app-version', () => app.getVersion());
ipcMain.on('set-mode', (_e, m) => applyMode(m));
ipcMain.on('set-clickthrough', (_e, on) => setClickThrough(on));
ipcMain.on('open-url', (_e, u) => { if (/^https:\/\/(mobalytics\.gg|op\.gg|www\.op\.gg)\//.test(u)) shell.openExternal(u); });
ipcMain.on('quit', () => app.quit());
ipcMain.on('minimize', () => win.hide());

app.whenReady().then(() => {
  createWindow();
  createTray();
  registerHotkeys();
  setInterval(poll, 3000);
  setTimeout(poll, 800);
  setTimeout(() => checkUpdate(false), 8000);
  setInterval(() => checkUpdate(false), 6 * 60 * 60 * 1000);
});
app.on('second-instance', () => { win?.showInactive(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());

// Nur für Tests: OVERLAY_SHOT=datei.png erzeugt einen Screenshot und beendet
if (process.env.OVERLAY_SHOT) {
  if (process.env.OVERLAY_JS) app.whenReady().then(() => setTimeout(() => win.webContents.executeJavaScript(process.env.OVERLAY_JS), 5000));
  app.whenReady().then(() => setTimeout(async () => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(process.env.OVERLAY_SHOT, img.toPNG());
    app.quit();
  }, parseInt(process.env.OVERLAY_DELAY || '9000')));
}
if (process.env.OVERLAY_LCU) lcu._setCreds(JSON.parse(process.env.OVERLAY_LCU));
