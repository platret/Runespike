import type { DamageType } from "./types";

export type Role = "top" | "jungle" | "mid" | "bot" | "support";

export interface PickItem {
  id: number;
  name: string;
  icon: string;
  cost: number;
}

export type PickKind = "core" | "counter" | "fit" | "boots";

export interface ItemPick extends PickItem {
  score: number;
  kind: PickKind;
  reason: string;
  reasons: string[];
  remaining: number;
  affordable: boolean;
  buyNow?: PickItem;
  better?: boolean;
  winRate?: number;
  games?: number;
}

export interface BuyStep extends PickItem {
  price: number;
  kind: "start" | "part" | "item";
  now: boolean;
  missing?: number;
}

export type FedLevel = "behind" | "even" | "ahead" | "fed";

export interface EnemyLine {
  championId: string;
  name: string;
  icon: string;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  fed: number;
  fedLevel: FedLevel;
  damage: DamageType;
  items: PickItem[];
  armor: number;
  magicResist: number;
  health: number;
}

export interface TeamRead {
  apShare: number;
  enemies: EnemyLine[];
  notes: string[];
}

export type BaselineSource = "opgg" | "bundled" | "template";

export type PickStatus = "ok" | "unknown-me" | "no-enemies" | "full";

export interface PickAdvice {
  status: PickStatus;
  top: ItemPick[];
  more: ItemPick[];
  team: TeamRead;
  baseline: BaselineSource;
  steps?: BuyStep[];
}
