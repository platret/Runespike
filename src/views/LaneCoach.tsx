import type { CSSProperties, Ref } from "react";
import { useLayer } from "../app/layerStore";
import type { CoachNote } from "../engine/laneCoach";
import type { ObjectiveId } from "../engine/objectives";
import { t, tf } from "../i18n";
import { clock } from "../ui/format";
import { Icon, topRowStyle } from "./layerParts";
import type { LayerCoach } from "./layerView";
import { useGameTime } from "./ObjectiveTimers";
import "./laneCoach.css";

const GOAL: Record<ObjectiveId, string> = { dragon: "Dragon", elder: "Elder Dragon", grubs: "Voidgrubs", herald: "Rift Herald", baron: "Baron" };

export const SAMPLE_COACH: LayerCoach = {
  started: 0,
  push: 90,
  status: "dead",
  who: { name: "Draven", icon: "" },
  until: 43,
  notes: [
    { k: "empty", side: "push" },
    { k: "jungler-dead", side: "push" },
  ],
};

function noteText({ k, name = "", objective, count = 0 }: CoachNote): string {
  switch (k) {
    case "empty":
      return t("No lane opponent to stop your wave");
    case "outnumber":
      return tf("Only {name} is left in lane", { name });
    case "jungler-dead":
      return t("Their jungler is dead");
    case "team-down":
      return tf("{n} of them are dead, so towers are open", { n: count });
    case "hunter-dead":
      return tf("With {name} dead, every lane is safer", { name });
    case "hunted":
      return tf("{name} is alive and can jump you", { name });
    case "shorthanded":
      return tf("{n} of your team are dead, so stay near your towers", { n: count });
    case "buff":
      return tf("You have {objective}, so push with your wave", { objective: objective ? t(GOAL[objective]) : "" });
    case "their-buff":
      return tf("They have {objective}, so stay near your towers", { objective: objective ? t(GOAL[objective]) : "" });
    case "objective":
      return tf("{objective} soon: a pushed wave lets you move first", { objective: objective ? t(GOAL[objective]) : "" });
    case "spend":
      return t("You have gold to spend, so crash it and recall");
    case "cannon":
      return t("Cannon wave: a crash keeps them busy longer");
    case "back-soon":
      return tf("{name} can reach you again", { name });
    case "outnumbered":
      return t("You're outnumbered, so stay near your tower");
    case "low-health":
      return t("Low health: stay near your tower or recall");
    case "behind":
      return t("You're behind, so farm safely by your tower");
    case "ahead":
      return tf("You're ahead: a frozen wave starves {name}", { name });
    case "even":
      return t("Even lane: last-hit and wait for a mistake");
    case "risky":
      return tf("Careful, you've died {n} times in moments like this", { n: count });
    case "strong":
      return t("This usually goes well for you");
  }
}

function title({ status, who: { name }, count = 0, until }: LayerCoach, waiting: boolean): string {
  if (status === "map" && until === undefined) return t("Any lane");
  if (status === "team") return tf("{n} enemies dead", { n: count });
  if (status === "dead" || status === "map") return tf("{name} is dead", { name });
  if (status === "returning") return tf(waiting ? "{name} is coming back" : "{name} should be back", { name });
  return tf("Against {name}", { name });
}

export function CoachCard({ coach, now, style, cardRef }: { coach: LayerCoach; now: number; style?: CSSProperties; cardRef?: Ref<HTMLDivElement> }) {
  const left = coach.until === undefined ? 0 : coach.until - now;
  const push = coach.push >= 50;
  return (
    <div className={`nl-coach is-${coach.status} tnum`} style={style} ref={cardRef}>
      <div className="nl-coach-head">
        <Icon src={coach.who.icon} name={coach.who.name} />
        <b>{title(coach, left > 0)}</b>
        {left > 0 && <span>{tf("back ~{time}", { time: clock(left) })}</span>}
      </div>
      <div className="nl-coach-odds">
        <span className={push ? "is-best" : ""}>
          {t("Push")} {coach.push}%
        </span>
        <span className={push ? "" : "is-best"}>
          {t(coach.status === "map" || coach.status === "team" ? "Stay safe" : "Freeze")} {100 - coach.push}%
        </span>
      </div>
      <div className="nl-coach-bar">
        <i style={{ width: `${coach.push}%` }} />
      </div>
      <ul>
        {coach.notes.map((n) => (
          <li key={n.k} className={`is-${n.side}`}>
            {noteText(n)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RunningCoach({ view }: { view: LayerCoach }) {
  const spot = useLayer((s) => s.settings.hud.layout.coach);
  return <CoachCard coach={view} now={useGameTime(view.started)} style={topRowStyle(spot)} />;
}

export function LaneCoach() {
  const view = useLayer((s) => s.view?.coach);
  return view ? <RunningCoach view={view} /> : null;
}
