const fs = require('node:fs');
const path = require('node:path');
const WebSocket = require('ws');
const { launch, findBuilds, pickGame } = require('./launcher');
const { gameIcon } = require('./icon');
const { updater } = require('./update');

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const ws = new WebSocket(`ws://127.0.0.1:${arg('-port')}`);
const send = (event, context, payload) => ws.send(JSON.stringify({ event, context, payload }));
const setTitle = (context, title) => send('setTitle', context, { title, target: 0 });

const NAMES = { retail: 'Retail', classic: 'Classic', forever: 'Forever' };
const updates = updater('soalverse/wow-launcher');
const games = new Map(); // key -> the version it opens
const showName = (context) => setTitle(context, NAMES[games.get(context)]);
// The installed game's own icon, or ours if there's none to read.
async function showIcon(context) {
  const game = games.get(context);
  const [build] = findBuilds(pickGame(game));
  let image = build && await gameIcon(path.join(build.dir, build.exe));
  if (games.get(context) !== game) return; // another version was picked meanwhile
  if (!image) { try { image = `data:image/png;base64,${fs.readFileSync(path.join(__dirname, '..', 'static', 'icon.png')).toString('base64')}`; } catch { return; } }
  send('setImage', context, { image, target: 0 });
}

function setGame(context, game) {
  games.set(context, Object.hasOwn(NAMES, game || '') ? game : 'retail');
  showName(context);
  showIcon(context);
}

const LABELS = { running: 'Running', launched: '', update: 'Update', notfound: 'Not\ninstalled', signin: 'Sign in', timeout: 'Check\nBattle.net' };
const PROGRESS = { starting: 'Starting', signin: 'Sign in' };
let busy = false;

async function onPress({ context }) {
  if (busy) return;
  busy = true;
  try {
    const result = await launch(games.get(context), (status) => setTitle(context, PROGRESS[status]));
    if (LABELS[result]) setTitle(context, LABELS[result]); else showName(context);
    send(result === 'launched' || result === 'running' ? 'showOk' : 'showAlert', context);
    if (LABELS[result]) setTimeout(() => busy || showName(context), 8000);
  } catch {
    showName(context);
    send('showAlert', context);
  } finally {
    busy = false;
  }
}

ws.on('open', () => { ws.send(JSON.stringify({ event: arg('-registerEvent'), uuid: arg('-pluginUUID') })); updates.started(); });
ws.on('message', (raw) => {
  const msg = JSON.parse(raw.toString());
  const { event, action, context, payload } = msg;
  if (event === 'willAppear' || event === 'didReceiveSettings') setGame(context, payload?.settings?.game);
  else if (event === 'sendToPlugin' && payload?.type?.startsWith?.('update-')) {
    updates.answer(payload.type).then((reply) => reply && ws.send(JSON.stringify({ event: 'sendToPropertyInspector', action, context, payload: reply })), () => {});
  } else if (event === 'sendToPlugin' && games.has(payload?.key)) setGame(payload.key, payload.game);
  else if (event === 'keyUp') onPress(msg);
});
ws.on('close', () => process.exit());
ws.on('error', () => process.exit(1));
