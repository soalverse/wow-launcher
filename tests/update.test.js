// The options panel, and updating on a pretend deck from a pretend GitHub. The same file in each Soalverse plugin.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const WebSocket = require('ws');
const { isNewer } = require('../src/update');

const ROOT = path.join(__dirname, '..');
const REPO = `soalverse/${require('../package.json').name}`;
const NAME = fs.readdirSync(ROOT).find((file) => file.endsWith('.sdPlugin'));
const manifestOf = (folder) => JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
const { Actions, Version } = manifestOf(path.join(ROOT, NAME));
const NODE = process.env.DECK_NODE || process.execPath;
const TAR = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// fs.cpSync gets folder names with accents wrong in some versions of Node.
function copy(from, to) {
  if (fs.statSync(from).isFile()) { fs.copyFileSync(from, to); return; }
  fs.mkdirSync(to, { recursive: true });
  for (const file of fs.readdirSync(from)) copy(path.join(from, file), path.join(to, file));
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// Never remove or change one of these: the keys people have placed would stop working.
const KEYS = {
  'com.soalverse.deckpet.sdPlugin': ['tile', 'single', 'switch'],
  'com.soalverse.deckhelper.sdPlugin': ['cover', 'title', 'play', 'previous', 'next', 'back10', 'forward10', 'shuffle', 'repeat', 'like', 'mute', 'playlist', 'dj'],
  'com.soalverse.wowlauncher.sdPlugin': ['launch'],
}[NAME].map((id) => `${NAME.replace('.sdPlugin', '')}.${id}`);

test('no key people may have placed has gone, and the versions agree', () => {
  const ids = Actions.map(({ UUID }) => UUID);
  assert.deepEqual(KEYS.filter((id) => !ids.includes(id)), []);
  assert.equal(Version, require('../package.json').version);
});

test('newer means newer', () => {
  assert.deepEqual([['0.10.0', '0.9.9'], ['v1.0.0', '0.9.0'], ['0.7.0', '0.7.0'], ['0.6.9', '0.7.0'], ['1.0.0-beta', '0.1.0'], [undefined, '0.1.0']].map(([a, b]) => isNewer(a, b)), [true, true, false, false, false, false]);
});

// Opens the options of one key in a pretend browser.
function openPanel(action) {
  const file = path.join(ROOT, NAME, action.PropertyInspectorPath);
  const html = fs.readFileSync(file, 'utf8');
  class Item { constructor() { this.style = {}; this.options = []; this.textContent = ''; } append(item) { made.push(item); } replaceChildren(...items) { this.options = items; } add(item) { this.options.push(item); } setAttribute() {} }
  const made = [];
  const byId = Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => [id, new Item()]));
  const sent = [];
  let socket;
  const page = { document: { getElementById: (id) => byId[id], createElement: () => new Item(), body: new Item() }, Option: function (name, value) { return { name, value }; }, WebSocket: function () { this.readyState = 1; this.send = (text) => sent.push(JSON.parse(text)); socket = this; } };
  vm.createContext(page);
  for (const [, src, code] of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) vm.runInContext(src ? fs.readFileSync(path.join(path.dirname(file), src), 'utf8') : code, page);
  page.connectElgatoStreamDeckSocket(1, 'panel', 'registerPropertyInspector', '{}', JSON.stringify({ action: action.UUID, context: 'key', payload: { settings: {} } }));
  socket.onopen();
  return { byId, made, sent: () => sent.map(({ event, payload }) => payload?.type || event), last: () => sent.at(-1).payload, reply: (payload) => socket.onmessage({ data: JSON.stringify({ event: 'sendToPropertyInspector', payload }) }) };
}

