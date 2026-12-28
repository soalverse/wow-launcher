// Runs by itself for up to a minute or two: closes the deck software, puts the new version of the plugin in place and opens it
// again. If the new version doesn't start, the old one goes back. The same file in each Soalverse plugin.
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { folder, work, version, app } = JSON.parse(process.argv[2]);
const START_MS = Number(process.env.DECK_UPDATE_WAIT_MS) || 60000;
const fresh = path.join(work, 'new', path.basename(folder));
const old = path.join(work, 'old');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const finish = (ok, reason) => {
  fs.rmSync(path.join(work, 'waiting'), { force: true });
  fs.writeFileSync(path.join(work, 'result.json'), JSON.stringify({ version, ok, reason }));
};

// The deck software as it's running now: after we open it again, it has a new process.
function running() {
  if (app.file.endsWith('.js')) return fs.readFileSync(`${app.file}.log`, 'utf8').trim().split('\n').map(Number).filter(alive); // in tests
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Get-Process | Where-Object { $_.Path -eq $env:DECK_FILE } | ForEach-Object { $_.Id }'], { env: { ...process.env, DECK_FILE: app.file }, windowsHide: true, timeout: 20000 });
  return String(out).split(/\s+/).filter(Boolean).map(Number);
}
async function close(pids) {
  for (const pid of pids) try { process.kill(pid); } catch {}
  for (let i = 0; pids.some(alive) && i < 50; i++) await sleep(200);
  await sleep(1000); // the plugins save and close
  return !pids.some(alive);
}
function open() {
  const [command, args] = app.file.endsWith('.js') ? [process.execPath, [app.file]] : ['explorer.exe', [app.file]];
  spawn(command, args, { cwd: path.dirname(app.file), detached: true, stdio: 'ignore' }).unref();
}
// A folder can stay locked for a moment after its plugin closes, or while a virus scanner looks at it.
async function move(from, to) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return; } catch (error) { if (i >= 60) throw error; }
    await sleep(250);
  }
}
async function putBack() {
  if (fs.existsSync(folder)) await move(folder, path.join(work, `failed-${Date.now()}`));
  await move(old, folder);
}

(async () => {
  await sleep(1500); // time to read the message in the options
  if (!await close([app.pid])) { finish(false, "The deck software didn't close, so nothing was changed."); return; }
  try {
    await move(folder, old);
    try { await move(fresh, folder); } catch (error) { await putBack(); throw error; }
  } catch {
    finish(false, 'The plugin folder was in use, so nothing was changed.');
    open();
    return;
  }
  open();
  const until = Date.now() + START_MS;
  const started = () => fs.existsSync(path.join(work, 'started'));
  while (!started() && Date.now() < until) await sleep(250);
  if (started()) { finish(true); return; }
  let now = [];
  try { now = running(); } catch {}
  if (!now.length) { finish(true); return; } // it was closed meanwhile, so there's no telling
  if (!await close(now)) { finish(false, "The new version didn't start, and the deck software didn't close."); return; }
  try { await putBack(); finish(false, "The new version didn't start, so your old one was put back."); } finally { open(); }
})().catch(() => {});
