import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { teamPower } from "../engine/power";
import { parseOpggMatchups } from "../engine/sources/opgg";
import type { ChampionTierRow } from "../engine/sources/tierlists";
import { findChampion } from "../engine/staticData";
import type { GameSnapshot, PlayerState } from "../engine/types";
import { buildBoard, matchChampions, type BoardInput } from "./boardModel";
import { DEFAULT_SETTINGS, matchupKey, parseChampSelect, type ChampSelectRaw } from "./store";

const data = makeFixtureStaticData();
const key = (id: string) => findChampion(data, id)!.key;
const row = (championKey: string, winRate: number, position: string, pickRate = 0.1) => ({ championKey, tier: "A", winRate, position, pickRate }) as unknown as ChampionTierRow;
const rows = [row("Jinx", 0.51, "adc"), row("MissFortune", 0.52, "adc"), row("Ezreal", 0.49, "adc"), row("Lux", 0.5, "mid"), row("Garen", 0.5, "top"), row("Malphite", 0.5, "top")];
const ally = (cellId: number, champion: string | null, assignedPosition: string, more = {}) => ({ cellId, championId: champion ? key(champion) : 0, assignedPosition, gameName: `P${cellId}`, tagLine: "EUW", nameVisibilityType: "VISIBLE", ...more });
const raw = (patch: Partial<ChampSelectRaw> = {}): ChampSelectRaw => ({
  localPlayerCellId: 1,
  myTeam: [ally(0, "Garen", "top"), ally(1, null, "bottom", { championPickIntent: key("Jinx") })],
  theirTeam: [
    { cellId: 5, championId: key("Ezreal"), assignedPosition: "" },
    { cellId: 6, championId: 0, assignedPosition: "" },
    { cellId: 7, championId: key("Malphite"), assignedPosition: "" },
  ],
  ...patch,
});
const draft = (r: ChampSelectRaw, patch: Partial<BoardInput> = {}) =>
  buildBoard({ data, settings: { ...DEFAULT_SETTINGS, favorites: ["Jinx"] }, mode: "sr", champSelect: parseChampSelect(r, data), game: null, profiles: {}, tierList: { status: "ok", rows }, matchups: {}, timeline: [], ...patch });

describe("champ select session", () => {
  it("reads their picks, both teams' bans and who has locked in", () => {
    const cs = parseChampSelect(
      raw({
        bans: { myTeamBans: [key("Lux")], theirTeamBans: [] },
        actions: [
          [
            { actorCellId: 0, championId: key("Lux"), completed: true, isAllyAction: true, type: "ban" },
            { actorCellId: 5, championId: key("Ahri"), completed: true, isAllyAction: false, type: "ban" },
          ],
          [{ actorCellId: 0, championId: key("Garen"), completed: false, isAllyAction: true, type: "pick" }],
        ],
      }),
      data,
    )!;
    expect(cs.foes?.map((f) => f.champion?.id)).toEqual(["Ezreal", undefined, "Malphite"]);
    expect(cs.bans?.ally.map((c) => c.id)).toEqual(["Lux"]);
    expect(cs.bans?.enemy.map((c) => c.id)).toEqual(["Ahri"]);
    expect(cs.mates?.[0]).toMatchObject({ locked: false });
  });

  it("copes with sessions that list no enemies, bans or actions", () => {
    const cs = parseChampSelect({ localPlayerCellId: 0, myTeam: [ally(0, "Garen", "")] }, data)!;
    expect(cs).toMatchObject({ foes: [], bans: { ally: [], enemy: [] } });
    expect(cs.mates?.[0]?.locked).toBe(true);
  });
});

