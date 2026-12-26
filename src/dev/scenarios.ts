import type { AllGameDataRaw } from "../engine/live";
import { riftData, riftItem } from "./riftData";

type Position = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY";

export interface ScenarioPlayer {
  champion: string;
  level: number;
  kda: [number, number, number];
  items: string[];
}

export interface Scenario {
  title: string;
  time: number;
  gold: number;
  me: ScenarioPlayer;
  enemies: ScenarioPlayer[];
  later?: { after: number; enemy: string; buys: string[] };
  broken?: boolean;
}

const POSITIONS: Position[] = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

const p = (champion: string, level: number, kills: number, deaths: number, assists: number, ...items: string[]): ScenarioPlayer => ({
  champion,
  level,
  kda: [kills, deaths, assists],
  items,
});

const ALLIES = [
  p("Ornn", 12, 1, 3, 5, "Sunfire Aegis", "Plated Steelcaps"),
  p("LeeSin", 11, 3, 3, 6, "Black Cleaver"),
  p("Ahri", 12, 4, 3, 4, "Luden's Echo", "Sorcerer's Shoes"),
  p("Lulu", 9, 0, 3, 9, "Ionian Boots of Lucidity"),
];

const EVEN = [
  p("Darius", 11, 2, 2, 1),
  p("LeeSin", 10, 2, 2, 3),
  p("Syndra", 11, 2, 2, 2),
  p("Jinx", 10, 2, 2, 2),
  p("Nautilus", 9, 0, 3, 6),
];

