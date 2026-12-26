import { useMemo } from "react";
import { actions, useApp } from "../app/store";
import { eogRows, myFocus, teamsOf, type EogRow, type FocusStat, type MyFocus } from "../engine/eogStats";
import type { MatchPlayer, MatchRecord, StaticData } from "../engine/types";
import { getLanguage, tf, t as tx } from "../i18n";
import { GameIcon } from "../ui/GameIcon";
import { clock, gold } from "../ui/format";
import { Icon } from "../ui/icons";
import { champName } from "./profileParts";
import "./eogstats.css";

function cell(kind: EogRow["kind"], v: number | undefined): string {
  if (v === undefined) return "–";
  switch (kind) {
    case "kda":
      return v.toFixed(1);
    case "time":
      return clock(v);
    case "place":
      return `#${v}`;
    case "multi":
      return v <= 1 ? String(v) : `${v}×`;
    default:
      return gold(v);
  }
}

function teamLabel(g: { mine: boolean; place?: number }, arena: boolean): string {
  if (!arena) return g.mine ? tx("Your team") : tx("Enemy team");
  const place = g.place !== undefined ? `#${g.place}` : "";
  if (g.mine) return place ? `${tx("Your team")} · ${place}` : tx("Your team");
  return place || tx("Other team");
}

