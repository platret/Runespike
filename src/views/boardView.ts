import type { BotLane } from "../engine/botLane";
import type { PickReason, EnemyNote, LaneResult } from "../engine/counterPicks";
import type { Goal } from "../engine/goals";
import type { CounterCard } from "../engine/counterplay";
import type { Comparison } from "../engine/compare";
import type { PickOption, VerdictTone } from "../engine/pickOptions";
import type { GameModeKind } from "../engine/mode";
import type { HeldBuff } from "../engine/buffHolders";
import type { Draft } from "../engine/draft";
import type { DownBuilding, Objectives } from "../engine/objectives";
import type { Pace, PacePoint } from "../engine/pace";
import type { ScoutTag } from "../engine/sources/opggProfile";
import type { TierPosition } from "../engine/sources/tierlists";
import type { Lang } from "../i18n";
import type { BuyAdvice } from "../ui/BuyNext";
import type { SwapUpgrade } from "../ui/SwapAdvice";

export const BOARD_VIEW_EVENT = "board-view";
export const BOARD_VIEW_REQUEST = "request-board-view";
export const PICK_BUILD_EVENT = "pick-build";
export const IMPORT_BUILD_EVENT = "import-build";
export const IMPORTED_EVENT = "build-imported";
export const BOARD_PAGE_EVENT = "board-page";

export type BoardPage = "match" | "players";

export interface BoardChampion {
  id: string;
  name: string;
  icon: string;
}

export interface BoardMain {
  champion: BoardChampion;
  games?: number;
  winRate?: number;
  points?: number;
}

export interface BoardPremade {
  group: number;
  games: number;
  with: string[];
}

export interface BoardSpan {
  games: number;
  wins: number;
}

export interface BoardAnswer extends LaneResult {
  champion: BoardChampion;
}

export interface BoardAnswers {
  status: "loading" | "ok" | "error";
  best: BoardAnswer[];
  ours?: BoardAnswer;
  mine: boolean;
}

export interface BoardProfile {
  level?: number;
  rank: string;
  tier?: string;
  winRate?: number;
  games: number;
  wins?: number;
  iconUrl?: string;
  ladder?: number;
  champion?: { games: number; wins: number; winRate: number; kda?: [number, number, number] };
  today: BoardSpan;
  last: BoardSpan & { month: boolean };
  mastery?: { level: number; points: number };
  mains: BoardMain[];
  role?: TierPosition;
  tags: ScoutTag[];
}

export interface BoardLive {
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  cs?: number;
  csPerMin?: number;
  killShare?: number;
  gold: number;
  items: BoardItem[];
}

export interface BoardItem {
  id: number;
  name: string;
  icon: string;
}

export interface BuildCard {
  items: BoardItem[];
  vs?: boolean;
  tag?: "popular" | "best";
  winRate: number;
  games: number;
}

export interface BoardKit {
  runes: BoardItem[];
  spells: BoardItem[];
  starter: BoardItem[];
  boots?: BoardItem;
  later: BoardItem[];
  skills: string[];
}

export interface BoardBuilds {
  champion: BoardChampion;
  list: BuildCard[];
  index: number;
  source: string;
  patch?: string;
  laner?: string;
  matchup: "none" | "loading" | "ok" | "few" | "error";
  keys: [prev: string, next: string];
  canImport: boolean;
  kit?: BoardKit;
}

export interface BoardPlayer {
  key: string;
  isMe: boolean;
  role?: TierPosition;
  champion?: BoardChampion;
  locked: boolean;
  named: boolean;
  name?: string;
  grade?: string;
  notes: EnemyNote[];
  profile: BoardProfile | "loading" | "none";
  premade?: BoardPremade;
  spells: BoardItem[];
  answers?: BoardAnswers;
  live?: BoardLive;
}

export interface BoardBotLane extends BotLane {
  mine: [adc: BoardChampion, support: BoardChampion];
  theirs: [adc: BoardChampion, support: BoardChampion];
  loading: boolean;
}

export interface BoardGoal extends Goal {
  value?: number;
  met?: boolean;
}

export interface BoardPick {
  champion: BoardChampion;
  grade: string;
  winRate: number;
  lane?: LaneResult;
  reasons: PickReason[];
  favorite: boolean;
}

export interface BoardPicks {
  status: "off" | "loading" | "error" | "ready";
  best: BoardPick[];
  yours: BoardPick[];
  laneStatus: "none" | "loading" | "ok" | "error";
}

export interface BoardSwap {
  champion: BoardChampion;
  source: PickOption["source"];
  grade?: string;
  winRate?: number;
  delta?: number;
  verdict: string;
  tone: VerdictTone;
}

export interface BoardSwaps {
  list: BoardSwap[];
  me?: string;
  upgrade?: SwapUpgrade;
}

export interface BoardBan {
  champion: BoardChampion;
  winRate: number;
  games: number;
}

export interface BoardLane {
  role: TierPosition;
  gold: number;
  level: number;
  cs?: number;
  mine: boolean;
}

export interface BoardDamage {
  ad: number;
  ap: number;
}

export interface BoardPace extends Pace {
  yours: PacePoint[];
}

export interface BoardView {
  language: Lang;
  theme: string;
  vars: Record<string, string>;
  hotkeys: Record<BoardPage, string>;
  stage: "idle" | "champselect" | "loading" | "game";
  mode: GameModeKind;
  role?: TierPosition;
  allies: BoardPlayer[];
  enemies: BoardPlayer[];
  bans: { ally: BoardChampion[]; enemy: BoardChampion[] };
  picks: BoardPicks;
  swaps?: BoardSwaps;
  builds?: BoardBuilds;
  counters: CounterCard[];
  buy?: BuyAdvice;
  compare?: Comparison;
  laner?: BoardChampion;
  lane?: LaneResult & { me: BoardChampion };
  banFor?: BoardChampion;
  banIdeas: BoardBan[];
  damage?: { ally?: BoardDamage; enemy?: BoardDamage };
  lanes: BoardLane[];
  gold?: { ally: number; enemy: number };
  goldHistory: Array<{ t: number; diff: number }>;
  kills?: { ally: number; enemy: number };
  gameTime: number;
  objectives?: Omit<Objectives, "buffs"> & { buffs: HeldBuff[] };
  down?: DownBuilding[];
  botLane?: BoardBotLane;
  goal?: BoardGoal;
  draft?: Draft;
  pace?: BoardPace;
}
