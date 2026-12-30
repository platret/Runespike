import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { loadLanguage, setLanguage } from "../../i18n";
import { te } from "../../i18nText";
import type { Champion } from "../types";
import { lcuPosition, lcuQueue, parseClientPlayer, parseLcuHistory, withClientPlayer } from "./lcuHistory";
import { scoutTags, type PlayerProfile, type RecentGame } from "./opggProfile";

beforeAll(async () => {
  await loadLanguage("es");
  await loadLanguage("pt");
});

// SYNTHETIC fixture shaped like the League client's match history fetched by puuid (made-up
// player, made-up numbers): one participant per game, the player itself.
const PUUID = "00000000-0000-0000-0000-000000000001";
const NOW = Date.parse("2026-11-20T22:00:00Z");
const byKey = new Map<number, Champion>([
  [103, { id: "Ahri", key: 103, name: "Ahri" } as Champion],
  [62, { id: "MonkeyKing", key: 62, name: "Wukong" } as Champion],
]);

type Over = { stats?: Record<string, unknown>; timeline?: Record<string, unknown>; championId?: number; [k: string]: unknown };
function lcuGame(i: number, { stats = {}, timeline, championId = 103, ...rest }: Over = {}) {
  return {
    gameId: 9000 + i,
    gameCreation: NOW - (i + 1) * 3_600_000,
    gameDuration: 1500,
    gameMode: "CLASSIC",
    gameType: "MATCHED_GAME",
    queueId: 420,
    participantIdentities: [{ participantId: 1, player: { puuid: PUUID, gameName: "Player", tagLine: "X" } }],
    participants: [
      {
        participantId: 1,
        championId,
        stats: { win: i % 2 === 0, kills: 5, deaths: 4, assists: 7, firstBloodKill: false, firstBloodAssist: false, totalMinionsKilled: 150, neutralMinionsKilled: 10, ...stats },
        timeline: timeline ?? { lane: "MIDDLE", role: "SOLO" },
      },
    ],
    ...rest,
  };
}
const history = (games: unknown[]) => ({ accountId: 1, platformId: "NA1", puuid: PUUID, games: { gameCount: games.length, games } });

