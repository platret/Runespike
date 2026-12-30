import { useEffect, useMemo, useRef, useState } from "react";
import { compareToUsual } from "../engine/gameReport";
import { matchAwards, statGroups, type StatGroupId, type StatRow } from "../engine/profile";
import { queueName } from "../engine/queues";
import type { MatchRecord, StaticData } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { GameIcon } from "../ui/GameIcon";
import { GoalCheck } from "../ui/NextGoal";
import { SectionTabs } from "../ui/SectionTabs";
import { clock, displayPatch } from "../ui/format";
import { Icon } from "../ui/icons";
import { EogStatsSection } from "./EogStats";
import { GameTimelinePanel } from "./GameTimeline";
import { Deaths } from "./Deaths";
import { AugmentSection, BuildSection, ShareMenu, useReview } from "./gameReview";
import { ReportCard } from "./ReportCard";
import { Awards, GameFigures, champName, modeLabel, resultWord, uiLocale } from "./profileParts";

type MatchTab = "overview" | "stats";

const GROUP_LABEL: Record<StatGroupId, string> = { combat: "Combat", damage: "Damage", income: "Income", vision: "Vision", game: "Game||stats group" };

function statValue(r: StatRow): string {
  switch (r.kind) {
    case "time":
      return clock(r.value);
    case "bool":
      return r.value ? tx("Yes") : tx("No");
    case "pct":
      return `${Math.round(r.value * 100)}%`;
    case "dec":
      return r.value.toFixed(1);
    default:
      return Math.round(r.value).toLocaleString("en-US");
  }
}

function Overview({ record: m, history, data }: { record: MatchRecord; history: MatchRecord[]; data: StaticData }) {
  const compared = useMemo(() => compareToUsual(m, history, data).length > 0, [m, history, data]);
  const { build, augments } = useReview(m);
  return (
    <>
      <section className="section" aria-label={tx("Compared with your usual")}>
        <GoalCheck record={m} />
        <GameFigures record={m} history={history} data={data} />
        {!compared && <p className="pf-empty">{tx("Not enough earlier games on this champion to compare yet (2 needed), or nothing stood out.")}</p>}
      </section>
      <ReportCard record={m} history={history} data={data} />
      <BuildSection record={m} data={data} build={build} />
      <Deaths record={m} data={data} />
      {augments.length > 0 && <AugmentSection augments={augments} champion={champName(data, m.champion)} />}
      <section className="section" aria-labelledby="pf-foes">
        <h2 className="section-title" id="pf-foes">
          {tx("Enemy team")}
        </h2>
        {m.enemies.length ? (
          <div className="pf-faces">
            {m.enemies.map((id, i) => (
              <span key={`${id}-${i}`} className="pf-face">
                <GameIcon src={data.championsById.get(id)?.icon} name={champName(data, id)} size={36} round />
                <span className="row-name">{champName(data, id)}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="pf-empty">{m.source === "client" ? tx("Not included in games imported from the client") : tx("Not recorded")}</p>
        )}
      </section>
      <GameTimelinePanel record={m} data={data} />
    </>
  );
}

function Stats({ record: m, data }: { record: MatchRecord; data: StaticData }) {
  const groups = useMemo(() => statGroups(m), [m]);
  return (
    <>
      <section className="section pf-stat-players" aria-label={tx("You vs everyone")}>
        <EogStatsSection record={m} data={data} />
      </section>
      <div className="pf-stats">
        {groups.map((g) => (
          <section key={g.id} className={`pf-stat-group pf-stat-${g.id}`}>
            <h2 className="section-title">{tx(GROUP_LABEL[g.id])}</h2>
            <dl>
              {g.rows.map((r) => (
                <div key={r.key}>
                  <dt>{tx(r.label)}</dt>
                  <dd className="tnum">{statValue(r)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {!m.stats && <p className="pf-empty">{tx("Damage, gold and vision come from the League client's end-of-game stats. They're filled in when the client is open after the game, and for games imported with Import past games.")}</p>}
    </>
  );
}

export function ProfileMatch({ record: m, history, data, onBack }: { record: MatchRecord; history: MatchRecord[]; data: StaticData; onBack: () => void }) {
  const [tab, setTab] = useState<MatchTab>("overview");
  const back = useRef<HTMLButtonElement>(null);
  const win = m.result === "Win";
  const name = champName(data, m.champion);
  const awards = useMemo(() => matchAwards(m, history), [m, history]);
  const queue = queueName(m.queue);
  const facts = [
    queue ? tx(queue) : modeLabel(m),
    clock(m.durationSec),
    new Date(m.date).toLocaleString(uiLocale(), { dateStyle: "medium", timeStyle: "short" }),
    m.patch && tf("Patch {patch}", { patch: displayPatch(m.patch) ?? m.patch }),
    m.source === "client" && tx("Imported"),
  ].filter(Boolean);

  useEffect(() => {
    back.current?.focus({ preventScroll: true });
  }, [m.id]);

  return (
    <div className="pf-match" aria-label={tf("{result} on {champion}", { result: resultWord(win), champion: name })}>
      <button ref={back} type="button" className="btn btn-ghost btn-sm pf-back" onClick={onBack}>
        <Icon name="chevron" size={16} />
        {tx("Back to matches")}
      </button>
      <header className="pf-match-head">
        <GameIcon src={data.championsById.get(m.champion)?.icon} name={name} size={64} round />
        <div className="row-main">
          <h1 className="page-title">
            {name} <span className={win ? "ok" : "bad"}>{resultWord(win)}</span>
          </h1>
          <p className="page-sub">{facts.map((f) => String(f).replace(/ /g, "\u00a0")).join(" · ")}</p>
          <Awards awards={awards} champion={name} />
        </div>
        <ShareMenu record={m} />
      </header>
      <SectionTabs<MatchTab>
        label="Match sections"
        idPrefix="match"
        value={tab}
        onChange={setTab}
        sections={[
          { id: "overview", label: "Overview" },
          { id: "stats", label: "Stats" },
        ]}
      />
      {tab === "overview" ? <Overview record={m} history={history} data={data} /> : <Stats record={m} data={data} />}
    </div>
  );
}