function EogStatsTable({ players, data }: { players: MatchPlayer[]; data: StaticData | null | undefined }) {
  const streamer = useApp((s) => s.settings.streamerMode);
  const teams = useMemo(() => teamsOf(players), [players]);
  const cols = useMemo(() => teams.flatMap((g) => g.players.map((p, i) => ({ p, start: i === 0 && !g.mine }))), [teams]);
  const rows = useMemo(() => eogRows(cols.map((c) => c.p)), [cols]);
  const arena = players.some((p) => p.pl !== undefined) || teams.length > 2;
  const mark = (c: (typeof cols)[number]) => `${c.start ? "eog-start" : ""} ${c.p.me ? "eog-me" : ""}`;

  return (
    <div>
      <div className="eog-wrap" role="region" aria-label={tx("Every player's end-of-game stats")} tabIndex={0}>
        <table className="eog-table">
          <thead>
            <tr>
              <td className="eog-stick" />
              {teams.map((g) => (
                <th key={g.team} scope="colgroup" colSpan={g.players.length} className={`eog-team ${g.mine ? "eog-team-mine" : "eog-start"}`}>
                  {teamLabel(g, arena)}
                </th>
              ))}
            </tr>
            <tr>
              <td className="eog-stick" />
              {cols.map((c, i) => {
                const champion = champName(data, c.p.ch);
                const name = !streamer && c.p.n ? c.p.n : champion;
                return (
                  <th key={i} scope="col" className={`eog-player ${mark(c)}`} title={name === champion ? champion : `${name} · ${champion}`}>
                    <GameIcon src={data?.championsById.get(c.p.ch)?.icon} name={champion} size={32} round />
                    <span className="eog-name">{c.p.me ? tx("You") : name}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} data-stat={r.key}>
                <th scope="row" className="eog-stick">
                  {tx(r.label)}
                </th>
                {r.values.map((v, i) => (
                  <td key={i} className={`${mark(cols[i])} ${r.best.has(i) ? "eog-best" : ""}`}>
                    {cell(r.kind, v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="eog-note">{tx("Best of each row in bold. From the League client's end-of-game stats.")}</p>
    </div>
  );
}

function ordinal(n: number): string {
  const lang = getLanguage();
  if (lang === "es") return `${n}.º`;
  if (lang === "pt") return `${n}º`;
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}

function pctText(f: number | undefined): string | undefined {
  if (f === undefined || !Number.isFinite(f)) return undefined;
  const p = Math.abs(f * 100);
  if (p < 0.5) return "±0%";
  const digits = p < 10 ? p.toFixed(1) : String(Math.round(p));
  return `${f > 0 ? "+" : "−"}${digits}%`;
}

function FocusRow({ s, sub }: { s: FocusStat; sub?: string }) {
  const max = Math.max(s.value, s.team ?? 0, s.enemy ?? 0) || 1;
  const left = (v: number) => `${(v / max) * 100}%`;
  const against = (value: number | undefined, diff: number | undefined) => (
    <td className="eogf-vs">
      {cell(s.kind, value)} {diff !== undefined && <span className="row-note">{pctText(diff)}</span>}
    </td>
  );
  return (
    <tr data-focus={s.key} data-tone={s.tone}>
      <th scope="row">
        {tx(s.label)} {sub && <span className="row-note eogf-sub">{sub}</span>}
      </th>
      <td className="eogf-bar" aria-hidden="true">
        <span>
          <i className="eogf-you" style={{ width: left(s.value) }} />
          {s.team !== undefined && <i className="eogf-tick eogf-team" style={{ left: left(s.team) }} />}
          {s.enemy !== undefined && <i className="eogf-tick eogf-enemy" style={{ left: left(s.enemy) }} />}
        </span>
      </td>
      <td className="eogf-value">{cell(s.kind, s.value)}</td>
      {against(s.team, s.vsTeam)}
      {against(s.enemy, s.vsEnemy)}
      <td className={`eogf-rank ${s.tone === "good" ? "ok" : s.tone === "bad" ? "bad" : ""}`}>{tf("{rank} of {n}", { rank: ordinal(s.rank), n: s.of })}</td>
    </tr>
  );
}

function EogFocus({ focus, me }: { focus: MyFocus; me?: MatchPlayer }) {
  const ranked = focus.stats.filter((s) => s.tone !== "neutral");
  const summary =
    focus.place !== undefined
      ? tf("You placed {place}", { place: focus.teams ? tf("{rank} of {n}", { rank: ordinal(focus.place), n: focus.teams }) : ordinal(focus.place) })
      : focus.stats.length > 1 && tf("Top third of the game in {n} of {total} stats", { n: ranked.filter((s) => s.tone === "good").length, total: ranked.length });
  return (
    <section className="section" aria-label={tx("Your stats")}>
      {summary && (
        <h2 className="section-title" data-focus={focus.place !== undefined ? "place" : undefined}>
          {summary}
        </h2>
      )}
      <table className="eogf">
        <thead>
          <tr>
            <td colSpan={2} />
            <th scope="col">{tx("You")}</th>
            <th scope="col">
              <i className="eogf-key eogf-team" />
              {focus.arena ? tx("Your team") : tx("Team avg")}
            </th>
            <th scope="col">
              <i className="eogf-key eogf-enemy" />
              {focus.arena ? tx("Other teams") : tx("Enemy avg")}
            </th>
            <th scope="col" title={tx("Your rank among everyone in the game")}>
              {tx("Rank||stats")}
            </th>
          </tr>
        </thead>
        <tbody>
          {focus.stats.map((s) => (
            <FocusRow key={s.key} s={s} sub={s.key === "kda" && me ? `${me.k ?? 0} / ${me.d ?? 0} / ${me.a ?? 0}` : undefined} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function EogStatsSection({ record, data }: { record: MatchRecord; data: StaticData | null | undefined }) {
  const players = record.players;
  const focus = useMemo(() => players && myFocus(players), [players]);
  const showAll = useApp((s) => s.eogShowAll);
  if (!players?.length) {
    const fresh = record.source !== "client" && Date.now() - Date.parse(record.date) < 10 * 60_000;
    return (
      <p className="eog-empty">
        {fresh
          ? tx("Waiting for the League client's end-of-game stats. They show here once the client has them.")
          : tx("Every player's stats come from the League client's end-of-game stats, which weren't saved for this game.")}
      </p>
    );
  }
  if (!focus?.stats.length) return <EogStatsTable players={players} data={data} />;
  return (
    <div className="eog-view">
      <EogFocus focus={focus} me={players.find((p) => p.me)} />
      <button type="button" className="btn btn-sm eog-toggle" aria-expanded={showAll} onClick={() => actions.setEogShowAll(!showAll)}>
        {showAll ? tx("Hide all players") : tx("Show all players")}
        <Icon name={showAll ? "chevronUp" : "chevronDown"} size={14} />
      </button>
      {showAll && <EogStatsTable players={players} data={data} />}
    </div>
  );
}