describe("match window in champ select", () => {
  it("shows both teams by role, with their laner found from the picks", () => {
    const { view, needs } = draft(raw());
    expect(view).toMatchObject({ stage: "champselect", role: "adc", laner: { id: "Ezreal" } });
    expect(view.allies.map((p) => [p.role, p.champion?.id, p.isMe, p.locked])).toEqual([
      ["top", "Garen", false, true],
      ["adc", "Jinx", true, false],
    ]);
    expect(view.enemies.map((p) => [p.role, p.champion?.id])).toEqual([
      ["top", "Malphite"],
      [undefined, undefined],
      ["adc", "Ezreal"],
    ]);
    expect(needs).toContainEqual({ champion: "Ezreal", position: "adc" });
  });

  it("ranks your role's champions without the ones that are gone", () => {
    const { view } = draft(raw({ bans: { myTeamBans: [key("MissFortune")], theirTeamBans: [] } }));
    expect(view.picks).toMatchObject({ status: "ready", laneStatus: "loading" });
    expect(view.picks.best.map((p) => [p.champion.id, p.favorite])).toEqual([["Jinx", true]]);
  });

  it("stars the champions of your pool for that role", () => {
    const starred = (pools: BoardInput["settings"]["pools"]) => draft(raw(), { settings: { ...DEFAULT_SETTINGS, favorites: [], pools } }).view.picks.best.filter((p) => p.favorite).map((p) => p.champion.id);
    expect(starred({ adc: ["Jinx"] })).toEqual(["Jinx"]);
    expect(starred({ top: ["Jinx"] })).toEqual([]);
  });

  it("adds the lane numbers once they have loaded, for your pick as well", () => {
    const table = { status: "ok" as const, at: 0, rows: parseOpggMatchups(readFileSync(new URL("../../e2e/fixtures/opgg-sr-caitlyn-counters.html", import.meta.url), "utf8")) };
    const { view } = draft(raw({ myTeam: [ally(1, "Jinx", "bottom")] }), { matchups: { [matchupKey("Ezreal", "adc")]: table } });
    expect(view.lane).toMatchObject({ me: { id: "Jinx" }, games: 6753 });
    expect(view.lane?.winRate).toBeCloseTo(0.5247);
    expect(view.picks.best.find((p) => p.champion.id === "Jinx")?.lane?.games).toBe(6753);
  });

  it("suggests bans for the champion you want while nobody is picked", () => {
    const open = raw({ theirTeam: [] });
    expect(draft(open).needs).toEqual([{ champion: "Jinx", position: "adc" }]);
    const { view } = draft(open, { matchups: { [matchupKey("Jinx", "adc")]: { status: "ok", at: 0, rows: [{ championKey: "Ezreal", winRate: 0.47, games: 4000 }] } } });
    expect(view.banFor?.id).toBe("Jinx");
    expect(view.banIdeas.map((b) => [b.champion.id, b.winRate])).toEqual([["Ezreal", 0.47]]);
  });

  it("never shows a player League hides", () => {
    const { view } = draft(raw({ myTeam: [ally(0, "Garen", "top", { nameVisibilityType: "HIDDEN" }), ally(1, "Jinx", "bottom")] }), { profiles: { "P0#EUW": { ranks: [], topChampions: [], recent: [], level: 99 } as never } });
    expect(view.allies[0]).toMatchObject({ profile: "none" });
    expect(view.allies[0]).not.toHaveProperty("name");
    expect(view.allies[1]).toMatchObject({ name: "P1" });
  });

  it("hides names in streamer mode", () => {
    expect(draft(raw(), { settings: { ...DEFAULT_SETTINGS, streamerMode: true } }).view.allies.every((p) => !p.name)).toBe(true);
  });

  it("compares your champion with the bench and possible trades in ARAM and Mayhem", () => {
    const bench = [{ championId: key("MissFortune") }];
    const abyss = (r: Partial<ChampSelectRaw>, patch: Partial<BoardInput> = {}) => draft(raw({ theirTeam: [], myTeam: [ally(0, "Lux", ""), ally(1, "Ezreal", "")], benchChampions: bench, ...r }), { mode: "mayhem", ...patch });
    const { view, needs } = abyss({});
    expect(needs).toEqual([]);
    expect(view.swaps?.list.map((s) => [s.champion.id, s.source, s.verdict])).toEqual([
      ["MissFortune", "bench", "Swap if you can"],
      ["Lux", "team", "Ask to trade"],
      ["Ezreal", "you", "Your pick"],
    ]);
    expect(view.swaps).toMatchObject({ me: "Ezreal", upgrade: { name: "Miss Fortune", source: "bench" } });
    expect(view.swaps?.list[0]!.delta).toBeCloseTo(0.03);
    expect(abyss({ benchChampions: [], myTeam: [ally(1, "MissFortune", "")] }).view.swaps).toEqual({ me: "Miss Fortune", list: [expect.objectContaining({ source: "you" })] });
    expect(abyss({}, { tierList: undefined }).view.picks.status).toBe("loading");
    expect(abyss({}, { tierList: { status: "error", error: "down" } }).view.picks.status).toBe("error");
  });

  it("rates the cards you can choose from before you have a champion", () => {
    const { view } = draft(raw({ theirTeam: [], myTeam: [ally(1, null, "")], subsetChampionIds: [key("Ezreal"), key("MissFortune")] }), { mode: "mayhem" });
    expect(view.swaps?.list.map((s) => [s.champion.id, s.verdict])).toEqual([
      ["MissFortune", "Take this card"],
      ["Ezreal", "Weaker card"],
    ]);
    expect(view.swaps?.upgrade).toBeUndefined();
  });

  it("lists the strongest champions still open in Arena", () => {
    const { view } = draft(raw({ theirTeam: [], bans: { myTeamBans: [key("MissFortune")], theirTeamBans: [] } }), { mode: "arena" });
    expect(view.swaps).toBeUndefined();
    expect(view.picks.status).toBe("ready");
    const names = view.picks.best.map((p) => p.champion.id);
    expect(names).toContain("Jinx");
    expect(names).not.toContain("MissFortune");
    expect(names).not.toContain("Garen");
  });

  it("tells how to counter their team, lane opponent first, with your own abilities", () => {
    const theirTeam = [
      { cellId: 5, championId: key("Malphite"), assignedPosition: "" },
      { cellId: 6, championId: 0, assignedPosition: "" },
      { cellId: 7, championId: key("Ezreal"), assignedPosition: "" },
    ];
    const { view } = draft(raw({ theirTeam }));
    expect(view.counters.map((c) => [c.enemy.id, c.me?.id])).toEqual([
      ["Ezreal", "Jinx"],
      ["Malphite", "Jinx"],
    ]);
    expect(view.counters[1].dodge.find((d) => d.threat === "d")?.answer?.ability).toEqual({ key: "E" });
    expect(draft(raw({ theirTeam: [] })).view.counters).toEqual([]);
    const aram = draft(raw({ theirTeam }), { mode: "aram" });
    expect(aram.view.laner).toBeUndefined();
    expect(aram.view.counters.map((c) => c.enemy.id)).toEqual(["Malphite", "Ezreal"]);
  });

  it("says so when live stats are off or OP.GG fails", () => {
    expect(draft(raw(), { settings: { ...DEFAULT_SETTINGS, webStats: false } }).view.picks.status).toBe("off");
    expect(draft(raw(), { tierList: { status: "error" } }).view.picks.status).toBe("error");
    expect(draft(raw(), { tierList: undefined }).view.picks.status).toBe("loading");
  });
});

