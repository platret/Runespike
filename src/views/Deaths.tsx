import { useApp } from "../app/store";
import { callAt } from "../engine/coachLog";
import type { MatchRecord, StaticData } from "../engine/types";
import { t, tf } from "../i18n";
import { GameIcon } from "../ui/GameIcon";
import { ReplayButton, ReplayNote, useReplay } from "../ui/Replay";
import { clock } from "../ui/format";
import { champName } from "./profileParts";
import "./deaths.css";

export function Deaths({ record: m, data }: { record: MatchRecord; data: StaticData | null | undefined }) {
  const demo = useApp((s) => s.demoStage === "postgame");
  const replay = useReplay(m, demo);
  const deaths = m.timeline?.fights?.deaths ?? [];
  if (!deaths.length && !replay.available) return null;
  return (
    <section className="section" aria-labelledby="deaths">
      <header className="section-head">
        <h3 className="section-title" id="deaths">
          {t(deaths.length ? "Your deaths" : "Replay")}
        </h3>
        {replay.available && <ReplayButton replay={replay} label={deaths.length ? "Watch from the start" : "Watch the replay"} />}
      </header>
      <ReplayNote replay={replay} />
      {deaths.length > 0 && (
        <ol className="panel card-flush rows deaths">
          {deaths.map((d) => {
            const call = callAt(m.timeline?.coach, d.t);
            const killer = d.by && champName(data, d.by);
            return (
              <li key={d.t} className="row">
                <span className="deaths-time tnum">{clock(d.t)}</span>
                {killer ? <GameIcon src={data?.championsById.get(d.by!)?.icon} name={killer} size={32} round /> : <span className="deaths-none" />}
                <span className="row-main">
                  <span className="row-name">{killer ? tf("Killed by {name}", { name: killer }) : t("Tower, minions or monsters")}</span>
                  {call && <span className="row-note tnum">{tf(call.push >= 50 ? "The coach said push, {n}%" : call.map ? "The coach said stay safe, {n}%" : "The coach said freeze, {n}%", { n: call.push >= 50 ? call.push : 100 - call.push })}</span>}
                </span>
                {replay.available && <ReplayButton replay={replay} at={d.t} label="Watch" name={tf("Watch your death at {time}", { time: clock(d.t) })} />}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
