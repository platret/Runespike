import type { Settings } from "../app/store";
import type { IconName } from "../ui/icons";
import { hudOf } from "./hudSettings";

export type OverlayId = "hud" | "timers" | "coach" | "voice" | "scoreboard" | "loadingtags" | "levelup" | "shop" | "augments" | "picks" | "champselect" | "matchwindow" | "postgame" | "discord";

export interface OverlayDef {
  id: OverlayId;
  title: string;
  desc: string;
  icon: IconName;
  only?: string;
}

export const OVERLAYS: OverlayDef[] = [
  { id: "hud", title: "Item panel", desc: "Your next items and why, on screen for the whole game.", icon: "layers" },
  { id: "timers", title: "Objective timers", desc: "Dragon, Baron, Herald, who still has the Baron or Elder buff, and when inhibitors and Nexus towers come back. ARAM shows inhibitors.", icon: "clock" },
  { id: "coach", title: "Lane coach", desc: "Weighs pushing against freezing from deaths, levels, items and objectives. It can't see the wave itself.", icon: "swap", only: "Summoner's Rift" },
  { id: "voice", title: "Voice callouts", desc: "Says the few things worth hearing, like \"Dragon in one minute\", so you can keep your eyes on the fight.", icon: "voice" },
  { id: "scoreboard", title: "Gold on the scoreboard", desc: "Hold Tab to see who has more item gold in every lane.", icon: "coin", only: "Summoner's Rift" },
  { id: "loadingtags", title: "Loading screen tags", desc: "Short notes on each player, like a loss streak, between the two rows of cards.", icon: "user" },
  { id: "levelup", title: "Level-up arrow", desc: "Points at the ability to level next, on League's ability bar.", icon: "chevronUp" },
  { id: "shop", title: "Shop detection", desc: "Brings a faded item panel back while League's shop is open.", icon: "coin" },
  { id: "augments", title: "Augment grades", desc: "Grades the augment and stat cards on offer and marks the best one.", icon: "star", only: "Mayhem and Arena" },
  { id: "picks", title: "Pick detection", desc: "Notices which augment you took, so your build follows it.", icon: "check", only: "Mayhem and Arena" },
  { id: "champselect", title: "Champ select pick bar", desc: "A slim bar over the League client with your pick and better ones you can still get.", icon: "window" },
  { id: "matchwindow", title: "Match window", desc: "Both teams, the best picks against them and live numbers, on your second monitor.", icon: "grid" },
  { id: "postgame", title: "Post-game summary", desc: "Opens a short recap when a game ends.", icon: "history" },
  { id: "discord", title: "Discord status", desc: "Shows your champion and mode on your Discord profile.", icon: "play" },
];

export const validDiscordAppId = (id: string) => /^\d{15,22}$/.test(id.trim());

export function overlayOn(id: OverlayId, s: Settings): boolean {
  switch (id) {
    case "hud":
      return s.hudEnabled;
    case "augments":
      return s.autoDetectAugments;
    case "picks":
      return s.detectPicks;
    case "shop":
      return s.shopDetect;
    case "levelup":
      return hudOf(s).levelArrows;
    case "timers":
      return s.objectiveTimers;
    case "coach":
      return s.laneCoach;
    case "voice":
      return s.voice.on;
    case "scoreboard":
      return s.scoreboardGold;
    case "loadingtags":
      return s.loadingTags;
    case "champselect":
      return s.autoShowChampSelect;
    case "matchwindow":
      return s.matchWindow;
    case "postgame":
      return s.showPostGame;
    case "discord":
      return s.discord.enabled;
  }
}

export function overlayPatch(id: OverlayId, on: boolean, s: Settings): Partial<Settings> {
  switch (id) {
    case "hud":
      return { hudEnabled: on };
    case "augments":
      return { autoDetectAugments: on };
    case "picks":
      return { detectPicks: on };
    case "shop":
      return { shopDetect: on };
    case "levelup":
      return { hud: { ...hudOf(s), levelArrows: on } };
    case "timers":
      return { objectiveTimers: on };
    case "coach":
      return { laneCoach: on };
    case "voice":
      return { voice: { ...s.voice, on } };
    case "scoreboard":
      return { scoreboardGold: on };
    case "loadingtags":
      return { loadingTags: on };
    case "champselect":
      return { autoShowChampSelect: on };
    case "matchwindow":
      return { matchWindow: on };
    case "postgame":
      return { showPostGame: on };
    case "discord":
      return { discord: { ...s.discord, enabled: on } };
  }
}

interface OverlayWarning {
  text: string;
  fix?: { label: string; patch: Partial<Settings> };
}

const NEEDS_PANEL: OverlayWarning = { text: "Only shows while the item panel is on.", fix: { label: "Turn on the item panel", patch: { hudEnabled: true } } };

export function overlayWarning(id: OverlayId, s: Settings): OverlayWarning | null {
  if (!overlayOn(id, s)) return null;
  const layerOn = s.hudEnabled || s.autoDetectAugments;
  switch (id) {
    case "timers":
    case "coach":
    case "shop":
      return s.hudEnabled ? null : NEEDS_PANEL;
    case "levelup":
      return layerOn ? null : NEEDS_PANEL;
    case "loadingtags":
      if (!layerOn) return NEEDS_PANEL;
      return s.webStats ? null : { text: "Needs live stats to look up players.", fix: { label: "Turn on live stats", patch: { webStats: true } } };
    case "picks":
      return s.autoDetectAugments ? null : { text: "Only works together with augment grades.", fix: { label: "Turn on augment grades", patch: { autoDetectAugments: true } } };
    case "discord":
      return validDiscordAppId(s.discord.appId) ? null : { text: "Add your Discord application ID under Options." };
    default:
      return null;
  }
}
