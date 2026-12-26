import { analyzeComp } from "../engine/comp";
import { banIdeas, counterPicks, enemyNotes, laneResult, type CounterPick } from "../engine/counterPicks";
import { counterCards, type SpellBook } from "../engine/counterplay";
import { comparison } from "../engine/compare";
import { laneOpponent, seatRoles, type Seat } from "../engine/enemyRoles";
import type { GameModeKind } from "../engine/mode";
import { objectives } from "../engine/objectives";
import { LANES, type TeamPower } from "../engine/power";
import { premades } from "../engine/premades";
import { opggPosition } from "../engine/sources/opgg";
import { rankLabel, sameChamp, scoutTags, summarizeProfile, type PlayerProfile } from "../engine/sources/opggProfile";
import { findTierRow, TIER_POSITIONS, type ChampionTierRow, type TierPosition } from "../engine/sources/tierlists";
import { inventoryValue } from "../engine/intel";
import type { TimelineSample } from "../engine/timeline";
import type { PickAdvice } from "../engine/pickTypes";
import type { Champion, GameSnapshot, PlayerState, StaticData } from "../engine/types";
import type { BoardBuilds, BoardChampion, BoardMain, BoardPick, BoardPlayer, BoardProfile, BoardView } from "../views/boardView";
import { matchupKey, themeVars, type ChampSelectState, type MatchupTable, type Settings, type TierListState } from "./store";

export interface BoardInput {
  data: StaticData;
  settings: Settings;
  mode: GameModeKind;
  champSelect: ChampSelectState | null;
  game: GameSnapshot | null;
  power?: TeamPower;
  profiles: Record<string, PlayerProfile | "loading" | "error" | "private">;
  tierList?: TierListState;
  matchups: Record<string, MatchupTable>;
  timeline: TimelineSample[];
  position?: string;
  builds?: BoardBuilds;
  advice?: PickAdvice;
  book?: SpellBook;
}

export interface BoardNeeds {
  position: TierPosition;
  champions: string[];
}

const BEST = 8;
const YOURS = 4;
const TEAM = 5;
const TAGS = 3;
const MAINS = 3;
const FORM = 10;

const face = (c: Champion): BoardChampion => ({ id: c.id, name: c.name, icon: c.icon });
const order = (r?: TierPosition) => (r ? TIER_POSITIONS.indexOf(r) : TIER_POSITIONS.length);
const byRole = (list: BoardPlayer[]) => (list.some((p) => p.role) ? [...list].sort((a, b) => order(a.role) - order(b.role)) : list);

function mainsOf(p: PlayerProfile, data: StaticData): BoardMain[] {
  if (!p.topChampions.length) {
    return (p.mastery ?? []).slice(0, MAINS).flatMap((m) => {
      const c = data.championsById.get(m.key);
      return c ? [{ champion: face(c), points: m.points }] : [];
    });
  }
  return p.topChampions.slice(0, MAINS).flatMap((top) => {
    const c = data.champions.find((x) => sameChamp(top, x));
    return c ? [{ champion: face(c), games: top.wins + top.losses, winRate: top.winRate }] : [];
  });
}

function profileOf(o: BoardInput, id: string | undefined, champion?: Champion, queue?: string, position?: string): BoardPlayer["profile"] {
  const p = id ? o.profiles[id] : undefined;
  if (p === "loading") return "loading";
  if (!p || typeof p !== "object") return "none";
  const s = summarizeProfile(p, champion);
  const known = p.source !== "lcu";
  const mastery = champion && p.mastery?.find((m) => m.key === champion.id);
  const role = opggPosition(s.mainRole);
  const out: BoardProfile = {
    ...(p.level !== undefined ? { level: p.level } : {}),
    rank: known ? rankLabel(p.rank) : "",
    ...(known && p.rank ? { tier: p.rank.tier } : {}),
    ...(s.seasonWinRate !== undefined ? { winRate: s.seasonWinRate } : {}),
    games: s.seasonGames,
    ...(s.champion?.games ? { champion: { games: s.champion.games, winRate: s.champion.winRate } } : {}),
    ...(mastery ? { mastery: { level: mastery.level, points: mastery.points } } : {}),
    mains: mainsOf(p, o.data),
    ...(role ? { role } : {}),
    ...(s.avg ? { avg: { kills: s.avg.kills, deaths: s.avg.deaths, assists: s.avg.assists } } : {}),
    form: s.form.slice(0, FORM).map((r) => r === "WIN"),
    tags: scoutTags(p, champion, queue, { position }).slice(0, TAGS),
  };
  return out;
}

