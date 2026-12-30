import { useEffect, type ReactNode, type RefObject } from "react";
import { DerivedModeProvider, MODE_LABEL, actions, getState, looksUp, useApp, useDerived, webKey, type Derived, type GameModeKind, type Lookup } from "../app/store";
import { opggPosition } from "../engine/sources/opgg";
import { POSITION_LABEL, TIER_POSITIONS, type TierPosition } from "../engine/sources/tierlists";
import { t as tx } from "../i18n";
import { Dropdown } from "./Dropdown";
import { Segmented } from "./controls";
import { RoleIcon, RoleTag } from "./RoleIcon";

export const ROLE_LABEL: Record<TierPosition, string> = { ...POSITION_LABEL, adc: "Bot" };

export const ROLE_OPTIONS = TIER_POSITIONS.map((p) => ({ value: p, label: ROLE_LABEL[p], icon: <RoleIcon role={p} size={16} /> }));

const MODES: GameModeKind[] = ["sr", "aram", "mayhem", "arena"];

export function PageMode({ mode, modes = MODES, onChange = actions.setChampViewMode }: { mode: GameModeKind; modes?: GameModeKind[]; onChange?: (m: GameModeKind) => void }) {
  return <Dropdown<GameModeKind> label="Game mode" align="right" value={mode} options={modes.map((m) => ({ value: m, label: MODE_LABEL[m] }))} onChange={onChange} />;
}

export function ModeScope({ mode, lookup, children }: { mode: GameModeKind; lookup?: Lookup; children: ReactNode }) {
  const d = useDerived();
  if (mode === d.gameMode && !lookup) return children;
  return (
    <DerivedModeProvider mode={mode} lookup={lookup}>
      {children}
    </DerivedModeProvider>
  );
}

export type StatsState = "off" | "loading" | "error" | "ready";

export function useStatsState(d: Derived): StatsState {
  return useApp((s) => {
    if (!s.settings.webStats) return "off";
    if (!d.baseChampion) return "ready";
    const v = s.web.champions[webKey(d.gameMode, d.baseChampion.id, d.position)];
    return typeof v === "object" ? "ready" : (v ?? "loading");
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

export function showRole(champion: string, role: TierPosition) {
  if (looksUp(getState())) actions.setLookup(champion, role);
  else if (role !== opggPosition(getState().lastPosition)) setRoleFor(champion, role);
}

export function RoleFilter<T extends TierPosition | "all">({ value, onChange, all = false }: { value: T; onChange: (r: T) => void; all?: boolean }) {
  const options = [...(all ? [{ value: "all", label: "All" }] : []), ...ROLE_OPTIONS] as Array<{ value: T; label: string }>;
  return <Segmented<T> label={tx("Role")} value={value} options={options} onChange={onChange} />;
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
  const stale = !d.lookup && d.mode === "explore" && !!role && !!id && rolePick?.champion !== id;
  useEffect(() => {
    if (stale) void actions.setSrRole("");
  }, [stale]);
}

export function RoleSelect({ d, main, align = "right" }: { d: Derived; main?: TierPosition; align?: "left" | "right" }) {
  const picked = opggPosition(useApp((s) => (d.lookup ? (s.lookup?.role ?? "") : s.settings.srRole)));
  const shown = picked ?? opggPosition(d.position) ?? main;
  const id = d.baseChampion?.id;
  if (d.gameMode !== "sr" || !id) return null;
  return (
    <Dropdown<TierPosition | "">
      label="Role"
      align={align}
      value={picked ?? ""}
      options={[{ value: "", label: "Automatic", hint: "Champ select's role, or the champion's main role" }, ...ROLE_OPTIONS]}
      onChange={(r) => (d.lookup ? actions.setLookup(id, r) : setRoleFor(id, r))}
      trigger={<RoleTag position={shown}>{tx(shown ? ROLE_LABEL[shown] : "Automatic")}</RoleTag>}
    />
  );
}