test("every key's options open and offer an update", () => {
  for (const action of Actions) {
    const panel = openPanel(action);
    const [line, update, go, cancel] = panel.made.slice(1);
    assert.ok(panel.sent().includes('update-status'), action.Name);
    panel.reply({ type: 'update', version: '1.0.0', latest: '1.0.0', available: false });
    assert.deepEqual([line.textContent, update.hidden, go.hidden], ["Version 1.0.0. You're up to date.", true, true]);
    panel.reply({ type: 'update', version: '1.0.0', latest: '1.1.0', available: true });
    assert.deepEqual([line.textContent, update.hidden, go.hidden], ['Version 1.1.0 is out. You have 1.0.0.', false, true]);
    update.onclick();
    assert.deepEqual([update.hidden, go.hidden, cancel.hidden, panel.sent().includes('update-install')], [true, false, false, false]);
    go.onclick();
    assert.equal(panel.sent().at(-1), 'update-install');
    if (!action.UUID.endsWith('.playlist')) continue;
    assert.ok(panel.sent().includes('list'));
    panel.reply({ type: 'list', list: [{ uri: 'spotify:playlist:1', name: 'Mine' }], uri: '' });
    assert.deepEqual([panel.byId.playlist.hidden, panel.byId.pick.disabled, panel.byId.pick.options.map(({ name }) => name)], [false, false, ['Choose one', 'Mine']]);
    const paste = (text) => { panel.byId.link.value = text; panel.byId.link.oninput(); };
    const [id, before] = ['37i9dQZF1DXcBWIGoYBM5M', panel.sent().length];
    const good = [`https://open.spotify.com/playlist/${id}`, `  https://open.spotify.com/playlist/${id}?si=0a1b2c3d4e5f6a7b8c9d0e  `, `open.spotify.com/intl-fr/playlist/${id}`, `https://open.spotify.com/user/some.one/playlist/${id}#x`, `spotify:playlist:${id}`, `spotify:user:me:playlist:${id}`];
    for (const link of good) { paste(link); assert.deepEqual({ ...panel.last() }, { type: 'choose', uri: `spotify:playlist:${id}`, key: 'key' }, link); }
    assert.equal(panel.byId.pick.options.length, 3); // added to the list once
    panel.reply({ type: 'chosen' }); panel.reply({ type: 'failed', reason: 'Spotify is closed' }); // the list can fail after the link was saved
    assert.equal(panel.byId.message.textContent, 'Saved. Press the key to play it.');
    for (const link of [`https://open.spotify.com/album/${id}`, `https://open.spotify.com/track/${id}`, 'https://open.spotify.com/playlist/short', `https://open.spotify.com/playlist/${id}toolong`, `https://example.com/playlist/${id}`, 'hello']) { paste(link); assert.match(panel.byId.message.textContent, /isn't a playlist link/, link); }
    paste(''); assert.equal(panel.byId.message.textContent, '');
    assert.equal(panel.sent().length, before + good.length);
  }
});

// A deck with this version on it, and a GitHub with the next one. change can spoil the new version.
async function deck(t, { version = '9.9.9', change = () => {}, sum, offline } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'update é '));
  const folder = path.join(dir, 'plugins', NAME);
  copy(path.join(ROOT, NAME), folder);
  const next = path.join(dir, 'next', NAME);
  copy(path.join(ROOT, NAME), next);
  fs.writeFileSync(path.join(next, 'manifest.json'), JSON.stringify({ ...manifestOf(next), Version: version }));
  change(next);
  execFileSync(TAR, ['-a', '-cf', 'next.zip', '-C', 'next', NAME], { cwd: dir });
  const zip = fs.readFileSync(path.join(dir, 'next.zip'));
  const github = http.createServer((req, res) => {
    if (offline) { res.writeHead(500).end(); return; }
    if (req.url.endsWith('.zip')) { res.end(zip); return; }
    const url = `http://127.0.0.1:${github.address().port}/${REPO}/releases/download/v${version}/${REPO.split('/')[1]}.zip`;
    res.end(JSON.stringify({ tag_name: `v${version}`, assets: [{ name: `${REPO.split('/')[1]}.zip`, digest: `sha256:${sum || crypto.createHash('sha256').update(zip).digest('hex')}`, browser_download_url: url }] }));
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => github.on('listening', resolve));
  const app = path.join(dir, 'app.js');
  fs.copyFileSync(path.join(__dirname, 'fake-deck.js'), app);
  const save = path.join(dir, 'save.json');
  const none = path.join(dir, 'none.js');
  const env = { ...process.env, FAKE_WS: require.resolve('ws'), FAKE_PLUGIN: path.join(folder, 'plugin', 'index.js'), DECK_UPDATE_API: `http://127.0.0.1:${github.address().port}`, DECK_UPDATE_WAIT_MS: '7000', DECKPET_SAVE: save, DECKPET_MUSIC: none, DECKPET_CLI: none, DECKHELPER_HELPER: none, DECKHELPER_CLI: none };
  spawn(NODE, [app], { cwd: dir, env, stdio: 'ignore' });
  const d = { dir, folder, save, replies: [], work: path.join(dir, 'soalverse-updates', NAME) };
  d.opened = () => (fs.existsSync(`${app}.log`) ? fs.readFileSync(`${app}.log`, 'utf8').trim().split('\n').map(Number) : []);
  d.version = () => manifestOf(folder).Version;
  d.result = () => JSON.parse(fs.readFileSync(path.join(d.work, 'result.json'), 'utf8'));
  d.until = async (check, what, ms = 25000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (check()) return; } catch {} await sleep(50); } assert.fail(`never happened: ${what} ${JSON.stringify(d.replies)}`); };
  d.ask = (type) => d.panel.send(JSON.stringify({ event: 'sendToPlugin', action: KEYS[0], context: 'panel', payload: { type, key: 'key' } }));
  d.open = async () => { // the options, on whichever deck is running now
    d.replies = [];
    d.panel = new WebSocket(`ws://127.0.0.1:${fs.readFileSync(`${app}.port`, 'utf8')}`);
    d.panel.on('error', () => {});
    d.panel.on('message', (raw) => d.replies.push(JSON.parse(raw).payload));
    await new Promise((resolve) => d.panel.on('open', resolve));
    d.panel.send(JSON.stringify({ event: 'registerPropertyInspector' }));
    for (let i = 0; !d.replies.length && i < 40; i++) { d.ask('update-status'); await sleep(300); }
    return d.replies[0];
  };
  t.after(async () => { for (const pid of d.opened()) try { process.kill(pid); } catch {} github.close(); await sleep(700); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });
  await d.until(() => d.opened().length === 1, 'the deck is open');
  return d;
}
const unchanged = (d) => assert.deepEqual([d.version(), d.opened().length, alive(d.opened()[0])], [Version, 1, true]);

