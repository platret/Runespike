<div align="center">

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
  <img src="docs/brand/logo-light.svg" alt="Runespike" width="520">
</picture>

<br><br>

**Know what to buy next.**

A small, free overlay for League of Legends on Windows.<br>
It reads the enemy team and shows your three best items, right next to the ones you own.

<br>

[![Release](https://img.shields.io/github/v/release/platret/Runespike?style=flat-square&label=release&labelColor=0b1720&color=c9973f)](https://github.com/platret/Runespike/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/platret/Runespike/total?style=flat-square&labelColor=0b1720&color=0aa6a3)](https://github.com/platret/Runespike/releases)
[![Build](https://img.shields.io/github/actions/workflow/status/platret/Runespike/build.yml?branch=main&style=flat-square&labelColor=0b1720)](https://github.com/platret/Runespike/actions/workflows/build.yml)
[![License](https://img.shields.io/badge/license-MIT-c9973f?style=flat-square&labelColor=0b1720)](LICENSE)

### [Download for Windows](https://github.com/platret/Runespike/releases/latest/download/Runespike.zip)

[Features](#features) · [Get started](#get-started) · [Shortcuts](#shortcuts) · [How it decides](#how-it-decides) · [Privacy](#privacy) · [Build it](#build-it-yourself)

<br>

<img src="docs/screenshots/live.png" alt="A sample game: what to buy next on Vayne, and what the enemy team is doing" width="880">

</div>

<br>

## Features

<table>
<tr>
<td width="50%" valign="top">

**Your next three items**<br>
Each with its price, how often it wins, and a short reason like "63% AP, Syndra is 7/1". The list changes as the enemy team changes.

</td>
<td width="50%" valign="top">

**How to beat your lane**<br>
What to dodge, which ability to wait for before you go in, and which of your own abilities helps.

</td>
</tr>
<tr>
<td valign="top">

**A window for your second monitor**<br>
Both teams with ranks, gold and form, plus dragon and Baron times. In champ select it suggests picks for your role.

</td>
<td valign="top">

**Hold Tab for everything**<br>
The small panel grows into the full view: more reasons, more items and the whole enemy team.

</td>
</tr>
<tr>
<td valign="top">

**Runes and items set for you**<br>
Lock in a champion and the build goes straight into your League client. Off until you turn it on.

</td>
<td valign="top">

**Your games in one place**<br>
Rank, match history, and what stands out in how you play. Any champion with its build, counters and a guide.

</td>
</tr>
<tr>
<td valign="top">

**Every mode**<br>
Summoner's Rift, ARAM, ARAM: Mayhem and Arena, with augment ratings. Bot lane gets the most care.

</td>
<td valign="top">

**Updates itself**<br>
New versions install when you start the app. Your settings, layout and history stay as they are.

</td>
</tr>
</table>

No account, no ads, no telemetry. English, Spanish and Portuguese.

<br>

<div align="center">
<img src="docs/screenshots/overlay.png" alt="The overlay page: the item panel in a sample lane, with its size, corner and background settings" width="880">
<br><sub>The overlay sits next to your items. Move it, resize it or fade it.</sub>
<br><br>
<img src="docs/screenshots/match.png" alt="The match window: what to buy, how to counter Jinx, and both teams" width="880">
<br><sub>The match window, made for a second monitor. The players are made up.</sub>
</div>

<br>

## Get started

1. **Download** [Runespike.zip](https://github.com/platret/Runespike/releases/latest/download/Runespike.zip) and unpack the folder somewhere you can keep it, such as `Documents`.
2. **Start** `Runespike.exe`. A short introduction helps you set it up.
3. **Set League to Borderless** in *Settings > Video > Window Mode*. Overlays can't draw over fullscreen.
4. **Play.** The panel shows up when the game starts.

> [!NOTE]
> Windows may say it "protected your PC", because the app isn't code-signed. Choose **More info**, then **Run anyway**. Every release is built from this source by [GitHub Actions](https://github.com/platret/Runespike/actions/workflows/build.yml), and you can also [build it yourself](#build-it-yourself).

There is nothing to install. Everything Runespike saves is in the `data` folder next to the app, so to remove it, delete the folder. If you turned on "Launch with Windows", turn that off first.

## Shortcuts

| Keys | What it does |
| --- | --- |
| Hold <kbd>Tab</kbd> | Show the full view |
| <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>X</kbd> | Close or open the overlay |
| <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>M</kbd> | Move, resize or fade the overlay |
| <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>←</kbd> <kbd>→</kbd> | Previous or next build |
| <kbd>Alt</kbd> <kbd>X</kbd> | Show or hide the match window |
| <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>N</kbd> | Show or hide the app |
| <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>S</kbd> | Read the augment cards on screen |

You can change all of them in **Settings > Shortcuts**.

## How it decides

The same game always gives the same answer. Nothing is random, and nothing is sent to an AI.

1. **Your build.** The one you picked, or the most played one for your champion and role on OP.GG. Offline, it uses the builds that ship with the app.
2. **The enemies.** Kills, deaths, assists and levels show who is dangerous, and how much of their damage is physical or magic.
3. **What you need.** Armor, magic resist, anti-heal, penetration, burst protection or a way out of crowd control.
4. **The score.** How well an item fits your build, plus how well it answers their team. The more items you finish, the more their team counts.

<details>
<summary><b>The exact rules</b></summary>

<br>

| Finished items | How much the enemy team counts |
| --- | --- |
| 0 | 15% |
| 1 | 30% |
| 2 | 45% |
| 3 | 55% |
| 4 or more | 60% |

Tanks and bruisers add 15 points, up to 70%.

- With OP.GG data, only items people really build on your champion can be suggested.
- A build against your lane opponent needs at least 30 games. Its runes, boots and starting items need 100.
- Items you own, and items that can't be combined with yours, are never suggested.
- Resist items lose value when the enemy barely deals that kind of damage.
- A second anti-heal item gets no credit, because the effect doesn't stack.
- Another item must lead by 3 points before the order changes, so the list doesn't flicker.

**What is estimated.** The game doesn't share enemy armor, magic resist, health or gold. Runespike works out the first three from champion, level and items, and marks them "est.". Enemy items are the ones the game reports.

**Champ select picks** use each champion's win rate in your role, then the win rate against your lane opponent (up to 70% of the score), then a few fixed rules for the rest of their team, for bot lane champions only.

The weights are at the top of [`src/engine/picks.ts`](src/engine/picks.ts), and the shipped builds in [`src/data/riftBuilds.ts`](src/data/riftBuilds.ts).

</details>

## Privacy

Runespike has no server. It never reads game memory, never injects anything, never clicks or presses keys in the game, and never tracks enemy cooldowns.

| Feature | What happens | Turn it off |
| --- | --- | --- |
| Item advice | Reads Riot's own game data on your PC (`127.0.0.1:2999`) | Close the app |
| Builds, tier lists, matchups | Downloads public pages from OP.GG and HexMayhem, and a statistics file from GitHub | Settings > Data. The file has its own address there, which you can clear |
| Player lookup | Sends the Riot IDs and region of the players in your game to op.gg | Settings > Data |
| Champion and item data | Downloads data and pictures from Riot's Data Dragon and CommunityDragon | Needed |
| Updates | Asks GitHub for the newest release when the app starts | Settings > General |
| Shop and augment detection | Reads part of the screen on your PC. The picture is never saved or sent | Settings > Screen reading |
| League client | Reads your profile, champ select and match history. They stay on your PC, except for the player lookup | Close the app |
| Set runes and items | Writes rune pages and item sets to your client. Off by default | Settings > League client |
| Discord status | Tells Discord on your PC what you play. Off by default | Overlay page |

Updates are checked against the SHA-256 checksum GitHub lists for the release. [SECURITY.md](SECURITY.md) has the full list of what the app touches.

> [!IMPORTANT]
> Riot hasn't reviewed this app, and it can change its rules for overlays at any time. OP.GG's terms don't allow automated downloads of its pages; Runespike also works with live stats turned off. Use it at your own risk.

## Build it yourself

You need [Node](https://nodejs.org) 22 or newer, [Rust](https://rustup.rs) 1.90 or newer with the Microsoft C++ build tools, and Windows 10 or 11.

```bash
git clone --depth 1 https://github.com/platret/Runespike.git
cd Runespike
npm install
npm run app:build
```

The app is then `src-tauri/target/release/Runespike.exe`.

<details>
<summary><b>Try it without League, and find your way around</b></summary>

<br>

This starts a fake game with real item data. Stop it before you play, because it uses the same port as League.

```bash
npm run mock:game -- --list
npm run mock:game -- --scenario full-ap
```

`npm test` runs the unit tests and `npm run e2e` runs the app in a browser.

| Part | Where |
| --- | --- |
| Item advice | `src/engine/picks.ts`, `enemyRead.ts`, `riftBaseline.ts`, `itemTraits.ts` |
| How to counter | `src/data/counterKb.ts`, `src/engine/counterplay.ts`, `src/ui/CounterCard.tsx` |
| Reading the game | `src-tauri/src/live.rs`, `src/engine/live.ts` |
| Overlay | `src/views/PicksPanel.tsx`, `Layer.tsx`, `src-tauri/src/hud.rs` |
| Updates | `src-tauri/src/updater.rs` |
| Test games | `src/dev/scenarios.ts` |

</details>

## Credits

Runespike is based on [NexisOverlay](https://github.com/exodux-dev/NexisOverlay) by the Nexis Overlay contributors. Both are under the [MIT license](LICENSE).

Statistics come from [OP.GG](https://op.gg) and [HexMayhem](https://hexmayhem.com). Game data comes from Riot's Data Dragon and [CommunityDragon](https://communitydragon.org). The typeface is [Cinzel](https://github.com/NDISCOVER/Cinzel), under the [SIL Open Font License](src/assets/fonts/OFL-Cinzel.txt).

<br>

<div align="center">
<sub>Runespike isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</sub>
</div>
