import { botLane, type Duo } from "../engine/botLane";
import type { HeldBuff } from "../engine/buffHolders";
import { analyzeComp } from "../engine/comp";
import { banIdeas, counterPicks, enemyNotes, laneAnswers, laneResult, type CounterPick } from "../engine/counterPicks";
import { draftOf } from "../engine/draft";
import { counterCards, type SpellBook } from "../engine/counterplay";
import { comparison } from "../engine/compare";
import { laneOpponent, playsRole, seatRoles, type Seat } from "../engine/enemyRoles";
import { liveGoal, reached, type Goal } from "../engine/goals";
import type { GameModeKind } from "../engine/mode";
import { objectives, respawns } from "../engine/objectives";
import { pacePoints, type Pace } from "../engine/pace";
import { LANES, type TeamPower } from "../engine/power";
import { opggPosition } from "../engine/sources/opgg";
import { rankLabel, scoutTags, summarizeProfile, type PlayerProfile } from "../engine/sources/opggProfile";
import { compareTierRows, findTierRow, resolveChampionId, TIER_POSITIONS, type ChampionTierRow, type TierPosition } from "../engine/sources/tierlists";
import { inventoryValue } from "../engine/intel";
import type { TimelineSample } from "../engine/timeline";
import { pickOptions, pickVerdict } from "../engine/pickOptions";
import type { Champion, GameSnapshot, PlayerState, StaticData } from "../engine/types";
import type { BuyAdvice } from "../ui/BuyNext";
import { averageOn, latelyOf, mainsOf, partiesOf } from "./playerFacts";
import type { BoardAnswers, BoardBotLane, BoardBuilds, BoardChampion, BoardGoal, BoardItem, BoardPick, BoardPlayer, BoardProfile, BoardSwaps, BoardView } from "../views/boardView";
import { matchupKey, themeVars, type ChampSelectState, type MatchupTable, type PairTable, type Settings, type TierListState } from "./store";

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
  pairs?: Record<string, PairTable>;
  goal?: Goal;
  timeline: TimelineSample[];
  position?: string;
  builds?: BoardBuilds;
  advice?: BuyAdvice;
  book?: SpellBook;
  buffs?: HeldBuff[];
  pace?: Pace;
  now?: number;
}

export interface BoardNeed {
  champion: string;
  position: TierPosition;
}

const BEST = 8;
const YOURS = 4;
const TEAM = 5;
const TAGS = 5;
const ANSWERS = 3;
const BOT_LANE_ENDS = 14 * 60;
const MIN_PAIR_GAMES = 100;
const DDRAGON = "https://ddragon.leagueoflegends.com/cdn";

const face = (c: Champion): BoardChampion => ({ id: c.id, name: c.name, icon: c.icon });
const order = (r?: TierPosition) => (r ? TIER_POSITIONS.indexOf(r) : TIER_POSITIONS.length);
const byRole = (list: BoardPlayer[]) => (list.some((p) => p.role) ? [...list].sort((a, b) => order(a.role) - order(b.role)) : list);

const known = (list: Array<Champion | undefined>) => list.filter((c): c is Champion => !!c);

function byLane(list: BoardPlayer[]): BoardPlayer[] {
  const open = list.filter((p) => !p.role);
  const seated = TIER_POSITIONS.flatMap((role) => list.find((p) => p.role === role) ?? open.shift() ?? []);
  return list.some((p) => p.role) ? [...seated, ...list.filter((p) => !seated.includes(p))] : list;
}