function withPremades(players: BoardPlayer[], ids: Array<string | undefined>, profiles: BoardInput["profiles"]): BoardPlayer[] {
  const team = ids.flatMap((id) => {
    const p = id ? profiles[id] : undefined;
    return id && typeof p === "object" ? [{ id, recent: p.recent }] : [];
  });
  const groups = premades(team);
  if (!groups.length) return players;
  return players.map((p, i) => {
    const group = groups.findIndex((g) => g.members.includes(ids[i] ?? ""));
    if (group < 0) return p;
    const mates = players.filter((_, j) => j !== i && groups[group]!.members.includes(ids[j] ?? ""));
    return { ...p, premade: { group, games: groups[group]!.games, with: mates.map((m) => m.key) } };
  });
}

function draftTeams(o: BoardInput, cs: ChampSelectState, rows: ChampionTierRow[]) {
  const grade = (c?: Champion, role?: TierPosition) => (c ? findTierRow(rows, c.id, role)?.tier : undefined);
  const names = !o.settings.streamerMode;
  const allies = (cs.mates ?? []).map((m, i): BoardPlayer => {
    const champion = m.champion ?? m.hover;
    const role = opggPosition(m.position);
    return {
      key: `a${i}`,
      isMe: m.isMe,
      role,
      ...(champion ? { champion: face(champion), grade: grade(champion, role) } : {}),
      locked: !!m.champion && m.locked !== false,
      ...(m.riotId && names ? { name: m.riotId.split("#")[0] } : {}),
      notes: [],
      profile: profileOf(o, m.riotId, champion, o.mode === "sr" ? "SOLORANKED" : "ARAM", m.position),
    };
  });
  const seats = (cs.foes ?? []).map((f) => ({ champion: f.champion, role: opggPosition(f.position), cell: f.cell }));
  const foes = o.mode === "sr" ? seatRoles(seats, rows) : seats;
  const enemies = foes.map(
    (f): BoardPlayer => ({
      key: `e${f.cell}`,
      isMe: false,
      role: f.role,
      ...(f.champion ? { champion: face(f.champion), grade: grade(f.champion, f.role) } : {}),
      locked: !!f.champion,
      notes: f.champion ? enemyNotes(f.champion) : [],
      profile: "none",
    }),
  );
  const ids = (cs.mates ?? []).map((m) => m.riotId);
  return { allies: byRole(withPremades(allies, ids, o.profiles)), enemies: byRole(enemies), foes: foes as Seat[] };
}

