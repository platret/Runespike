// Arena wording. OP.GG's Arena "win rate" is the share of top-3 finishes (3v3v3v3v3v3: 6 teams, 3
// places), so the UI says "Top 3" there instead of "win" / "WR", and shows the average place and
// 1st-place rate next to it where a champion's numbers are summarised.

import type { ChampionStats } from "../engine/types";
import { t } from "../i18n";
import "./arena-text.css";

/** Short label for a rate column / suffix: "Top 3" in Arena, else `fallback` ("Win", "WR", …). */
export function rateLabel(mode: string | undefined, fallback = "Win"): string {
  return mode === "arena" ? "Top 3" : fallback;
}

/** Long label: "Top-3 rate" in Arena, else "Win rate" (or `fallback`). */
export function rateName(mode: string | undefined, fallback = "Win rate"): string {
  return mode === "arena" ? "Top-3 rate" : fallback;
}

/** Arena summary numbers for a champion, when the stats carry them. */
export function arenaSummary(stats: ChampionStats | undefined): { top3?: number; avgPlace?: number; firstRate?: number; games?: number } | undefined {
  if (!stats || stats.mode !== "arena") return undefined;
  const top3 = stats.games > 0 ? stats.wins / stats.games : undefined;
  if (top3 === undefined && stats.avgPlace === undefined && stats.firstRate === undefined) return undefined;
  return { top3, avgPlace: stats.avgPlace, firstRate: stats.firstRate, games: stats.games || undefined };
}

/** "Avg place 3.4 · 1st 19.2% · Top 3 52.9%" chips for an Arena champion header (null outside Arena). */
export function ArenaPlacement({ stats, className = "", showTop3 = true }: { stats?: ChampionStats; className?: string; showTop3?: boolean }) {
  const s = arenaSummary(stats);
  if (!s) return null;
  const parts: Array<[string, string, string]> = [];
  if (s.avgPlace !== undefined) parts.push(["Avg place", s.avgPlace.toFixed(2), "Average final placement (1 = first of 6 teams)"]);
  if (s.firstRate !== undefined) parts.push(["1st", `${(s.firstRate * 100).toFixed(1)}%`, "Share of games finished in 1st place"]);
  if (showTop3 && s.top3 !== undefined) parts.push(["Top 3", `${(s.top3 * 100).toFixed(1)}%`, "Share of games finished in the top 3 (OP.GG's Arena “win rate”)"]);
  if (!parts.length) return null;
  return (
    <span className={`arena-place ${className}`}>
      {parts.map(([k, v, title], i) => (
        <span key={k} title={t(title)}>
          {i > 0 && <span className="dim"> · </span>}
          <span className="dim">{t(k)} </span>
          <b className="tnum">{v}</b>
        </span>
      ))}
    </span>
  );
}