describe("League client history: parsing", () => {
  it("turns client games into recent games, newest first", () => {
    const raw = history([lcuGame(1), lcuGame(0, { stats: { firstBloodKill: true, win: true, kills: 11 }, championId: 62 })]);
    const [a, b] = parseLcuHistory(raw, byKey, PUUID);
    expect(a).toEqual({
      result: "WIN",
      champion: "Wukong",
      championKey: "MonkeyKing",
      kills: 11,
      deaths: 4,
      assists: 7,
      queue: "SOLORANKED",
      position: "MID",
      roughRole: true,
      cs: 160,
      playedAt: new Date(NOW - 3_600_000).toISOString(),
      firstBlood: true,
      firstBloodAssist: false,
      durationSec: 1500,
    });
    expect(b).toMatchObject({ result: "LOSE", champion: "Ahri", firstBlood: false });
  });
  it("finds the player among several participants by puuid", () => {
    const g = lcuGame(0, { stats: { kills: 9 } });
    const other = { participantId: 2, championId: 62, stats: { win: false, kills: 1, deaths: 9, assists: 0 } };
    const game = {
      ...g,
      participantIdentities: [{ participantId: 2, player: { puuid: "00000000-0000-0000-0000-000000000002" } }, ...g.participantIdentities],
      participants: [other, ...g.participants],
    };
    expect(parseLcuHistory(history([game]), byKey, PUUID)[0]).toMatchObject({ champion: "Ahri", kills: 9 });
    // Without a puuid to go by, a game listing several players can't be read.
    expect(parseLcuHistory({ games: { games: [game] } }, byKey)).toEqual([]);
  });
  it("marks remakes and leaves out custom, bot and unreadable games", () => {
    const games = parseLcuHistory(
      history([
        lcuGame(0, { stats: { gameEndedInEarlySurrender: true } }),
        lcuGame(1, { gameType: "CUSTOM_GAME", queueId: 0 }),
        lcuGame(2, { queueId: 850 }),
        lcuGame(3, { stats: { win: "yes" } }),
        lcuGame(4, { participants: [] }),
        lcuGame(5, { championId: 999 }),
      ]),
      byKey,
      PUUID,
    );
    expect(games.map((g) => g.result)).toEqual(["REMAKE", "LOSE"]);
    // An unknown champion (newer than the static data) still counts for the habits.
    expect(games[1]).toMatchObject({ champion: "Champion 999", championKey: "999" });
  });
  it("copes with hidden or empty histories", () => {
    expect(parseLcuHistory(null, byKey)).toEqual([]);
    expect(parseLcuHistory({ errorCode: "RESOURCE_NOT_FOUND", httpStatus: 404 }, byKey)).toEqual([]);
    expect(parseLcuHistory(history([]), byKey)).toEqual([]);
    expect(parseLcuHistory({ games: { games: "nope" } }, byKey)).toEqual([]);
  });
  it("maps queues and modes to the names scouting compares", () => {
    expect(lcuQueue(420)).toBe("SOLORANKED");
    expect(lcuQueue(440)).toBe("FLEXRANKED");
    expect(lcuQueue(400)).toBe("NORMAL");
    expect(lcuQueue(490)).toBe("NORMAL");
    expect(lcuQueue(450)).toBe("ARAM");
    expect(lcuQueue(2400)).toBe("ARAM_MAYHEM");
    expect(lcuQueue(1700)).toBe("ARENA");
    expect(lcuQueue(undefined, "KIWI")).toBe("ARAM_MAYHEM");
    expect(lcuQueue(undefined, "ARAM")).toBe("ARAM");
    expect(lcuQueue(undefined, "CHERRY")).toBe("ARENA");
    expect(lcuQueue(12345, "SOMETHINGNEW")).toBe("SOMETHINGNEW");
    expect(lcuQueue()).toBe("UNKNOWN");
  });
  it("reads lanes only where they mean something", () => {
    expect(lcuPosition("BOTTOM", "DUO_SUPPORT")).toBe("SUPPORT");
    expect(lcuPosition("BOTTOM", "DUO_CARRY")).toBe("ADC");
    expect(lcuPosition("BOTTOM", "CARRY")).toBe("ADC");
    expect(lcuPosition("NONE", "SUPPORT")).toBe("SUPPORT");
    expect(lcuPosition("BOTTOM", "DUO")).toBeUndefined();
    expect(lcuPosition("NONE", "NONE")).toBeUndefined();
    const aram = parseLcuHistory(history([lcuGame(0, { queueId: 450, gameMode: "ARAM", timeline: { lane: "MIDDLE", role: "DUO" } })]), byKey, PUUID);
    expect(aram[0].position).toBeUndefined();
    expect(aram[0].queue).toBe("ARAM");
  });
  it("reads durations sent in milliseconds", () => {
    expect(parseLcuHistory(history([lcuGame(0, { gameDuration: 1_500_000 })]), byKey, PUUID)[0].durationSec).toBe(1500);
  });
});

