import { useMemo, useState, type ReactNode } from "react";
import { MODE_LABEL, type GameModeKind } from "../app/store";
import { findAugment } from "../engine/augments";
import { gameCsPerMin } from "../engine/farm";
import { gradeGame } from "../engine/grades";
import { compareToUsual, type ReportRow } from "../engine/gameReport";
import { augmentStats, itemStats } from "../engine/history";
import { matchMode } from "../engine/mode";
import { queueShort } from "../engine/queues";
import { championPool, killParticipation, matchAwards, type Award } from "../engine/profile";
import type { Item, MatchRecord, StaticData, WinStat } from "../engine/types";
import { getLanguage, tf, t as tx } from "../i18n";
import { AugmentIcon } from "../ui/AugmentIcon";
import { GameIcon } from "../ui/GameIcon";
import { AugmentTip } from "../ui/GameTips";
import { ItemIcon } from "../ui/ItemIcon";
import { RARITY_LABEL, clock, relativeDate, winRate } from "../ui/format";
import { Icon } from "../ui/icons";
import { GradeBadge } from "./ReportCard";
import "./profile.css";

export const MODE_SHORT: Record<GameModeKind, string> = { mayhem: "Mayhem", aram: "ARAM", sr: "Rift", arena: "Arena" };

export function champName(data: StaticData | null | undefined, id: string): string {
  return data?.championsById.get(id)?.name ?? id;
}

export function modeLabel(m: Pick<MatchRecord, "gameMode" | "augments">, labels: Record<GameModeKind, string> = MODE_LABEL): string {
  const k = matchMode(m);
  return k ? tx(labels[k]) : m.gameMode && m.gameMode !== "UNKNOWN" ? m.gameMode.charAt(0) + m.gameMode.slice(1).toLowerCase() : tx("Unknown mode");
}

export const resultWord = (win: boolean) => (win ? tx("Victory") : tx("Defeat"));

export function kdaText(k: number, d: number, a: number): string {
  return d ? ratioText((k + a) / d) : tx("Perfect");
}

export function uiLocale(): string {
  const l = getLanguage();
  return l === "es" ? "es" : l === "pt" ? "pt-BR" : "en-US";
}

export const ratioText = (r: number) => r.toFixed(1);

export const wl = (w: number, l: number) => tf("{w}W {l}L", { w, l });

export const gamesWord = (n: number) => (n === 1 ? tx("1 game") : tf("{n} games", { n }));

function rankableItem(it: Item | undefined): it is Item {
  return !!it && it.completed && !it.tags.includes("Boots") && !it.tags.includes("Consumable") && !it.tags.includes("Trinket");
}

export function builtItems(data: StaticData | null | undefined, ids: number[]): Item[] {
  return ids.flatMap((id) => data?.items.get(id) ?? []).filter((it) => !it.tags.includes("Trinket") && !it.tags.includes("Consumable"));
}

export interface Figure {
  key: string;
  value: ReactNode;
  label: ReactNode;
  change?: ReactNode;
  note?: ReactNode;
  title?: string;
}

