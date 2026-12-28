// Stands in for Control Deck in the update tests: starts the plugin, and passes messages between it and an options panel.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { WebSocketServer } = require(process.env.FAKE_WS);

const server = new WebSocketServer({ port: 0, host: '127.0.0.1' }, () => {
  const { port } = server.address();
  fs.writeFileSync(`${__filename}.port`, String(port));
  fs.appendFileSync(`${__filename}.log`, `${process.pid}\n`);
  spawn(process.execPath, [process.env.FAKE_PLUGIN, '-port', String(port), '-pluginUUID', 'x', '-registerEvent', 'registerPlugin', '-info', '{}'], { env: { ...process.env, DECK_APP: JSON.stringify({ pid: process.pid, file: __filename }) }, stdio: 'ignore' });
});
let plugin = null;
const panels = new Set();
server.on('connection', (ws) => ws.on('message', (raw) => {
  const { event } = JSON.parse(raw);
  if (event === 'registerPlugin') plugin = ws;
  if (event === 'registerPropertyInspector') panels.add(ws);
  if (event === 'sendToPropertyInspector') for (const panel of panels) panel.send(String(raw));
  if (event === 'sendToPlugin' || event === 'willAppear') plugin?.send(String(raw));
}));
setTimeout(() => process.exit(), 60000);