function profileOf(o: BoardInput, id: string | undefined, champion?: Champion, queue?: string, position?: string): BoardPlayer["profile"] {
  const p = id ? o.profiles[id] : undefined;
  if (p === "loading") return "loading";
  if (!p || typeof p !== "object") return "none";
  const s = summarizeProfile(p, champion);
  const ranked = p.source !== "lcu";
  const mastery = champion && p.mastery?.find((m) => m.key === champion.id);
  const role = opggPosition(s.mainRole);
  const kda = champion && averageOn(p.recent, champion);
  const out: BoardProfile = {
    ...(p.level !== undefined ? { level: p.level } : {}),
    ...(p.iconId ? { iconUrl: `${DDRAGON}/${o.data.version}/img/profileicon/${p.iconId}.png` } : {}),
    rank: ranked ? rankLabel(p.rank) : "",
    ...(ranked && p.rank ? { tier: p.rank.tier } : {}),
    ...(p.ladderRank ? { ladder: p.ladderRank } : {}),
    ...(s.seasonWinRate !== undefined ? { winRate: s.seasonWinRate, wins: p.rank!.wins } : {}),
    games: s.seasonGames,
    ...(s.champion?.games ? { champion: { games: s.champion.games, wins: s.champion.wins, winRate: s.champion.winRate, ...(kda ? { kda } : {}) } } : {}),
    ...(mastery ? { mastery: { level: mastery.level, points: mastery.points } } : {}),
    mains: mainsOf(p, o.data).map((m) => ({ ...m, champion: face(m.champion) })),
    ...(role ? { role } : {}),
    ...latelyOf(p.recent, o.now ?? Date.now()),
    tags: scoutTags(p, champion, queue, { position }).slice(0, TAGS),
  };
  return out;
}

const spellsOf = (ids: number[] | undefined, data: StaticData): BoardItem[] =>
  (ids ?? []).flatMap((id) => {
    const spell = data.spells.get(id);
    return spell ? [{ id, name: spell.name, icon: spell.icon }] : [];
  });

function answersTo(o: BoardInput, foe: Seat, allies: BoardPlayer[], taken: Champion[], rows: ChampionTierRow[], mine: boolean): BoardAnswers | undefined {
  if (!foe.champion || !foe.role || !o.settings.webStats) return undefined;
  const table = o.matchups[matchupKey(foe.champion.id, foe.role)];
  const matchups = table?.rows ?? [];
  const pick = allies.find((p) => p.role === foe.role)?.champion;
  const result = pick && laneResult(matchups, pick.id, o.data);
  return {
    status: matchups.length ? "ok" : (table?.status ?? "loading"),
    best: laneAnswers({ matchups, data: o.data, rows, position: foe.role as TierPosition, taken, count: ANSWERS }).map((a) => ({ ...a, champion: face(a.champion) })),
    ...(result ? { ours: { ...result, champion: pick } } : {}),
    mine,
  };
}

function withPremades(players: BoardPlayer[], ids: Array<string | undefined>, profiles: BoardInput["profiles"]): BoardPlayer[] {
  const parties = partiesOf(ids, profiles);
  return players.map((p, i) => {
    const party = parties[i];
    return party ? { ...p, premade: { group: party.group, games: party.games, with: party.mates.map((m) => players[m]!.key) } } : p;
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
      named: !!m.riotId,
      ...(m.riotId && names ? { name: m.riotId.split("#")[0] } : {}),
      notes: [],
      spells: spellsOf(m.spells, o.data),
      profile: profileOf(o, m.riotId, champion, o.mode === "sr" ? "SOLORANKED" : "ARAM", m.position),
    };
  });
  const seats = (cs.foes ?? []).map((f) => ({ champion: f.champion, role: opggPosition(f.position), cell: f.cell }));
  const foes = o.mode === "sr" ? seatRoles(seats, rows) : seats;
  const myRole = opggPosition(cs.position);
  const taken = [...known([...(cs.mates ?? []).filter((m) => !m.isMe).map((m) => m.champion), ...foes.map((f) => f.champion)]), ...(cs.bans?.ally ?? []), ...(cs.bans?.enemy ?? [])];
  const enemies = foes.map((f): BoardPlayer => {
    const answers = o.mode === "sr" ? answersTo(o, f as Seat, allies, taken, rows, !!myRole && f.role === myRole) : undefined;
    return {
      key: `e${f.cell}`,
      isMe: false,
      role: f.role,
      ...(f.champion ? { champion: face(f.champion), grade: grade(f.champion, f.role) } : {}),
      locked: !!f.champion,
      named: false,
      notes: f.champion ? enemyNotes(f.champion) : [],
      spells: [],
      profile: "none",
      ...(answers ? { answers } : {}),
    };
  });
  const ids = (cs.mates ?? []).map((m) => m.riotId);
  return { allies: byRole(withPremades(allies, ids, o.profiles)), enemies: byLane(enemies), foes: foes as Seat[] };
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
      named: true,
      ...(names && p.riotId.includes("#") ? { name: p.riotId.split("#")[0] } : {}),
      notes: enemy && p.champion ? enemyNotes(p.champion) : [],
      spells: spellsOf(p.spells, o.data),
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

