const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { logShows, SIGNED_IN, LAUNCHED, parseTable, pickGame, findBuilds } = require('../src/launcher');

test('reads product versions from Blizzard tables', () => {
  const rows = parseTable('Branch!STRING:0|Version!STRING:0|Product!STRING:0\nus|1.60.1.71309|wowf\n## seqn = 1\n');
  assert.deepStrictEqual(rows, [{ Branch: 'us', Version: '1.60.1.71309', Product: 'wowf' }]);
});

test('only counts sign-ins and launches after the key press', () => {
  const launch = 'I 2026-12-26 03:38:58.830414 [GameLaunchController] {Main} LaunchBinary: uid=wow selectedRegion=US binaryType=game';
  const at = Date.parse('2026-12-26T03:38:58.830Z');
  assert.equal(logShows(launch, LAUNCHED, at - 1000), true);
  assert.equal(logShows(launch, LAUNCHED, at + 1000), false);
  assert.equal(logShows(launch.replace('uid=wow', 'uid=prometheus'), LAUNCHED, at - 1000), false);
  assert.equal(logShows(launch, SIGNED_IN, at - 1000), false);
  assert.equal(logShows('I 2026-12-26 03:38:58.830414 [BNLogin] {Main} Logged into Battle.net successfully. |x', SIGNED_IN, at - 1000), true);
});

test('finds only what is really installed, also in folders with accents', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wow-'));
  const before = process.env.ProgramData;
  try {
    const games = path.join(root, 'Jeux préférés');
    fs.mkdirSync(path.join(games, '_retail_'), { recursive: true });
    fs.mkdirSync(path.join(games, '_classic_era_'), { recursive: true });
    fs.writeFileSync(path.join(games, '_classic_era_', 'WowClassic.exe'), '');
    fs.mkdirSync(path.join(root, 'Battle.net', 'Agent'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Battle.net', 'Agent', 'product.db'), `\n\x03wow\x12\x05${games.replaceAll('\\', '/')}\x12\x02us`);
    process.env.ProgramData = root;
    assert.deepEqual(findBuilds(pickGame('retail')), []); // the folder was left behind by an uninstall
    assert.deepEqual(findBuilds(pickGame('classic')).map(({ uid }) => uid), ['wow_classic_era']);
  } finally {
    process.env.ProgramData = before;
    fs.rmSync(root, { recursive: true });
  }
});

test('defaults to retail unless another version is chosen', () => {
  assert.equal(pickGame('classic').code, 'WoWC');
  assert.equal(pickGame(undefined).code, 'WoW');
});