export const SCENARIOS = {
  even: { title: "Even game", time: 420, gold: 900, me: p("Vayne", 7, 1, 1, 1), enemies: EVEN },
  "full-ap": {
    title: "1. Full AP enemy team",
    time: 1260,
    gold: 1450,
    me: p("Vayne", 13, 5, 2, 4, "Blade of The Ruined King", "Guinsoo's Rageblade", "Berserker's Greaves"),
    enemies: [
      p("Rumble", 13, 3, 2, 2, "Liandry's Torment", "Sorcerer's Shoes"),
      p("Diana", 12, 3, 2, 3, "Lich Bane"),
      p("Syndra", 14, 7, 1, 3, "Luden's Echo", "Shadowflame", "Sorcerer's Shoes"),
      p("Ziggs", 12, 2, 3, 4, "Luden's Echo"),
      p("Lux", 10, 1, 3, 6),
    ],
  },
  "full-ad": {
    title: "2. Full AD enemy team",
    time: 1260,
    gold: 1700,
    me: p("MissFortune", 13, 5, 2, 4, "The Collector", "Infinity Edge", "Boots of Swiftness"),
    enemies: [
      p("Darius", 13, 3, 2, 1, "Stridebreaker", "Plated Steelcaps"),
      p("LeeSin", 12, 3, 2, 3, "Black Cleaver"),
      p("Zed", 13, 5, 2, 2, "Youmuu's Ghostblade"),
      p("Jinx", 12, 3, 2, 2, "Yun Tal Wildarrows"),
      p("Pyke", 10, 2, 3, 6, "Umbral Glaive"),
    ],
  },
  "three-tanks": {
    title: "3. Three tanks",
    time: 1380,
    gold: 2100,
    me: p("MissFortune", 14, 4, 2, 5, "The Collector", "Infinity Edge", "Berserker's Greaves"),
    enemies: [
      p("Ornn", 14, 1, 2, 5, "Thornmail", "Sunfire Aegis", "Plated Steelcaps"),
      p("Sejuani", 13, 1, 2, 7, "Sunfire Aegis", "Kaenic Rookern"),
      p("Syndra", 13, 3, 2, 2, "Luden's Echo"),
      p("Jinx", 12, 4, 2, 2, "Yun Tal Wildarrows"),
      p("Leona", 11, 0, 4, 9, "Locket of the Iron Solari", "Plated Steelcaps"),
    ],
  },
  healing: {
    title: "4. Heavy healing",
    time: 1260,
    gold: 1500,
    me: p("Nilah", 13, 4, 2, 5, "The Collector", "Infinity Edge", "Berserker's Greaves"),
    enemies: [
      p("Aatrox", 13, 4, 2, 1, "Sundered Sky"),
      p("Warwick", 12, 3, 2, 3, "Blade of The Ruined King"),
      p("Vladimir", 13, 3, 1, 2, "Riftmaker"),
      p("Samira", 12, 3, 2, 2, "The Collector"),
      p("Soraka", 10, 0, 3, 9, "Moonstone Renewer"),
    ],
  },
  "fed-assassin": {
    title: "5. One fed assassin",
    time: 1260,
    gold: 1500,
    me: p("Ezreal", 12, 3, 3, 4, "Trinity Force", "Manamune", "Ionian Boots of Lucidity"),
    enemies: [
      p("Darius", 11, 2, 3, 1),
      p("LeeSin", 11, 1, 3, 3),
      p("Zed", 14, 9, 1, 2, "Youmuu's Ghostblade", "Serylda's Grudge"),
      p("Jinx", 11, 1, 3, 2),
      p("Nautilus", 9, 0, 4, 6),
    ],
  },
  "enemy-buys": {
    title: "6. An enemy is seen with new armor",
    time: 1320,
    gold: 1200,
    me: p("MissFortune", 14, 4, 2, 4, "The Collector", "Infinity Edge", "Berserker's Greaves"),
    enemies: [
      p("Ornn", 13, 1, 2, 5, "Plated Steelcaps"),
      p("Vi", 12, 2, 2, 5, "Trinity Force"),
      p("Syndra", 13, 3, 2, 2, "Luden's Echo"),
      p("Jinx", 12, 3, 2, 2, "Yun Tal Wildarrows"),
      p("Leona", 11, 0, 3, 8, "Plated Steelcaps"),
    ],
    later: { after: 20, enemy: "Ornn", buys: ["Thornmail", "Sunfire Aegis", "Frozen Heart"] },
  },
  broken: { title: "8. Missing or broken data", time: 600, gold: 800, me: p("Vayne", 9, 1, 1, 1), enemies: EVEN, broken: true },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof SCENARIOS;

type RawPlayer = NonNullable<AllGameDataRaw["allPlayers"]>[number];

function rawPlayer(player: ScenarioPlayer, team: "ORDER" | "CHAOS", position: Position, index: number): RawPlayer & Record<string, unknown> {
  const champion = riftData().championsById.get(player.champion);
  if (!champion) throw new Error(`Unknown champion ${player.champion}`);
  const [kills, deaths, assists] = player.kda;
  const name = team === "ORDER" && position === "BOTTOM" ? "You" : `Player${index}`;
  return {
    championName: champion.name,
    rawChampionName: `game_character_displayname_${champion.id}`,
    riotId: `${name}#TEST`,
    riotIdGameName: name,
    riotIdTagLine: "TEST",
    summonerName: `${name}#TEST`,
    team,
    position,
    level: player.level,
    isBot: false,
    isDead: false,
    respawnTimer: 0,
    items: player.items.map((item, slot) => {
      const it = riftItem(item);
      return { itemID: it.id, displayName: it.name, count: 1, slot, price: it.cost, canUse: false, consumable: false };
    }),
    scores: { kills, deaths, assists, creepScore: player.level * 14, wardScore: 0 },
  };
}

function breakPayload(payload: AllGameDataRaw, elapsed: number): unknown {
  const players = payload.allPlayers as unknown as Array<Record<string, unknown> | null>;
  switch (Math.floor(elapsed / 5) % 6) {
    case 0:
      return {};
    case 1:
      return { ...payload, activePlayer: null };
    case 2:
      return { ...payload, allPlayers: [null, ...players.slice(1).map((x) => ({ ...x, items: null, scores: undefined }))] };
    case 3:
      return { ...payload, allPlayers: players.map((x) => ({ ...x, championName: undefined, rawChampionName: "game_character_displayname_NotAChampion" })) };
    case 4:
      return { ...payload, gameData: undefined, events: null };
    default:
      return payload;
  }
}

export function scenarioPayload(name: ScenarioName, elapsed = 0): unknown {
  const s: Scenario = SCENARIOS[name];
  const enemies = s.enemies.map((e) => (s.later && elapsed >= s.later.after && e.champion === s.later.enemy ? { ...e, items: [...e.items, ...s.later.buys] } : e));
  const team = [ALLIES[0], ALLIES[1], ALLIES[2], s.me, ALLIES[3]];
  const payload: AllGameDataRaw & Record<string, unknown> = {
    activePlayer: {
      riotId: "You#TEST",
      riotIdGameName: "You",
      summonerName: "You#TEST",
      currentGold: Math.round(s.gold + elapsed * 6),
      level: s.me.level,
      championStats: {},
      abilities: {},
    },
    allPlayers: [
      ...team.map((x, i) => rawPlayer(x, "ORDER", POSITIONS[i], i + 1)),
      ...enemies.map((x, i) => rawPlayer(x, "CHAOS", POSITIONS[i], i + 6)),
    ],
    gameData: { gameMode: "CLASSIC", gameTime: s.time + elapsed, mapNumber: 11 },
    events: { Events: [] },
  };
  return s.broken ? breakPayload(payload, elapsed) : payload;
}