function swapsOf(cs: ChampSelectState, mode: GameModeKind, rows: ChampionTierRow[]): BoardSwaps {
  const { options, upgrade, mine } = pickOptions({ mode, me: cs.me, team: cs.team, bench: cs.bench, offers: cs.offers, rows });
  return {
    list: options.flatMap((option) => {
      const { champ, source, row, delta } = option;
      const { text, tone } = pickVerdict(option);
      return champ ? [{ champion: face(champ), source, verdict: text, tone, ...(row ? { grade: row.tier, winRate: row.winRate } : {}), ...(delta !== undefined ? { delta } : {}) }] : [];
    }),
    ...(cs.me && mine ? { me: cs.me.name } : {}),
    ...(cs.me && upgrade?.delta !== undefined ? { upgrade: { name: upgrade.name, source: upgrade.source, delta: upgrade.delta } } : {}),
  };
}

function strongest(rows: ChampionTierRow[], taken: Champion[], data: StaticData): CounterPick[] {
  const gone = new Set(taken.map((c) => c.id));
  return [...rows].sort(compareTierRows).flatMap((row) => {
    const champion = data.championsById.get(row.championKey);
    return champion && !gone.has(champion.id) ? [{ champion, row, reasons: [], score: row.winRate }] : [];
  });
}

function duoOf(players: BoardPlayer[], data: StaticData): Duo | undefined {
  const at = (role: TierPosition) => data.championsById.get(players.find((p) => p.role === role)?.champion?.id ?? "");
  const [adc, support] = [at("adc"), at("support")];
  return adc && support ? { adc, support } : undefined;
}

function botLaneOf(o: BoardInput, allies: BoardPlayer[], enemies: BoardPlayer[]): { lane: BoardBotLane; needs: BoardNeed[]; pairs: string[] } | undefined {
  const [you, them] = [duoOf(allies, o.data), duoOf(enemies, o.data)];
  if (!you || !them) return undefined;
  const table = (role: "adc" | "support") => o.matchups[matchupKey(them[role].id, role)];
  const pairs = [you, them].map((duo) => o.pairs?.[duo.adc.id]);
  const together = ({ support }: Duo, rows: PairTable["rows"] = []) => {
    const row = rows.find((r) => resolveChampionId(r.championKey, o.data) === support.id);
    return row && row.games >= MIN_PAIR_GAMES ? { winRate: row.winRate, games: row.games } : undefined;
  };
  const waiting = [table("adc"), table("support"), ...pairs].some((x) => !x || x.status === "loading");
  const lane = botLane({
    you,
    them,
    adc: laneResult(table("adc")?.rows, you.adc.id, o.data),
    support: laneResult(table("support")?.rows, you.support.id, o.data),
    together: { you: together(you, pairs[0]?.rows), them: together(them, pairs[1]?.rows) },
  });
  return {
    lane: { ...lane, mine: [face(you.adc), face(you.support)], theirs: [face(them.adc), face(them.support)], loading: o.settings.webStats && waiting },
    needs: [
      { champion: them.adc.id, position: "adc" },
      { champion: them.support.id, position: "support" },
    ],
    pairs: [you.adc.id, them.adc.id],
  };
}

function goalOf(goal: Goal, game: GameSnapshot): BoardGoal {
  const { me, allies, gameTime: seconds } = game;
  const kills = [me, ...allies].reduce((sum, p) => sum + p.kills, 0);
  const value = liveGoal(goal, { cs: me.creepScore, deaths: me.deaths, vision: me.visionScore, seconds, ...(kills ? { share: Math.min(1, (me.kills + me.assists) / kills) } : {}) });
  return { ...goal, ...(value !== undefined ? { value, met: reached(goal, value) } : {}) };
}

