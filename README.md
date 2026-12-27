# WoW Launcher

One key on your **fifine AmpliGame D6** that opens World of Warcraft **already signed in**.

Opening WoW directly can skip Battle.net and leave you typing your password at the game's login screen. This key asks Battle.net to start the game, the same as clicking **Play**, so you go straight in.

## Compatibility

| | Status |
|---|---|
| fifine AmpliGame D6 on Windows, with fifine Control Deck 3.10.201 | Made for this deck |
| WoW Forever | Tested with the real game while Battle.net was open: it opens signed in. Starting with Battle.net closed has only been tested with a stand-in |
| WoW Retail and Classic | Uses the same method, but only tested with a stand-in for the game. [Tell me how it goes](https://github.com/soalverse/wow-launcher/issues) |
| Elgato Stream Deck and other decks | **Not tested** |

## Install

1. **[Download WoW Launcher](https://github.com/soalverse/wow-launcher/releases/latest/download/wow-launcher.zip)**, then right-click the ZIP and choose **Extract All**.
2. Press `Win + R`, paste `%APPDATA%\HotSpot\StreamDock\plugins` and press Enter.
3. Copy the `com.soalverse.wowlauncher.sdPlugin` folder into the folder that opens.
4. Fully quit fifine Control Deck from its icon near the clock, then open it again.
5. Drag **Launch WoW** onto a key. Click the key in Control Deck to choose Retail, Classic or Forever.

Play more than one? Add **Launch WoW** to a key for each. Every key shows the version it opens, with the icon of the game installed on your computer.

**Updating:** quit Control Deck, copy the new folder over the old one, and open it again.

## What the key tells you

| Key shows | Meaning |
|---|---|
| **Starting** | Battle.net has been asked to open the game |
| **Sign in** | Battle.net is waiting for you to sign in. WoW opens by itself once you have |
| **Running** | WoW is already open, so nothing happens |
| **Update** | WoW needs an update. Battle.net opens so you can click Update |
| **Not installed** | That version of WoW isn't on this computer |
| **Check Battle.net** | The game didn't open in time. Battle.net usually says why |

**Classic** opens whichever Classic version is selected in Battle.net.

## Your account

The plugin never sees or stores your password. It sends Battle.net a launch command, reads Battle.net's own files on your computer to find the game and see when it starts, and checks Blizzard's public version list for updates. It doesn't touch the game itself.

## Build it yourself

Needs Node.js 20 or newer.

```
npm install
npm test
npm run build
```

## License

[MIT](LICENSE). The built plugin includes [ws](https://github.com/websockets/ws), also MIT.

The plugin doesn't include any Blizzard artwork: the key reads the icon from your own copy of the game. This is a fan project, not made or endorsed by Blizzard Entertainment. World of Warcraft and Battle.net are trademarks of Blizzard Entertainment, Inc.
