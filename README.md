# WoW Launcher

A free World of Warcraft plugin for the **fifine D6** (fifine AmpliGame D6): one key that opens World of Warcraft **already signed in**.

Opening WoW directly can skip Battle.net and leave you typing your password at the game's login screen. This key asks Battle.net to start the game, the same as clicking **Play**, so you go straight in.

## Compatibility

| | Status |
|---|---|
| fifine AmpliGame D6 on Windows, with fifine Control Deck 3.10.201 | Made for this deck |
| World of Warcraft Retail, Classic and Forever | Supported. Choose one for each key |
| Elgato Stream Deck and other decks | **Not tested** |

## Install

1. **[Download WoW Launcher](https://github.com/soalverse/wow-launcher/releases/latest/download/wow-launcher.zip)**, then right-click the ZIP and choose **Extract All**.
2. Press `Win + R`, paste `%APPDATA%\HotSpot\StreamDock\plugins` and press Enter.
3. Copy the `com.soalverse.wowlauncher.sdPlugin` folder into the folder that opens.
4. Fully quit fifine Control Deck from its icon near the clock, then open it again.
5. Drag **Launch WoW** onto a key. Click the key in Control Deck to choose Retail, Classic or Forever.

Play more than one? Add **Launch WoW** to a key for each. Every key shows the version it opens, with the icon of the game installed on your computer.

## Updating

Click any WoW Launcher key in Control Deck. The bottom of the options shows your version, and an **Update** button when there's a newer one. Control Deck closes for about 10 seconds and opens again with the new version. Your keys stay as you set them.

The new version is checked before anything changes. If it doesn't start, your old one is put back by itself.

**Have a version older than 0.2.0?** It doesn't have the button yet, so update by hand this once: quit Control Deck, copy the new folder over the old one, and open it again.

To look for a new version, the plugin asks GitHub when you open the options. It doesn't send anything about you or your deck.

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

## Help and support

If something breaks, or you have an idea, email [help@soalverse.com](mailto:help@soalverse.com) or [open an issue](https://github.com/soalverse/wow-launcher/issues).

WoW Launcher is free. If you'd like to buy me a coffee, there's a [Ko-fi](https://ko-fi.com/soalverse).

## More D6 plugins

See all my plugins for the fifine AmpliGame D6 in one place: **[fifine-d6-plugins](https://github.com/soalverse/fifine-d6-plugins)**.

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