describe("counters for every lane", () => {
  const table = (...rows: Array<[string, number, number]>) => ({ status: "ok" as const, at: 0, rows: rows.map(([championKey, winRate, games]) => ({ championKey, winRate, games })) });

  it("shows the three best answers to each enemy and how your team's pick does", () => {
    const matchups = {
      [matchupKey("Ezreal", "adc")]: table(["Jinx", 0.52, 4000], ["MissFortune", 0.47, 3000], ["Vayne", 0.4, 5000], ["Lux", 0.3, 20], ["Ashe", 0.48, 2000], ["Garen", 0.2, 9000]),
      [matchupKey("Malphite", "top")]: table(["Garen", 0.45, 2500]),
    };
    const { view, needs } = draft(raw({ bans: { myTeamBans: [key("Vayne")], theirTeamBans: [] } }), { matchups });
    const answers = (id: string) => view.enemies.find((p) => p.champion?.id === id)?.answers;
    expect(answers("Ezreal")).toMatchObject({ status: "ok", mine: true, ours: { champion: { id: "Jinx" }, games: 4000 } });
    expect(answers("Ezreal")!.best.map((a) => a.champion.id)).toEqual(["MissFortune", "Ashe"]);
    expect(answers("Malphite")).toMatchObject({ mine: false, best: [], ours: { champion: { id: "Garen" }, winRate: 0.55 } });
    expect(needs).toEqual([
      { champion: "Ezreal", position: "adc" },
      { champion: "Malphite", position: "top" },
    ]);
  });

  it("says it's loading until the numbers are there, and stays away outside the Rift", () => {
    expect(draft(raw()).view.enemies.map((p) => p.answers?.status)).toEqual(["loading", undefined, "loading"]);
    expect(draft(raw(), { mode: "aram" }).view.enemies.every((p) => !p.answers)).toBe(true);
  });
});

