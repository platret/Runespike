export interface Player { champion: string; level: number; kda: [number, number, number]; items: string[] }
export interface Scenario { me: Player; gold: number; time: number; enemies: Player[] }

const p = (champion: string, level: number, kda: [number, number, number], ...items: string[]): Player => ({ champion, level, kda, items });

export const ME = "Vayne";
export const VAYNE = p(ME, 15, [5, 2, 4], "Essence Reaver", "Stormrazor", "Infinity Edge", "Berserker's Greaves");

/** Nobody is ahead: two finished items on each carry. */
export const EVEN: Player[] = [
  p("Ornn", 14, [1, 3, 5], "Heartsteel", "Kaenic Rookern", "Plated Steelcaps"),
  p("Talon", 14, [1, 4, 3], "Youmuu's Ghostblade", "Edge of Night", "Ionian Boots of Lucidity"),
  p("Syndra", 14, [0, 3, 4], "Luden's Echo", "Shadowflame", "Sorcerer's Shoes"),
  p("Jinx", 13, [1, 3, 3], "Yun Tal Wildarrows", "Runaan's Hurricane", "Berserker's Greaves"),
  p("Soraka", 12, [0, 3, 6], "Moonstone Renewer", "Ionian Boots of Lucidity"),
];
/** The same enemy, fed: kills, two levels and one more finished item. */
export const FED: Record<string, Player> = {
  Ornn: p("Ornn", 16, [5, 1, 7], "Heartsteel", "Kaenic Rookern", "Thornmail", "Plated Steelcaps"),
  Talon: p("Talon", 16, [9, 1, 3], "Youmuu's Ghostblade", "Edge of Night", "Serylda's Grudge", "Ionian Boots of Lucidity"),
  Syndra: p("Syndra", 16, [7, 1, 4], "Luden's Echo", "Shadowflame", "Rabadon's Deathcap", "Sorcerer's Shoes"),
  Jinx: p("Jinx", 15, [9, 1, 4], "Yun Tal Wildarrows", "Runaan's Hurricane", "Infinity Edge", "Berserker's Greaves"),
  Soraka: p("Soraka", 14, [1, 1, 14], "Moonstone Renewer", "Redemption", "Ionian Boots of Lucidity"),
};
export const CHAMPIONS = [ME, ...EVEN.map((e) => e.champion)];
export const ENEMY_ITEMS = [...new Set([...EVEN, ...Object.values(FED)].flatMap((e) => e.items))];

/** The sample game with any set of enemies fed. */
export const situation = (fed: string[] = [], me: Player = VAYNE, gold = 1450): Scenario => ({ me, gold, time: 1560, enemies: EVEN.map((e) => (fed.includes(e.champion) ? FED[e.champion] : e)) });