export function Figures({ items, className = "" }: { items: Figure[]; className?: string }) {
  return (
    <dl className={`figs ${className}`.trim()}>
      {items.map((f) => (
        <div key={f.key} className="fig" data-fig={f.key} title={f.title}>
          <dt>{f.label}</dt>
          <dd className="fig-value">
            {f.value}
            {f.change && <span className="fig-change">{f.change}</span>}
          </dd>
          {f.note && <dd className="fig-note">{f.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function GameFigures({ record: m, history, data }: { record: MatchRecord; history: MatchRecord[]; data: StaticData | null | undefined }) {
  const usual = useMemo(() => new Map(compareToUsual(m, history, data).map((r) => [r.key, r])), [m, history, data]);
  const graded = useMemo(() => !!gradeGame(m, data), [m, data]);
  const cs = graded ? undefined : gameCsPerMin(m);
  const kp = graded ? undefined : killParticipation(m);
  const figure = (key: ReportRow["key"], value: string, label: string): Figure => {
    const row = usual.get(key);
    return { key, value, label, change: row && <Change row={row} />, note: row && `${tx("usually")} ${row.avg}` };
  };
  const deaths = usual.get("deaths");
  const figures = [figure("kda", `${m.kills} / ${m.deaths} / ${m.assists}`, m.deaths === 0 ? tx("Perfect KDA") : tf("{kda} KDA", { kda: kdaText(m.kills, m.deaths, m.assists) }))];
  const kda = usual.get("kda");
  if (kda)
    figures[0] = {
      ...figures[0],
      change: undefined,
      note: (
        <>
          <Change row={kda} /> {figures[0].note}
        </>
      ),
    };
  if (!figures[0].note && deaths) figures[0].note = tf(deaths.better ? "{n} fewer deaths than usual" : "{n} more deaths than usual", { n: Math.abs(deaths.delta).toFixed(1) });
  if (cs !== undefined) figures.push(figure("csMin", cs.toFixed(1), tx("CS per minute")));
  if (kp !== undefined) figures.push({ key: "kp", value: `${Math.round(kp * 100)}%`, label: tx("Kill participation") });
  for (const key of ["cs10", "firstItem"] as const) {
    const row = usual.get(key);
    if (row) figures.push(figure(key, row.value, tx(row.label)));
  }
  return <Figures items={figures} className="figs-game" />;
}

function Change({ row }: { row: ReportRow }) {
  return <span className={row.better ? "ok" : "bad"}>{row.diff.replace(/ (sooner|later|fewer|more)$/, (_, w: string) => ` ${tx(w)}`)}</span>;
}

function RateBar({ rate }: { rate: number }) {
  return (
    <span className="pf-bar" aria-hidden="true">
      <span style={{ width: `${Math.round(rate * 100)}%` }} />
    </span>
  );
}

export function AugmentName({ name }: { name: string }) {
  const rarity = findAugment(name)?.rarity;
  return (
    <span className="pf-aug">
      <AugmentIcon name={name} rarity={rarity} size={28} />
      <span className="row-main">
        <AugmentTip name={name}>
          <span className="row-name" tabIndex={0}>
            {name}
          </span>
        </AugmentTip>
        {rarity && <span className="row-note">{tx(RARITY_LABEL[rarity])}</span>}
      </span>
    </span>
  );
}

const AUGMENTS_SHOWN = 6;

export function AugIcons({ names }: { names: string[] }) {
  if (!names.length) return null;
  return (
    <span className="pf-aug-icons">
      {names.slice(0, AUGMENTS_SHOWN).map((name) => (
        <span key={name} className="pf-aug-icon" title={name}>
          <AugmentIcon name={name} rarity={findAugment(name)?.rarity} size={22} />
        </span>
      ))}
      {names.length > AUGMENTS_SHOWN && <span className="row-note">+{names.length - AUGMENTS_SHOWN}</span>}
    </span>
  );
}

export function ItemSlots({ data, ids }: { data: StaticData; ids: number[] }) {
  return (
    <span className="hi-items">
      {builtItems(data, ids)
        .slice(0, 7)
        .map((it, i) => (
          <span key={i} title={it.name}>
            <GameIcon src={it.icon} name={it.name} size={28} />
          </span>
        ))}
    </span>
  );
}

const AWARD_LABEL: Record<Award["id"], string> = {
  perfect: "Perfect game",
  carry: "Carry",
  teamPlayer: "Team player",
  comeback: "Comeback",
  farmer: "Farmer",
  triple: "Triple kill",
  quadra: "Quadra kill",
  penta: "Penta kill",
  best: "Personal best",
};

function awardDetail(a: Award, champion: string): string {
  const pct = (v = 0) => `${Math.round(v * 100)}%`;
  switch (a.id) {
    case "perfect":
      return tx("No deaths, at least 3 takedowns");
    case "carry":
      return tf("{pct} of your team's kills", { pct: pct(a.value) });
    case "teamPlayer":
      return tf("{pct} kill participation", { pct: pct(a.value) });
    case "comeback":
      return tf("Won after trailing by {gold} gold", { gold: Math.round(a.value ?? 0).toLocaleString("en-US") });
    case "farmer":
      return tf("{n} CS per minute", { n: (a.value ?? 0).toFixed(1) });
    case "triple":
      return tx("Three kills in a row");
    case "quadra":
      return tx("Four kills in a row");
    case "penta":
      return tx("Five kills in a row");
    case "best":
      return tf("Your most kills on {champion} in this mode ({n})", { champion, n: a.value ?? 0 });
  }
}

export function Awards({ awards, champion }: { awards: Award[]; champion: string }) {
  if (!awards.length) return null;
  return (
    <span className="pf-awards">
      {awards.map((a) => (
        <span key={a.id} className={`pf-award pf-award-${a.id}`} title={awardDetail(a, champion)}>
          {tx(AWARD_LABEL[a.id])}
        </span>
      ))}
    </span>
  );
}

export function MatchRow({ m, data, history, ago, onOpen }: { m: MatchRecord; data: StaticData; history?: MatchRecord[]; ago: boolean; onOpen: () => void }) {
  const name = champName(data, m.champion);
  const win = m.result === "Win";
  const cs = gameCsPerMin(m);
  const queue = queueShort(m.queue);
  const awards = useMemo(() => (history ? matchAwards(m, history) : []), [m, history]);
  const date = new Date(m.date);
  return (
    <li>
      <button
        type="button"
        className={`row hi-match ${history ? "" : "is-compact"}`}
        data-match={m.id}
        data-result={win ? "win" : "loss"}
        onClick={onOpen}
        aria-label={tf("{result} on {champion}, {kda}. Open match", { result: resultWord(win), champion: name, kda: `${m.kills}/${m.deaths}/${m.assists}` })}
      >
        <GameIcon src={data.championsById.get(m.champion)?.icon} name={name} size={40} round />
        <span className="row-main">
          <span className="row-name">{name}</span>
          <span className="row-note">
            {queue ? tx(queue) : modeLabel(m, MODE_SHORT)} · {clock(m.durationSec)}
          </span>
        </span>
        <span className="hi-result" title={date.toLocaleString(uiLocale(), { dateStyle: "medium", timeStyle: "short" })}>
          <strong className={win ? "ok" : "bad"}>{win ? tx("Win") : tx("Loss")}</strong>
          <span className="row-note">{ago ? relativeDate(m.date) : date.toLocaleTimeString(uiLocale(), { hour: "numeric", minute: "2-digit" })}</span>
        </span>
        <span className="hi-kda tnum">
          <strong>
            {m.kills} / {m.deaths} / {m.assists}
          </strong>
          <span className="row-note">
            {m.deaths === 0 ? tx("Perfect KDA") : tf("{kda} KDA", { kda: kdaText(m.kills, m.deaths, m.assists) })}
            {cs !== undefined && ` · ${tf("{n} CS/min", { n: cs.toFixed(1) })}`}
          </span>
        </span>
        <GradeBadge record={m} data={data} />
        <ItemSlots data={data} ids={m.items} />
        {history && (
          <span className="hi-extra">
            <AugIcons names={m.augments} />
            <Awards awards={awards} champion={name} />
          </span>
        )}
        <Icon name="chevron" size={16} className="hi-go" />
      </button>
    </li>
  );
}

const AWARD_RULE: Record<Award["id"], string> = {
  penta: "Five kills in a row",
  quadra: "Four kills in a row",
  triple: "Three kills in a row",
  perfect: "No deaths, at least 3 takedowns",
  carry: "At least 35% of your team's kills",
  teamPlayer: "In at least 70% of your team's kills",
  comeback: "Won after trailing by a lot of gold",
  farmer: "8 or more CS per minute on the Rift",
  best: "Your most kills on that champion",
};

export function AwardTally({ games }: { games: MatchRecord[] }) {
  const counts = useMemo(() => {
    const by = new Map<Award["id"], number>();
    for (const m of games) for (const a of matchAwards(m, games)) by.set(a.id, (by.get(a.id) ?? 0) + 1);
    return by;
  }, [games]);
  const ids = (Object.keys(AWARD_RULE) as Award["id"][]).filter((id) => counts.has(id));
  return (
    <SmallList id="awards" title={tx("Awards")} empty={ids.length ? undefined : tx("A perfect game, a triple kill or a comeback shows up here.")}>
      {ids.map((id) => (
        <li key={id} className="row">
          <span className="row-main">
            <span className="row-name">{tx(AWARD_LABEL[id])}</span>
            <span className="row-note">{tx(AWARD_RULE[id])}</span>
          </span>
          <span className="pf-num">{gamesWord(counts.get(id)!)}</span>
        </li>
      ))}
    </SmallList>
  );
}

const POOL_PREVIEW = 6;

export function ChampionPool({ games, data, onPick }: { games: MatchRecord[]; data: StaticData; onPick: (champion: string, mode?: GameModeKind) => void }) {
  const groups = useMemo(() => championPool(games).sort((a, b) => b.games - a.games), [games]);
  const [open, setOpen] = useState<string[]>([]);
  return (
    <section className="section" aria-labelledby="pf-pool" data-section="pool">
      <header className="section-head">
        <h2 className="section-title" id="pf-pool">
          {tx("Champions")}
        </h2>
      </header>
      {groups.map((g) => {
        const key = g.mode ?? "unknown";
        const all = open.includes(key);
        return (
          <div key={key} className="pf-pool" data-mode={key}>
            {groups.length > 1 && (
              <h3 className="pf-pool-mode">
                {g.mode ? tx(MODE_LABEL[g.mode]) : tx("Unknown mode")} <span className="dim">{gamesWord(g.games)}</span>
              </h3>
            )}
            <ul className="panel card-flush rows">
              {(all ? g.champions : g.champions.slice(0, POOL_PREVIEW)).map((c) => {
                const champ = data.championsById.get(c.champion);
                const name = champ?.name ?? c.champion;
                const rate = c.wins / c.games;
                return (
                  <li key={c.champion}>
                    <button type="button" className="row pf-tile" onClick={() => onPick(c.champion, g.mode)} title={tf("Show your {champion} games", { champion: name })}>
                      <GameIcon src={champ?.icon} name={name} size={36} round />
                      <span className="row-main">
                        <span className="row-name">{name}</span>
                        <span className="row-note">
                          {gamesWord(c.games)}, {wl(c.wins, c.games - c.wins)}
                        </span>
                      </span>
                      <RateBar rate={rate} />
                      <span className="pf-num">
                        {winRate(rate)}
                        <span className="row-note">{tx("Win rate")}</span>
                      </span>
                      <span className="pf-num">
                        {kdaText(c.kills, c.deaths, c.assists)}
                        <span className="row-note">KDA</span>
                      </span>
                      <span className="pf-num">
                        {c.csPerMin !== undefined ? c.csPerMin.toFixed(1) : "–"}
                        <span className="row-note">CS/min</span>
                      </span>
                      <Icon name="chevron" size={16} className="hi-go" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {g.champions.length > POOL_PREVIEW && (
              <button type="button" className="btn btn-ghost btn-sm pf-pool-more" onClick={() => setOpen(all ? open.filter((k) => k !== key) : [...open, key])}>
                {all ? tx("Show less") : tf("Show all {n}", { n: g.champions.length })}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

function SmallList({ id, title, empty, children }: { id: string; title: string; empty?: string; children: ReactNode }) {
  return (
    <section className="section" aria-labelledby={`pf-${id}`}>
      <h2 className="section-title" id={`pf-${id}`}>
        {title}
      </h2>
      {empty ? <p className="pf-empty">{empty}</p> : <ul className="panel card-flush rows">{children}</ul>}
    </section>
  );
}

const BEST_SHOWN = 6;
const BEST_MIN_GAMES = 2;
const ALWAYS_BUILT = 0.8;

function best<T extends WinStat>(rows: T[]): Array<T & { rate: number }> {
  return rows
    .filter((s) => s.games >= BEST_MIN_GAMES)
    .map((s) => ({ ...s, rate: s.wins / s.games }))
    .sort((a, b) => b.rate - a.rate || b.games - a.games)
    .slice(0, BEST_SHOWN);
}

function BestNumbers({ stat }: { stat: WinStat & { rate: number } }) {
  return (
    <span className="pf-num">
      {winRate(stat.rate)}
      <span className="row-note">{gamesWord(stat.games)}</span>
    </span>
  );
}

export function BestItems({ games, data }: { games: MatchRecord[]; data: StaticData }) {
  const rows = useMemo(
    () =>
      best(
        Object.entries(itemStats(games)).flatMap(([id, s]) => {
          const it = data.items.get(Number(id));
          return rankableItem(it) && s.games < games.length * ALWAYS_BUILT ? { ...s, it } : [];
        }),
      ),
    [games, data],
  );
  return (
    <SmallList id="items" title={tx("Your best items")} empty={rows.length ? undefined : tx("Finish an item in at least 2 games to see how it performs for you.")}>
      {rows.map((s) => (
        <li key={s.it.id} className="row">
          <ItemIcon item={s.it} size={28} />
          <span className="row-main row-name">{s.it.name}</span>
          <BestNumbers stat={s} />
        </li>
      ))}
    </SmallList>
  );
}

export function BestAugments({ games }: { games: MatchRecord[] }) {
  const rows = useMemo(() => best(Object.entries(augmentStats(games)).map(([name, s]) => ({ ...s, name }))), [games]);
  if (!games.some((m) => m.augments.length)) return null;
  return (
    <SmallList id="augments" title={tx("Your best augments")} empty={rows.length ? undefined : tx("Augments show up here once you've taken one in at least 2 games.")}>
      {rows.map((s) => (
        <li key={s.name} className="row">
          <AugmentName name={s.name} />
          <BestNumbers stat={s} />
        </li>
      ))}
    </SmallList>
  );
}
