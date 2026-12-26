# What the app touches

Runespike runs on your PC. It has no server, no account and no telemetry.

## Reads
- **Riot's Live Client Data API** (`https://127.0.0.1:2999`): the running game. Read-only.
- **Riot's Replay API** (same address), only while a replay you opened with Watch is running: where the replay is, and a jump to the moment.
- **The League client** (`127.0.0.1`, with the sign-in from the client's own lockfile): champ select, game phase, region, match history, end-of-game stats, League's camp timer setting, and the level, rank, mastery and last 20 games of the players in your game. In a queue that hides names, teammates are looked up only from the loading screen on.
- **Part of the screen**, read with Windows' built-in text recognition: augment cards in ARAM: Mayhem and Arena, the shop area if you let the item panel fade while you play, and the scoreboard while you hold Tab, to find where each lane's row is. Pictures stay in memory and are never sent.
- **Which keys you hold**: the overlay's own shortcuts, and Esc, Shift, Alt and the arrow keys while you move the overlay. Only while League or the app is in front, or while you move the overlay. Windows itself tells the app when you press one of its Ctrl+Alt shortcuts anywhere else.
- **Public web pages** over HTTPS from a fixed list of hosts: Data Dragon, CommunityDragon, OP.GG, HexMayhem, and a statistics file on GitHub whose address you can change or clear.
- **This project's newest release on GitHub**, once per start and when you press Check for updates. Turn off the check at start in Settings > General > Update automatically.

## Writes
- **Its own `data` folder**: settings, history, saved pages, logs. With "Record games for testing" on, also game data with player names removed.
- **The League client**, when "Set runes and items for me" is on or you press import: rune pages and item sets whose name starts with "Runespike:".
- **One League setting**, `MinimapEnableAllTimers`, when you turn camp timers on or off.
- **One line in League's `game.cfg`**, `EnableReplayApi=1`, the first time you press Watch on a death. It turns on League's own replay controls.
- **The League client**, when you press Watch: it downloads and opens that replay.
- **Windows' autostart entry**, when "Launch with Windows" is on.
- **Its own exe**, when a newer release is out. The `data` folder is left alone.

The introduction on the first start shows runes and items, camp timers and Launch with Windows switched on. Nothing is written until you press Continue there, and Skip leaves all three off.

## Never
It never reads or changes game memory, injects code, plays or buys for you, or shows hidden information. The only program it downloads is its own next version.

## Protection
- The windows load scripts only from the app itself. Web pages and data go through the Rust side, which checks the host and follows redirects only within the same list. Pictures load straight from Data Dragon and CommunityDragon, the only two sites the windows may load them from.
- An update must come from this repository's releases over HTTPS and match the size and SHA-256 checksum GitHub lists for it. Otherwise it is thrown away and the current version stays. The exe is not code-signed, so an update is as trustworthy as this GitHub account.
- Certificate checks are off only for `127.0.0.1`, because Riot signs its local servers itself. Riot's documentation allows this.
- Files can only be written inside the app's own data folder.