function gameTeams(o: BoardInput, game: GameSnapshot, rows: ChampionTierRow[]) {
  const names = !o.settings.streamerMode;
  const queue = game.gameMode === "CLASSIC" ? "SOLORANKED" : game.gameMode;
  const minutes = game.gameTime / 60;
  const kills = (team: PlayerState[]) => team.reduce((s, p) => s + p.kills, 0);
  const teamKills = { ally: kills([game.me, ...game.allies]), enemy: kills(game.enemies) };
  const row = (p: PlayerState, i: number, enemy: boolean): BoardPlayer => {
    const role = opggPosition(p.position);
    const total = enemy ? teamKills.enemy : teamKills.ally;
    return {
      key: `${enemy ? "e" : "a"}${p.riotId || i}`,
      isMe: p.isMe,
      role,
      ...(p.champion ? { champion: face(p.champion), grade: findTierRow(rows, p.champion.id, role)?.tier } : {}),
      locked: true,
      ...(names && p.riotId.includes("#") ? { name: p.riotId.split("#")[0] } : {}),
      notes: enemy && p.champion ? enemyNotes(p.champion) : [],
      profile: profileOf(o, p.riotId, p.champion, queue, p.position),
      ...(game.loading
        ? {}
        : {
            live: {
              level: p.level,
              kills: p.kills,
              deaths: p.deaths,
              assists: p.assists,
              ...(p.creepScore !== undefined ? { cs: p.creepScore, ...(minutes >= 1 ? { csPerMin: Math.round((p.creepScore / minutes) * 10) / 10 } : {}) } : {}),
              ...(total ? { killShare: Math.min(1, (p.kills + p.assists) / total) } : {}),
              gold: inventoryValue(p, o.data),
              items: p.items.flatMap((i) => {
                const it = o.data.items.get(i.id);
                return it && it.cost > 0 ? [{ id: it.id, name: it.name, icon: it.icon }] : [];
              }),
            },
          }),
    };
  };
  const team = (list: PlayerState[], enemy: boolean) =>
    byRole(
      withPremades(
        list.map((p, i) => row(p, i, enemy)),
        list.map((p) => p.riotId),
        o.profiles,
      ),
    );
  return {
    allies: team([game.me, ...game.allies], false),
    enemies: team(game.enemies, true),
    foes: game.enemies.map((p): Seat => ({ champion: p.champion, role: opggPosition(p.position) })),
  };
}

const damageOf = (champs: Champion[]) => {
  if (!champs.length) return undefined;
  const { ad, ap } = analyzeComp(champs).damage;
  return { ad, ap };
};

function compare(o: BoardInput, game: GameSnapshot, laner?: Champion, role?: TierPosition) {
  const peers = [...game.allies, ...game.enemies].flatMap((p) => {
    const profile = o.profiles[p.riotId];
    return typeof profile === "object" ? [profile.recent] : [];
  });
  return comparison({ game, data: o.data, laner: game.enemies.find((p) => p.champion?.id === laner?.id), peers, position: role?.toUpperCase() });
}

const known = (list: Array<Champion | undefined>) => list.filter((c): c is Champion => !!c);

export const matchChampions = (cs: ChampSelectState | null, game: GameSnapshot | null): Champion[] =>
  known(cs ? [cs.me ?? cs.hover, ...(cs.foes ?? []).map((f) => f.champion)] : game ? [game.me.champion, ...game.enemies.map((p) => p.champion)] : []);