export const matchChampions = (cs: ChampSelectState | null, game: GameSnapshot | null): Champion[] =>
  known(cs ? [cs.me ?? cs.hover, ...(cs.foes ?? []).map((f) => f.champion)] : game ? [game.me.champion, ...game.enemies.map((p) => p.champion)] : []);

export function buildBoard(o: BoardInput): { view: BoardView; needs: BoardNeed[]; pairs: string[] } {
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
  const favorites = [...new Set([...((role && settings.pools[role]) || []), ...settings.favorites])];
  const hopeful = role ? (cs?.hover ?? mine ?? known(favorites.map((id) => data.championsById.get(id))).find((c) => rows.some((r) => r.championKey === c.id && r.position === role))) : undefined;
  const wantsBans = !!cs && !!role && !!hopeful && !enemyChamps.length;
  const banTable = wantsBans ? o.matchups[matchupKey(hopeful.id, role)] : undefined;
  const banned = cs?.bans ?? { ally: [], enemy: [] };

  const stars = new Set(favorites);
  const toPick = (p: CounterPick): BoardPick => ({ champion: face(p.champion), grade: p.row.tier, winRate: p.row.winRate, ...(p.lane ? { lane: p.lane } : {}), reasons: p.reasons, favorite: stars.has(p.champion.id) });
  const taken = cs ? [...cs.team.filter((c) => c.id !== cs.me?.id), ...banned.ally, ...banned.enemy] : [];
  const ranked = !cs || !rows.length ? [] : role ? counterPicks({ data, rows, position: role, enemies: enemyChamps, taken, laner, matchups: table?.rows }) : mode === "arena" ? strongest(rows, taken, data) : [];
  const best = ranked.filter((p) => !role || playsRole(p.champion, role, rows)).slice(0, BEST);
  const status = !cs || (sr && !role) || !settings.webStats ? "off" : ranked.length || (!sr && rows.length) ? "ready" : o.tierList?.status === "error" ? "error" : "loading";
  const lane = laner && mine ? laneResult(table?.rows, mine.id, data) : undefined;
  const live = game && !game.loading && !cs ? game : undefined;
  const bot = (role === "adc" || role === "support") && (!live || live.gameTime < BOT_LANE_ENDS) ? botLaneOf(o, allies, enemies) : undefined;
  const down = live ? respawns(live) : [];
  const ally = damageOf(allyChamps);
  const enemy = damageOf(enemyChamps);
  const drakes = live && objectives(live);
  const draft = draftOf(allyChamps, enemyChamps, mode);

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
    ...(cs && (mode === "aram" || mode === "mayhem") ? { swaps: swapsOf(cs, mode, rows) } : {}),
    ...(mine || cs?.hover ? { builds: o.builds } : {}),
    ...(live && o.advice?.top.length ? { buy: { top: o.advice.top, more: o.advice.more, ...(o.advice.steps?.length ? { steps: o.advice.steps } : {}) } } : {}),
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
    ...(drakes ? { objectives: { ...drakes, buffs: o.buffs ?? [] } } : {}),
    ...(down.length ? { down } : {}),
    ...(bot ? { botLane: bot.lane } : {}),
    ...(live && sr && o.goal ? { goal: goalOf(o.goal, live) } : {}),
    ...(draft ? { draft } : {}),
    ...(live && o.pace ? { pace: { ...o.pace, yours: pacePoints(o.timeline) } } : {}),
  };
  const lanes = cs && sr ? foes.flatMap((f) => (f.champion && f.role ? [{ champion: f.champion.id, position: f.role as TierPosition }] : [])) : laner && role ? [{ champion: laner.id, position: role }] : [];
  const wanted = [...lanes, ...(bot?.needs ?? []), ...(wantsBans ? [{ champion: hopeful.id, position: role }] : [])];
  const needs = [...new Map(wanted.map((n) => [matchupKey(n.champion, n.position), n])).values()];
  return { view, needs, pairs: bot?.pairs ?? [] };
}
