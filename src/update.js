// One-click updates, the same file in each Soalverse plugin. When the options are open, it asks GitHub for the newest
// version. On a click it downloads that version and checks it, then swap.js closes the deck software and changes the folder.
const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FOLDER = path.join(__dirname, '..');
const WORK = path.join(FOLDER, '..', '..', 'soalverse-updates', path.basename(FOLDER)); // next to the plugins folder, so swapping is only a rename
const LOOK_AGAIN_MS = 30 * 60000;
const MAX_BYTES = 20e6;
const BY_HAND = 'Nothing was changed. You can still download it from GitHub.';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const parts = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version || '')?.slice(1).map(Number);
function isNewer(version, than) {
  const [a, b] = [parts(version), parts(than)];
  const at = a && b ? a.findIndex((n, i) => n !== b[i]) : -1;
  return at >= 0 && a[at] > b[at];
}

// The deck software this plugin runs in. It has to be the one that owns the Node we're running on.
function deckApp() {
  if (process.env.DECK_APP) return Promise.resolve(JSON.parse(process.env.DECK_APP));
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Process -Id ${process.ppid}).Path`], { windowsHide: true, timeout: 10000 }, (error, out) => {
      const file = error ? '' : out.trim();
      const owns = file && process.execPath.toLowerCase().startsWith(`${path.dirname(file).toLowerCase()}${path.sep}`);
      resolve(owns ? { pid: process.ppid, file } : null);
    });
  });
}

// The newest published version, or null if GitHub can't be reached or the release has no checked download.
async function newest(repo) {
  const api = process.env.DECK_UPDATE_API || 'https://api.github.com';
  const from = process.env.DECK_UPDATE_API || 'https://github.com';
  const answer = await fetch(`${api}/repos/${repo}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'deck-plugin-updater' }, signal: AbortSignal.timeout(10000) });
  if (!answer.ok) return null;
  const { tag_name: tag, assets = [] } = await answer.json();
  const file = assets.find(({ name }) => name === `${repo.split('/')[1]}.zip`);
  const sum = /^sha256:([0-9a-f]{64})$/.exec(file?.digest || '')?.[1];
  if (!parts(tag) || !sum || !file.browser_download_url.startsWith(`${from}/${repo}/releases/download/`)) return null;
  return { version: parts(tag).join('.'), url: file.browser_download_url, sum };
}

async function download({ url, sum }) {
  const answer = await fetch(url, { headers: { 'user-agent': 'deck-plugin-updater' }, signal: AbortSignal.timeout(60000) });
  if (!answer.ok || Number(answer.headers.get('content-length')) > MAX_BYTES) throw new Error('download');
  const data = Buffer.from(await answer.arrayBuffer());
  if (crypto.createHash('sha256').update(data).digest('hex') !== sum) throw new Error('damaged');
  return data;
}

// Windows' own tar opens ZIPs.
const unzip = (zip, to) => new Promise((resolve, reject) => {
  execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', path.basename(zip), '-C', path.basename(to)], { cwd: path.dirname(zip), windowsHide: true, timeout: 60000 }, (error) => (error ? reject(error) : resolve()));
});

const actionsOf = ({ Actions }) => Actions.map(({ UUID }) => UUID);
// A new version has to be complete, and has to know every key the old one had, or keys on people's decks would stop working.
function isSafe(folder, version) {
  const manifest = readJson(path.join(folder, 'manifest.json'));
  const known = actionsOf(manifest);
  return manifest.Version === version && actionsOf(readJson(path.join(FOLDER, 'manifest.json'))).every((id) => known.includes(id))
    && fs.existsSync(path.join(folder, manifest.CodePath)) && manifest.Actions.every(({ PropertyInspectorPath: panel }) => !panel || fs.existsSync(path.join(folder, panel)));
}

// beforeUpdate can keep a copy of anything precious. If it throws, nothing is updated.
function updater(repo, beforeUpdate = () => {}) {
  const { Version: version } = readJson(path.join(FOLDER, 'manifest.json'));
  let latest = null;
  let lookedAt = 0;
  let busy = false;

  async function look() {
    if (latest && Date.now() - lookedAt < LOOK_AGAIN_MS) return;
    try { latest = await newest(repo); } catch { latest = null; }
    lookedAt = Date.now();
  }

  async function status() {
    await look();
    let last = null;
    try { last = readJson(path.join(WORK, 'result.json')); } catch {}
    return { type: 'update', version, latest: latest?.version || null, available: Boolean(latest && isNewer(latest.version, version)), failed: last && !last.ok && last.version === latest?.version ? last.reason : null };
  }

  async function install() {
    const failed = (reason) => ({ type: 'update-failed', reason });
    await look();
    if (!latest || !isNewer(latest.version, version)) return status();
    const app = await deckApp();
    if (!app) return failed(`The deck software couldn't be found. ${BY_HAND}`);
    const fresh = path.join(WORK, 'new');
    try {
      const data = await download(latest);
      fs.rmSync(WORK, { recursive: true, force: true });
      fs.mkdirSync(fresh, { recursive: true });
      const zip = path.join(WORK, 'new.zip');
      fs.writeFileSync(zip, data);
      await unzip(zip, fresh);
      if (!isSafe(path.join(fresh, path.basename(FOLDER)), latest.version)) throw new Error('unsafe');
    } catch (error) {
      return failed(`${error.message === 'damaged' || error.message === 'unsafe' ? "The new version didn't pass its checks." : "The new version couldn't be downloaded."} ${BY_HAND}`);
    }
    try {
      beforeUpdate();
      const script = path.join(WORK, 'swap.js');
      fs.copyFileSync(path.join(__dirname, 'swap.js'), script); // it can't run from the folder it's about to move
      fs.writeFileSync(path.join(WORK, 'waiting'), latest.version);
      spawn(process.execPath, [script, JSON.stringify({ folder: FOLDER, work: WORK, version: latest.version, app })], { cwd: WORK, detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } catch { return failed(`The update couldn't be started. ${BY_HAND}`); }
    return { type: 'updating', version: latest.version };
  }

  return {
    async answer(type) {
      if (type === 'update-status') return status();
      if (type !== 'update-install' || busy) return null;
      busy = true;
      const reply = await install();
      busy = reply.type === 'updating';
      return reply;
    },
    // Call once the deck has let us in. After an update, this is how swap.js knows the new version works.
    started() {
      setTimeout(() => {
        try { if (fs.readFileSync(path.join(WORK, 'waiting'), 'utf8') === version) fs.writeFileSync(path.join(WORK, 'started'), version); } catch {}
      }, 2000);
    },
  };
}

module.exports = { updater, isNewer, deckApp };