test('updating', { concurrency: true }, async (t) => {
  await Promise.all([
    t.test('one click puts the new version in place, even after a double click', async (t) => {
      const d = await deck(t);
      assert.deepEqual(await d.open(), { type: 'update', version: Version, latest: '9.9.9', available: true, failed: null });
      const [first] = d.opened();
      d.ask('update-install'); d.ask('update-install'); d.ask('update-install');
      await d.until(() => d.replies.some(({ type }) => type === 'updating'), 'the goodbye');
      await d.until(() => d.result().ok, 'it worked');
      assert.deepEqual([d.version(), d.opened().length, alive(first), manifestOf(path.join(d.work, 'old')).Version], ['9.9.9', 2, false, Version]);
      const { version, available } = await d.open();
      assert.deepEqual([version, available], ['9.9.9', false]);
      if (NAME.includes('deckpet')) assert.ok(JSON.parse(fs.readFileSync(path.join(d.dir, '.deckpet-before-update.json'), 'utf8')).pets.cat);
    }),
    t.test("a version that doesn't start is swapped back, and says so", async (t) => {
      const d = await deck(t, { change: (next) => fs.writeFileSync(path.join(next, 'plugin', 'index.js'), 'throw new Error("broken")') });
      await d.open(); d.ask('update-install');
      await d.until(() => d.result().ok === false && d.opened().length === 3, 'the old one is back');
      assert.equal(d.version(), Version);
      const { version, failed } = await d.open();
      assert.deepEqual([version, failed], [Version, "The new version didn't start, so your old one was put back."]);
    }),
    t.test('a damaged download changes nothing', async (t) => {
      const d = await deck(t, { sum: 'a'.repeat(64) });
      await d.open(); d.ask('update-install');
      await d.until(() => d.replies.some(({ reason }) => /didn't pass its checks/.test(reason)), 'the reason');
      await sleep(2500); unchanged(d);
    }),
    t.test('a version that lost a key, or is incomplete, changes nothing', async (t) => {
      const lost = (next) => { const manifest = manifestOf(next); manifest.Actions[0].UUID += '2'; fs.writeFileSync(path.join(next, 'manifest.json'), JSON.stringify(manifest)); };
      await Promise.all([lost, (next) => fs.rmSync(path.join(next, 'plugin', 'index.js'))].map(async (change) => {
        const d = await deck(t, { change });
        await d.open(); d.ask('update-install');
        await d.until(() => d.replies.some(({ reason }) => /didn't pass its checks/.test(reason)), 'the reason');
        await sleep(2500); unchanged(d);
      }));
    }),
    t.test('a folder that stays in use is left alone, and the deck opens again', async (t) => {
      const d = await deck(t);
      await d.open();
      const holder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 40000)'], { cwd: path.join(d.folder, 'plugin'), stdio: 'ignore' });
      t.after(() => holder.kill());
      d.ask('update-install');
      await d.until(() => /was in use/.test(d.result().reason) && d.opened().length === 2, 'given up', 35000);
      assert.equal(d.version(), Version);
      assert.equal((await d.open()).version, Version);
      holder.kill();
    }),
    t.test('no internet, an older version and the same version offer nothing', async (t) => {
      for (const [options, latest] of [[{ offline: true }, null], [{ version: '0.0.1' }, '0.0.1'], [{ version: Version }, Version]]) {
        const d = await deck(t, options);
        const reply = await d.open();
        assert.deepEqual([reply.latest, reply.available], [latest, false]);
        d.ask('update-install'); await sleep(2500); unchanged(d);
      }
    }),
  ]);
});
