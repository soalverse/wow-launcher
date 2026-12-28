// src/swap.js
var { execFileSync, spawn } = require("node:child_process");
var fs = require("node:fs");
var path = require("node:path");
var { folder, work, version, app } = JSON.parse(process.argv[2]);
var START_MS = Number(process.env.DECK_UPDATE_WAIT_MS) || 6e4;
var fresh = path.join(work, "new", path.basename(folder));
var old = path.join(work, "old");
var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
var finish = (ok, reason) => {
  fs.rmSync(path.join(work, "waiting"), { force: true });
  fs.writeFileSync(path.join(work, "result.json"), JSON.stringify({ version, ok, reason }));
};
function running() {
  if (app.file.endsWith(".js")) return fs.readFileSync(`${app.file}.log`, "utf8").trim().split("\n").map(Number).filter(alive);
  const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", "Get-Process | Where-Object { $_.Path -eq $env:DECK_FILE } | ForEach-Object { $_.Id }"], { env: { ...process.env, DECK_FILE: app.file }, windowsHide: true, timeout: 2e4 });
  return String(out).split(/\s+/).filter(Boolean).map(Number);
}
async function close(pids) {
  for (const pid of pids) try {
    process.kill(pid);
  } catch {
  }
  for (let i = 0; pids.some(alive) && i < 50; i++) await sleep(200);
  await sleep(1e3);
  return !pids.some(alive);
}
function open() {
  const [command, args] = app.file.endsWith(".js") ? [process.execPath, [app.file]] : ["explorer.exe", [app.file]];
  spawn(command, args, { cwd: path.dirname(app.file), detached: true, stdio: "ignore" }).unref();
}
async function move(from, to) {
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (i >= 60) throw error;
    }
    await sleep(250);
  }
}
async function putBack() {
  if (fs.existsSync(folder)) await move(folder, path.join(work, `failed-${Date.now()}`));
  await move(old, folder);
}
(async () => {
  await sleep(1500);
  if (!await close([app.pid])) {
    finish(false, "The deck software didn't close, so nothing was changed.");
    return;
  }
  try {
    await move(folder, old);
    try {
      await move(fresh, folder);
    } catch (error) {
      await putBack();
      throw error;
    }
  } catch {
    finish(false, "The plugin folder was in use, so nothing was changed.");
    open();
    return;
  }
  open();
  const until = Date.now() + START_MS;
  const started = () => fs.existsSync(path.join(work, "started"));
  while (!started() && Date.now() < until) await sleep(250);
  if (started()) {
    finish(true);
    return;
  }
  let now = [];
  try {
    now = running();
  } catch {
  }
  if (!now.length) {
    finish(true);
    return;
  }
  if (!await close(now)) {
    finish(false, "The new version didn't start, and the deck software didn't close.");
    return;
  }
  try {
    await putBack();
    finish(false, "The new version didn't start, so your old one was put back.");
  } finally {
    open();
  }
})().catch(() => {
});