export function buildBoard(o: BoardInput): { view: BoardView; needs?: BoardNeeds } {
  const { data, settings, mode, champSelect: cs, game } = o;
  const rows = o.tierList?.rows ?? [];
  const sr = mode === "sr";
  const stage: BoardView["stage"] = cs ? "champselect" : game ? (game.loading ? "loading" : "game") : "idle";
  const role = sr && stage !== "idle" ? (opggPosition(cs ? cs.position : game?.me.position) ?? opggPosition(o.position)) : undefined;
  const { allies, enemies, foes } = cs ? draftTeams(o, cs, rows) : game ? gameTeams(o, game, rows) : { allies: [], enemies: [], foes: [] as Seat[] };
  const mine = cs ? cs.me : game?.me.champion;
  const allyChamps = cs ? cs.team : game ? known([game.me.champion, ...game.allies.map((p) => p.champion)]) : [];
  const enemyChamps = known(foes.map((f) => f.champion));
  const laner = laneOpponent(foes, role);
  const table = laner && role ? o.matchups[matchupKey(laner.id, role)] : undefined;
  const hopeful = role ? (cs?.hover ?? mine ?? known(settings.favorites.map((id) => data.championsById.get(id))).find((c) => rows.some((r) => r.championKey === c.id && r.position === role))) : undefined;
  const wantsBans = !!cs && !!role && !!hopeful && !enemyChamps.length;
  const banTable = wantsBans ? o.matchups[matchupKey(hopeful.id, role)] : undefined;
  const banned = cs?.bans ?? { ally: [], enemy: [] };

  const stars = new Set(settings.favorites);
  const toPick = (p: CounterPick): BoardPick => ({ champion: face(p.champion), grade: p.row.tier, winRate: p.row.winRate, ...(p.lane ? { lane: p.lane } : {}), reasons: p.reasons, favorite: stars.has(p.champion.id) });
  const ranked =
    cs && role && rows.length
      ? counterPicks({ data, rows, position: role, enemies: enemyChamps, taken: [...cs.team.filter((c) => c.id !== cs.me?.id), ...banned.ally, ...banned.enemy], laner, matchups: table?.rows })
      : [];
  const best = ranked.slice(0, BEST);
  const status = !cs || !role ? "off" : !settings.webStats ? "off" : ranked.length ? "ready" : o.tierList?.status === "error" ? "error" : "loading";
  const lane = laner && mine ? laneResult(table?.rows, mine.id, data) : undefined;
  const live = game && !game.loading && !cs ? game : undefined;
  const ally = damageOf(allyChamps);
  const enemy = damageOf(enemyChamps);

  const view: BoardView = {
    language: settings.language,
    theme: settings.theme.preset,
    vars: themeVars(settings.theme, 1),
    hotkeys: { match: settings.hotkeyBoard, players: settings.hotkeyPlayers },
    stage,
    mode,
    ...(role ? { role } : {}),
    allies,
    enemies,
    bans: { ally: banned.ally.map(face), enemy: banned.enemy.map(face) },
    picks: {
      status,
      best: best.map(toPick),
      yours: ranked.filter((p) => stars.has(p.champion.id) && !best.includes(p)).slice(0, YOURS).map(toPick),
      laneStatus: !laner ? "none" : (table?.status ?? "loading"),
    },
    ...(mine || cs?.hover ? { builds: o.builds } : {}),
    ...(live && o.advice?.top.length ? { buy: { top: o.advice.top, more: o.advice.more, ...(o.advice.steps ? { steps: o.advice.steps } : {}) } } : {}),
    ...(live && sr ? { compare: compare(o, live, laner, role) } : {}),
    counters: counterCards(mine ?? cs?.hover, [...new Set(enemyChamps)], laner?.id, o.book),
    ...(laner ? { laner: face(laner) } : {}),
    ...(lane && mine ? { lane: { ...lane, me: face(mine) } } : {}),
    ...(wantsBans ? { banFor: face(hopeful) } : {}),
    banIdeas:
      wantsBans && banTable?.rows.length
        ? banIdeas({ data, rows, position: role, matchups: banTable.rows, taken: [...cs.team, ...banned.ally, ...banned.enemy] }).map((b) => ({ ...b, champion: face(b.champion) }))
        : [],
    ...(ally || enemy ? { damage: { ...(ally ? { ally } : {}), ...(enemy ? { enemy } : {}) } } : {}),
    lanes: live ? (o.power?.lanes ?? []).map((l) => ({ role: TIER_POSITIONS[LANES.indexOf(l.lane)]!, gold: l.itemGold, level: l.level, ...(l.cs !== undefined ? { cs: l.cs } : {}), mine: l.mine })) : [],
    ...(live && o.power?.teamsComparable ? { gold: { ally: o.power.ally.itemGold, enemy: o.power.enemy.itemGold }, kills: { ally: o.power.ally.kills, enemy: o.power.enemy.kills } } : {}),
    goldHistory: live && o.power?.teamsComparable ? o.timeline.map((s) => ({ t: s.t, diff: (s.teamItemGold - s.enemyItemGold) * TEAM })) : [],
    gameTime: live ? Math.floor(live.gameTime) : 0,
    ...(live && objectives(live) ? { objectives: objectives(live) } : {}),
  };
  const champions = [...(laner ? [laner.id] : []), ...(wantsBans ? [hopeful.id] : [])];
  return { view, ...(role && champions.length ? { needs: { position: role, champions } } : {}) };
}
