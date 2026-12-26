import type { ObjectiveId } from "../engine/objectives";
import { POSITION_LABEL, type TierPosition } from "../engine/sources/tierlists";
import { t } from "../i18n";
import { GameIcon } from "../ui/GameIcon";
import type { BoardChampion } from "./boardView";

export const OBJECTIVE: Record<ObjectiveId, string> = { dragon: "Dragon", elder: "Elder Dragon", grubs: "Voidgrubs", herald: "Rift Herald", baron: "Baron" };

export const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;
export const games = (n: number) => n.toLocaleString("en-US");
export const tone = (x: number) => (x >= 0.51 ? "is-good" : x <= 0.49 ? "is-bad" : "");
export const signed = (n: number, text: string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${text}`;
export const roleName = (r: TierPosition) => t(POSITION_LABEL[r]);

export function Face({ c, size, className = "" }: { c?: BoardChampion; size: number; className?: string }) {
  if (!c) return <span className={`bd-empty ${className}`} style={{ width: size, height: size }} />;
  return <GameIcon src={c.icon} name={c.name} size={size} className={className} />;
}