describe("match window in a game", () => {
  const player = (id: string, team: "ORDER" | "CHAOS", position: string, more: Partial<PlayerState> = {}): PlayerState => ({ championName: id, champion: findChampion(data, id), riotId: `${id}#EUW`, team, position, level: 6, items: [], kills: 1, deaths: 2, assists: 3, creepScore: 60, isMe: false, ...more });
  const game = (patch: Partial<GameSnapshot> = {}): GameSnapshot => ({ source: "live", gameMode: "CLASSIC", gameTime: 700, gold: 0, me: player("Jinx", "ORDER", "BOTTOM", { isMe: true, level: 8 }), allies: [player("Garen", "ORDER", "TOP")], enemies: [player("Ezreal", "CHAOS", "BOTTOM"), player("Malphite", "CHAOS", "TOP")], ...patch });
  const profile = { level: 321, rank: { queue: "SOLORANKED", tier: "Gold", division: 2, lp: 40, wins: 60, losses: 40, winRate: 60 }, ranks: [], topChampions: [], recent: [] } as never;
  const play = (snap: GameSnapshot, patch: Partial<BoardInput> = {}) =>
    buildBoard({ data, settings: DEFAULT_SETTINGS, mode: "sr", champSelect: null, game: snap, power: teamPower(snap, data, { mode: "sr" }), profiles: { "Ezreal#EUW": profile, "Garen#EUW": "loading" }, tierList: { status: "ok", rows }, matchups: {}, timeline: [{ t: 600, teamItemGold: 1200, enemyItemGold: 1000 } as never], ...patch });

  it("shows rank and level for everyone on the loading screen, without live numbers", () => {
    const { view } = play(game({ loading: true }));
    expect(view.stage).toBe("loading");
    expect(view.enemies.find((p) => p.champion?.id === "Ezreal")?.profile).toMatchObject({ level: 321, tier: "Gold", winRate: 60 });
    expect(view.allies[0]).toMatchObject({ role: "top", profile: "loading" });
    expect(view.enemies.every((p) => !p.live)).toBe(true);
    expect(view.objectives).toBeUndefined();
  });

  it("adds score, lanes, gold and objectives once it starts", () => {
    const { view, needs } = play(game());
    expect(view).toMatchObject({ stage: "game", gameTime: 700, laner: { id: "Ezreal" }, kills: { ally: 2, enemy: 2 } });
    expect(view.allies.find((p) => p.isMe)?.live).toMatchObject({ level: 8, cs: 60, csPerMin: 5.1, killShare: 1, kills: 1 });
    expect(view.lanes.map((l) => [l.role, l.level, l.mine])).toEqual([
      ["top", 0, false],
      ["adc", 2, true],
    ]);
    expect(view.goldHistory).toEqual([{ t: 600, diff: 1000 }]);
    expect(view.objectives?.timers.length).toBeGreaterThan(0);
    expect(view.picks.status).toBe("off");
    expect(needs).toContainEqual({ champion: "Ezreal", position: "adc" });
  });

  it("tells who plays together, on which champions and with how much mastery", () => {
    const recent = [1, 2, 3].map((hour) => ({ result: "WIN", champion: "Garen", championKey: "Garen", kills: 2, deaths: 1, assists: 4, queue: "SOLORANKED", playedAt: new Date(Date.UTC(2026, 11, 1, hour)).toISOString() }));
    const known = { ...(profile as object), recent };
    const garen = { ...known, topChampions: [{ name: "Garen", key: "garen", wins: 6, losses: 4, winRate: 60 }], mastery: [{ key: "Garen", level: 12, points: 150_000 }] };
    const { view } = play(game(), { profiles: { "Jinx#EUW": known, "Garen#EUW": garen, "Ezreal#EUW": known } as never });
    expect(view.allies.map((p) => [p.champion?.id, p.premade])).toEqual([
      ["Garen", { group: 0, games: 3, with: [view.allies[1]!.key] }],
      ["Jinx", { group: 0, games: 3, with: [view.allies[0]!.key] }],
    ]);
    expect(view.enemies.every((p) => !p.premade)).toBe(true);
    expect(view.allies[0]!.profile).toMatchObject({ mastery: { level: 12, points: 150_000 }, mains: [{ champion: { id: "Garen" }, games: 10, winRate: 60 }] });
  });

  it("falls back to mastery for what someone plays most", () => {
    const newcomer = { ...(profile as object), mastery: [{ key: "Lux", level: 7, points: 90_000 }, { key: "NotAChampion", level: 1, points: 1 }] };
    const { view } = play(game(), { profiles: { "Ezreal#EUW": newcomer } as never });
    expect(view.enemies.find((p) => p.champion?.id === "Ezreal")!.profile).toMatchObject({ mains: [{ champion: { id: "Lux" }, points: 90_000 }] });
  });

  it("compares you with your lane opponent and the match, in a Rift game only", () => {
    const row = (view: ReturnType<typeof play>["view"], key: string) => view.compare?.rows.find((r) => r.key === key);
    const { view } = play(game());
    expect(row(view, "level")).toEqual({ key: "level", you: 8, laner: 6, match: 6 });
    expect(view.compare?.rankGames).toBe(0);
    expect(play(game({ loading: true })).view.compare).toBeUndefined();
    expect(play(game(), { mode: "aram" }).view.compare).toBeUndefined();
  });

  it("shows ability names, icons and cooldowns once they have loaded", () => {
    const spell = { key: "R" as const, name: "Unstoppable Force", icon: "malphite-r.png", description: "", cooldown: "130/105/80" };
    const { view } = play(game({ loading: true }), { book: { Malphite: [spell] } });
    expect(view.counters.map((c) => c.enemy.id)).toEqual(["Ezreal", "Malphite"]);
    expect(view.counters[0].wait.ability).toEqual({ key: "E" });
    expect(view.counters[1].wait.ability).toEqual({ key: "R", name: "Unstoppable Force", icon: "malphite-r.png", cooldown: "130–80" });
  });

  it("asks for the abilities of the enemies and your own champion", () => {
    expect(matchChampions(null, game()).map((c) => c.id)).toEqual(["Jinx", "Ezreal", "Malphite"]);
    expect(matchChampions(parseChampSelect(raw(), data), null).map((c) => c.id)).toEqual(["Jinx", "Ezreal", "Malphite"]);
    expect(matchChampions(null, null)).toEqual([]);
  });

  it("is idle without champ select or a game", () => {
    const { view, needs } = buildBoard({ data, settings: DEFAULT_SETTINGS, mode: "sr", champSelect: null, game: null, profiles: {}, matchups: {}, timeline: [], position: "adc" });
    expect(view).toMatchObject({ stage: "idle", allies: [], enemies: [], counters: [] });
    expect(view.role).toBeUndefined();
    expect(needs).toEqual([]);
  });
});