describe("League client history: filling the OP.GG profile", () => {
  const games: RecentGame[] = parseLcuHistory(history([lcuGame(0), lcuGame(1)]), byKey, PUUID);
  const opgg: PlayerProfile = { riotId: "Player#X", ranks: [], recent: [], topChampions: [{ name: "Ahri", key: "ahri", wins: 30, losses: 20, winRate: 60 }], source: "json" };

  it("fills an OP.GG profile without recent games", () => {
    const p = withClientPlayer(opgg, "Player#X", { games })!;
    expect(p.recent).toEqual(games);
    expect(p.recentSource).toBe("lcu");
    expect(p.topChampions).toEqual(opgg.topChampions);
    expect(p.latestGameAt).toBe(games[0].playedAt);
    // OP.GG knows of a newer game: kept.
    const newer = new Date(NOW).toISOString();
    expect(withClientPlayer({ ...opgg, latestGameAt: newer }, "Player#X", { games })!.latestGameAt).toBe(newer);
  });
  it("merges both lists: the client's newer games, OP.GG's details, no game twice", () => {
    const [newest, older] = games as [RecentGame, RecentGame];
    const seen = { ...older, championKey: older.championKey.toLowerCase(), position: "MID", opScore: 7, playedAt: new Date(Date.parse(older.playedAt!) + 90_000).toISOString() };
    delete seen.roughRole;
    const old = { ...seen, kills: 1, playedAt: new Date(Date.parse(older.playedAt!) - 9 * 86_400_000).toISOString() };
    const p = withClientPlayer({ ...opgg, recent: [seen, old], latestGameAt: old.playedAt }, "Player#X", { games })!;
    expect(p.recent).toHaveLength(3);
    expect(p.recent[0]).toEqual(newest);
    expect(p.recent[1]).toMatchObject({ opScore: 7, position: "MID", durationSec: older.durationSec });
    expect(p.recent[1]!.roughRole).toBeUndefined();
    expect(p.latestGameAt).toBe(newest.playedAt);
  });
  it("finds the same game by the champion's name, and keeps what only the client knows", () => {
    const mine: RecentGame = { ...games[0]!, champion: "Wukong", championKey: "MonkeyKing", position: "TOP", roughRole: true };
    const theirs: RecentGame = { ...mine, championKey: "wukong", position: undefined, roughRole: undefined };
    const p = withClientPlayer({ ...opgg, recent: [theirs] }, "Player#X", { games: [mine] })!;
    expect(p.recent).toHaveLength(1);
    expect(p.recent[0]).toMatchObject({ position: "TOP", roughRole: true });
    expect(withClientPlayer(p, "Player#X", { games: [mine] })!.recent).toEqual(p.recent);
  });
  it("a champion the app doesn't know yet still counts", () => {
    expect(parseClientPlayer({ mastery: [{ championId: 99_999, championLevel: 12, championPoints: 190_000 }] }, byKey).mastery).toEqual([{ key: "99999", level: 12, points: 190_000 }]);
    expect(parseClientPlayer({ mastery: [] }, byKey).mastery).toEqual([]);
    expect(parseClientPlayer({ mastery: null }, byKey).mastery).toBeUndefined();
  });
  it("builds a minimal profile when OP.GG has nothing", () => {
    expect(withClientPlayer(undefined, "Player#X", { games })).toEqual({ riotId: "Player#X", ranks: [], recent: games, topChampions: [], source: "lcu", recentSource: "lcu", latestGameAt: games[0].playedAt });
    expect(withClientPlayer(undefined, "Player#X", { games: [] })).toBeUndefined();
    expect(withClientPlayer(opgg, "Player#X", { games: [] })).toEqual(opgg);
  });
  it("takes level, rank and mastery from the client where OP.GG has none", () => {
    const client = parseClientPlayer(
      {
        level: 214,
        icon: 588,
        queues: [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", division: "II", leaguePoints: 45, wins: 60, losses: 0 }, { queueType: "RANKED_TFT", tier: "GOLD" }],
        mastery: [{ championId: 103, championLevel: 5, championPoints: 40_000 }, { championId: 62, championLevel: 9, championPoints: 210_000 }, { championId: 0 }],
      },
      byKey,
    );
    expect(client.mastery).toEqual([{ key: "MonkeyKing", level: 9, points: 210_000 }, { key: "Ahri", level: 5, points: 40_000 }]);
    const alone = withClientPlayer(undefined, "Player#X", { games, ...client })!;
    expect(alone).toMatchObject({ level: 214, iconId: 588, source: "client", rank: { tier: "Gold", division: 2, lp: 45, wins: 0, losses: 0 } });
    const both = withClientPlayer({ ...opgg, level: 30, ranks: [{ queue: "SOLORANKED", tier: "Silver", wins: 5, losses: 5, winRate: 50 }] }, "Player#X", { games, ...client })!;
    expect(both).toMatchObject({ level: 30, source: "json", ranks: [{ tier: "Silver" }], mastery: client.mastery });
    expect(parseClientPlayer(null, byKey)).toEqual({});
  });
  it("history tags work from the client's games", () => {
    const feeding = parseLcuHistory(history(Array.from({ length: 10 }, (_, i) => lcuGame(i, { stats: { win: false, deaths: 11, kills: 2 } }))), byKey, PUUID);
    const tags = scoutTags(withClientPlayer(undefined, "Player#X", { games: feeding })!, undefined, "CLASSIC", { now: NOW }).map((t) => t.label);
    expect(tags).toContain("Dies a lot");
    expect(tags).toContain("Lost last 10");
  });
});

describe("farm, vision and mastery tags", () => {
  const labels = (stats: Record<string, unknown>, more: { points?: number; timeline?: Record<string, unknown> } = {}) => {
    const games = parseLcuHistory(history(Array.from({ length: 8 }, (_, i) => lcuGame(i, { stats, timeline: more.timeline }))), byKey, PUUID);
    const profile = withClientPlayer(undefined, "Player#X", { games, ...(more.points ? { mastery: [{ key: "Ahri", level: 20, points: more.points }] } : {}) })!;
    return scoutTags(profile, byKey.get(103), "CLASSIC", { now: NOW }).map((t) => t.label);
  };

  it("tells good farmers from bad ones, laners only", () => {
    expect(labels({ totalMinionsKilled: 200 })).toContain("Good CSer");
    expect(labels({ totalMinionsKilled: 90 })).toContain("Low CS");
    expect(labels({ totalMinionsKilled: 20 }, { timeline: { lane: "BOTTOM", role: "SUPPORT" } })).not.toContain("Low CS");
  });

  it("expects more vision from a support", () => {
    expect(labels({ visionScore: 30 })).toContain("Good vision");
    expect(labels({ visionScore: 30 }, { timeline: { lane: "BOTTOM", role: "SUPPORT" } })).not.toContain("Good vision");
    expect(labels({ visionScore: 60 }, { timeline: { lane: "BOTTOM", role: "SUPPORT" } })).toContain("Good vision");
  });

  it("names who put a lot of time into the champion, in every language", () => {
    expect(labels({}, { points: 350_000 })).toContain("Main");
    expect(labels({}, { points: 60_000 })).not.toContain("Main");
    setLanguage("es");
    expect(te("350,000 mastery points on Ahri.")).toBe("350,000 puntos de maestría con Ahri.");
    setLanguage("en");
  });
});

describe("first blood tag", () => {
  const ARAM = "ARAM";
  const fbGames = (n: number, took: number, o: Over = {}) =>
    parseLcuHistory(history(Array.from({ length: n }, (_, i) => lcuGame(i, { ...o, stats: { firstBloodKill: i < took, firstBloodAssist: i >= took && i < took + 3 } }))), byKey, PUUID);
  const tag = (games: RecentGame[], queue = "CLASSIC") =>
    scoutTags(withClientPlayer(undefined, "Player#X", { games })!, undefined, queue, { now: NOW }).find((t) => /first blood/i.test(t.label));

  afterEach(() => setLanguage("en"));

  it("first blood often: 35%+ of 12+ games", () => {
    expect(tag(fbGames(12, 5))).toEqual({ label: "First blood often", tone: "warn", detail: "Took first blood in 5 of their last 12 games (about 1 in 10 is typical)." });
    expect(tag(fbGames(12, 4))).toBeUndefined();
    // Too few games to tell.
    expect(tag(fbGames(11, 5))).toBeUndefined();
  });
  it("usually gets first blood: 50%+, and it competes for the loading screen spots", () => {
    const games = fbGames(12, 6);
    expect(tag(games)?.label).toBe("Usually gets first blood");
    const top = scoutTags(withClientPlayer(undefined, "Player#X", { games })!, undefined, "CLASSIC", { now: NOW }).slice(0, 2).map((t) => t.label);
    expect(top).toContain("Usually gets first blood");
  });
  it("assists don't count, and OP.GG games (no first-blood data) never tag", () => {
    expect(tag(fbGames(10, 0))).toBeUndefined();
    const opgg = fbGames(10, 10).map(({ firstBlood: _f, firstBloodAssist: _a, ...g }) => g);
    expect(tag(opgg)).toBeUndefined();
  });
  it("names the mode when only part of the history is comparable", () => {
    const aram = fbGames(12, 5, { queueId: 450, gameMode: "ARAM" });
    const rift = fbGames(3, 0).map((g) => ({ ...g, playedAt: new Date(NOW - 30 * 3_600_000).toISOString() }));
    expect(tag([...aram, ...rift], ARAM)?.detail).toBe("Took first blood in 5 of their last 12 ARAM games (about 1 in 10 is typical).");
    // ARAM Mayhem ("KIWI") compares with ARAM games too.
    expect(tag([...aram, ...rift], "KIWI")?.detail).toBe("Took first blood in 5 of their last 12 ARAM games (about 1 in 10 is typical).");
  });
  it("translates the tag, its detail and the client-history inactivity note", () => {
    setLanguage("es");
    expect(te("Usually gets first blood")).toBe("Suele hacer la primera sangre");
    expect(te("Took first blood in 4 of their last 10 games (about 1 in 10 is typical).")).toBe("Hizo la primera sangre en 4 de sus últimas 10 partidas (lo normal es 1 de cada 10).");
    setLanguage("pt");
    expect(te("First blood often")).toBe("Primeiro abate com frequência");
    expect(te("Took first blood in 4 of their last 8 ARAM games (about 1 in 10 is typical).")).toBe("Fez o primeiro abate em 4 das últimas 8 partidas de ARAM (o normal é cerca de 1 em 10).");
    expect(te("Last game in their match history was 40 days ago, so they may be rusty.")).toBe("A última partida no histórico foi há 40 dias, então pode estar enferrujado.");
  });
  it("inactivity from the client's history says where it comes from", () => {
    const old = fbGames(5, 0).map((g) => ({ ...g, playedAt: new Date(NOW - 40 * 86_400_000).toISOString() }));
    const p = withClientPlayer(undefined, "Player#X", { games: old })!;
    expect(scoutTags(p, undefined, "CLASSIC", { now: NOW }).find((t) => t.label === "Inactive")?.detail).toBe("Last game in their match history was 40 days ago, so they may be rusty.");
  });
});
