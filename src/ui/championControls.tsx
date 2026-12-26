import { useEffect, type RefObject } from "react";
import { MODE_LABEL, actions, getState, useApp, webKey, type Derived, type GameModeKind } from "../app/store";
import { opggPosition } from "../engine/sources/opgg";
import { POSITION_LABEL, TIER_POSITIONS, type TierPosition } from "../engine/sources/tierlists";
import { t as tx } from "../i18n";
import { Dropdown } from "./Dropdown";
import { Segmented } from "./controls";

export const ROLE_LABEL: Record<TierPosition, string> = { ...POSITION_LABEL, adc: "Bot" };

const MODES: GameModeKind[] = ["sr", "aram", "mayhem", "arena"];

export function setChampionsMode(mode: GameModeKind) {
  actions.setChampViewMode(mode);
  actions.setTierViewMode(mode);
}

export function PageMode({ mode, onChange = setChampionsMode }: { mode: GameModeKind; onChange?: (m: GameModeKind) => void }) {
  return <Dropdown<GameModeKind> label="Game mode" align="right" value={mode} options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))} onChange={onChange} />;
}

export type StatsState = "off" | "loading" | "error" | "ready";

export function useStatsState(d: Derived): StatsState {
  return useApp((s) => {
    if (!s.settings.webStats) return "off";
    const v = d.baseChampion && s.web.champions[webKey(d.gameMode, d.baseChampion.id, d.position)];
    return v === "loading" || v === "error" ? v : "ready";
  });
}

export function TurnOnStats({ className = "btn btn-primary" }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => void actions.updateSettings({ webStats: true })}>
      {tx("Turn on live stats")}
    </button>
  );
}

let rolePick: { champion: string; role: string } | undefined;

export function setRoleFor(champion: string, role: TierPosition | "") {
  rolePick = { champion, role };
  void actions.setSrRole(role);
}

export function openWithRole(champion: string, mode: GameModeKind, role?: TierPosition) {
  if (mode === "sr" && role && !getState().live && role !== opggPosition(getState().lastPosition)) setRoleFor(champion, role);
  actions.setExploreChampion(champion);
}

export function RoleFilter<T extends TierPosition | "all">({ value, onChange, all = false }: { value: T; onChange: (r: T) => void; all?: boolean }) {
  const roles = [...(all ? ["all" as const] : []), ...TIER_POSITIONS] as T[];
  return <Segmented<T> label={tx("Role")} value={value} options={roles.map((r) => ({ value: r, label: r === "all" ? "All" : ROLE_LABEL[r as TierPosition] }))} onChange={onChange} />;
}

export function useSlashFocus(input: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [input]);
}

export function useRoleOfThisChampion(d: Derived) {
  const role = useApp((s) => s.settings.srRole);
  const id = d.baseChampion?.id;
  const stale = d.mode === "explore" && !!role && !!id && rolePick?.champion !== id;
  useEffect(() => {
    if (stale) void actions.setSrRole("");
  }, [stale]);
}

export function RoleSelect({ d, main, align = "right" }: { d: Derived; main?: TierPosition; align?: "left" | "right" }) {
  const picked = opggPosition(useApp((s) => s.settings.srRole));
  const shown = picked ?? opggPosition(d.position) ?? main;
  const id = d.baseChampion?.id;
  if (d.gameMode !== "sr" || !id) return null;
  return (
    <Dropdown<TierPosition | "">
      label="Role"
      align={align}
      value={picked ?? ""}
      options={[{ value: "", label: "Automatic", hint: "Champ select's role, or the champion's main role" }, ...TIER_POSITIONS.map((p) => ({ value: p, label: ROLE_LABEL[p] }))]}
      onChange={(r) => setRoleFor(id, r)}
      trigger={tx(shown ? ROLE_LABEL[shown] : "Automatic")}
    />
  );
}
