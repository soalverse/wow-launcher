const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

// code = what Battle.net's --exec="launch X" expects. A code can cover several builds of the game,
// and Battle.net opens whichever one is selected there. uid = Blizzard's product id.
const GAMES = {
  retail: { code: 'WoW', builds: [{ uid: 'wow', folder: '_retail_', exe: 'Wow.exe' }] },
  classic: { code: 'WoWC', builds: [
    { uid: 'wow_classic', folder: '_classic_', exe: 'WowClassic.exe' },
    { uid: 'wow_classic_era', folder: '_classic_era_', exe: 'WowClassic.exe' },
    { uid: 'wow_anniversary', folder: '_anniversary_', exe: 'WowClassic.exe' },
  ] },
  forever: { code: 'WoWF', builds: [{ uid: 'wowf', folder: '_forever_', exe: 'Wow.exe' }] },
};
const RESEND_MS = 15000;
const MAX_SENDS = 3;
const START_MS = 120000; // for the game to open, once Battle.net is ready
const SIGN_IN_MS = 300000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { windowsHide: true }, (err, out) => resolve(err ? '' : out));
});

async function findBattleNet() {
  const out = await run('reg', ['query', 'HKCR\\battlenet\\shell\\open\\command', '/ve']);
  const found = process.env.WOWLAUNCHER_BATTLENET || out.match(/"([^"]+\.exe)"/i)?.[1];
  const fallback = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Battle.net', 'Battle.net.exe');
  return [found, fallback].find((p) => p && fs.existsSync(p));
}

// The installed builds of a game. Battle.net keeps install paths as plain text in its product.db.
function findBuilds(game) {
  let db = '';
  try { db = fs.readFileSync(path.join(process.env.ProgramData, 'Battle.net', 'Agent', 'product.db'), 'utf8'); } catch {}
  const roots = [...new Set(db.match(/[A-Z]:[\\/][^\x00-\x1f\ufffd]+/g) || [])];
  return roots.flatMap((root) => game.builds.map((build) => ({ ...build, root, dir: path.join(root, build.folder) })))
    .filter(({ dir, exe }) => fs.existsSync(path.join(dir, exe)));
}

const pickGame = (choice) => GAMES[choice] || GAMES.retail;

// Retail and Forever are both called Wow.exe, so the folder it runs from matters too.
// unsure = the answer when Windows won't say which folder a program runs from.
async function isRunning(dir, exe, unsure) {
  const out = await run('tasklist', ['/FI', `IMAGENAME eq ${exe}`, '/NH', '/FO', 'CSV']);
  if (!out.toLowerCase().includes(`"${exe.toLowerCase()}"`)) return false;
  const list = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "Name='${exe}'" | ForEach-Object { "at:$($_.ExecutablePath)" }`;
  const running = (await run('powershell.exe', ['-NoProfile', '-Command', list])).split(/\r?\n/).filter((line) => line.startsWith('at:')).map((line) => line.slice(3));
  if (running.some((file) => file && path.dirname(path.resolve(file)).toLowerCase() === path.resolve(dir).toLowerCase())) return true;
  return running.includes('') && unsure;
}

const anyRunning = async (builds) => {
  for (const { dir, exe } of builds) if (await isRunning(dir, exe, true)) return true; // better to do nothing than to open it twice
  return false;
};

function parseTable(text) {
  const [head, ...rows] = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  const keys = (head || '').split('|').map((k) => k.split('!')[0]);
  return rows.map((r) => Object.fromEntries(r.split('|').map((v, i) => [keys[i], v])));
}

function fetchLiveVersion(region, uid) {
  return new Promise((resolve) => {
    const req = http.get(`http://${region}.patch.battle.net:1119/${uid}/versions`, { timeout: 4000 }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve(parseTable(body).find((r) => r.Region === region)?.VersionsName));
      res.on('error', () => resolve(undefined));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(undefined));
  });
}

// Unknown (offline, unreadable file) counts as "no update" so it never blocks a launch.
async function needsUpdate({ root, uid }) {
  try {
    const rows = parseTable(fs.readFileSync(path.join(root, '.build.info'), 'utf8'));
    const mine = rows.find((r) => r.Product === uid);
    const live = mine && await fetchLiveVersion(mine.Branch, uid);
    return Boolean(live && live !== mine.Version);
  } catch { return false; }
}

// Battle.net's log says when someone signs in, and when it accepts a launch. Any WoW counts as
// accepted, so having a test version selected there can't make us open the game again and again.
const SIGNED_IN = /Logged into Battle\.net successfully/;
const LAUNCHED = /LaunchBinary: uid=wow/;
function logShows(text, what, sinceMs) {
  return text.split('\n').some((line) => {
    const m = what.test(line) && line.match(/^\w (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d\.\d{3})/);
    return Boolean(m) && Date.parse(`${m[1]}T${m[2]}Z`) >= sinceMs;
  });
}

function battleNetLogs(sinceMs) {
  try {
    const dir = path.join(process.env.LOCALAPPDATA, 'Battle.net', 'Logs');
    return fs.readdirSync(dir)
      .filter((f) => /^battle\.net-.*\.log$/.test(f))
      .map((f) => path.join(dir, f))
      .filter((f) => fs.statSync(f).mtimeMs >= sinceMs)
      .map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  } catch { return ''; }
}

function startBattleNet(exe, args) {
  const child = spawn(exe, args, { argv0: `"${exe}"`, detached: true, stdio: 'ignore', windowsVerbatimArguments: true });
  child.on('error', () => {});
  child.unref();
}

// Returns: running | launched | update | notfound | signin | timeout
async function launch(choice, onStatus = () => {}) {
  const game = pickGame(choice);
  const bnet = await findBattleNet();
  const builds = findBuilds(game);
  if (!bnet || !builds.length) return 'notfound';
  if (await anyRunning(builds)) return 'running';

  const command = [`--exec="launch ${game.code}"`];
  const outdated = await Promise.all(builds.map(needsUpdate));
  if (outdated.every(Boolean)) {
    startBattleNet(bnet, command); // selects WoW in Battle.net, ready for the Update click
    return 'update';
  }

  onStatus('starting');
  const started = Date.now();
  let readyAt = (await isRunning(path.dirname(bnet), path.basename(bnet), false)) ? started : 0;
  let sentAt = Date.now();
  let sends = 1;
  startBattleNet(bnet, command);
  while (Date.now() - (readyAt || started) < (readyAt ? START_MS : SIGN_IN_MS)) {
    await sleep(1000);
    if (await anyRunning(builds)) return 'launched';
    const log = battleNetLogs(started);
    if (!readyAt) {
      // Battle.net was closed. Someone may be typing a password, so leave it alone until they're in.
      if (logShows(log, SIGNED_IN, started)) { readyAt = Date.now(); sentAt = readyAt - RESEND_MS + 5000; onStatus('starting'); } else if (Date.now() - started > RESEND_MS) onStatus('signin');
    } else if (!logShows(log, LAUNCHED, started) && sends < MAX_SENDS && Date.now() - sentAt >= RESEND_MS) {
      startBattleNet(bnet, command); // the command that opens Battle.net can get lost, so ask again
      sentAt = Date.now();
      sends++;
    }
  }
  return readyAt ? 'timeout' : 'signin';
}

module.exports = { launch, logShows, SIGNED_IN, LAUNCHED, needsUpdate, parseTable, findBuilds, pickGame };