describe("bot lane, two against two", () => {
  const four = (patch: Partial<ChampSelectRaw> = {}) =>
    raw({
      myTeam: [ally(0, "Garen", "top"), ally(1, "Jinx", "bottom"), ally(2, "Lux", "utility")],
      theirTeam: [
        { cellId: 5, championId: key("Ezreal"), assignedPosition: "bottom" },
        { cellId: 6, championId: key("Malphite"), assignedPosition: "utility" },
      ],
      ...patch,
    });

  it("asks for the numbers it needs and shows once all four are known", () => {
    const { view, needs, pairs } = draft(four());
    expect(view.botLane).toMatchObject({ mine: [{ id: "Jinx" }, { id: "Lux" }], theirs: [{ id: "Ezreal" }, { id: "Malphite" }], loading: true });
    expect(needs).toEqual(expect.arrayContaining([{ champion: "Ezreal", position: "adc" }, { champion: "Malphite", position: "support" }]));
    expect(pairs).toEqual(["Jinx", "Ezreal"]);
  });

  it("puts lane and pair numbers together", () => {
    const table = (championKey: string, winRate: number) => ({ status: "ok" as const, at: 0, rows: [{ championKey, winRate, games: 4000 }] as never });
    const { view } = draft(four(), {
      matchups: { [matchupKey("Ezreal", "adc")]: table("Jinx", 0.48), [matchupKey("Malphite", "support")]: table("Lux", 0.5) },
      pairs: { Jinx: table("Lux", 0.53), Ezreal: table("Malphite", 0.5) },
    });
    expect(view.botLane).toMatchObject({ loading: false, adc: { games: 4000 }, together: { you: { winRate: 0.53, games: 4000 } } });
    expect(view.botLane!.chance).toBeGreaterThan(0.5);
  });

  it("stays away when you play somewhere else or a champion is missing", () => {
    expect(draft(four({ localPlayerCellId: 0 })).view.botLane).toBeUndefined();
    expect(draft(raw()).view.botLane).toBeUndefined();
  });
});
