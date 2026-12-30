import type { CSSProperties, ReactNode, Ref } from "react";
import { useLayer } from "../app/layerStore";
import type { CoachNote } from "../engine/laneCoach";
import type { CallNote } from "../engine/objectiveCall";
import type { ObjectiveId } from "../engine/objectives";
import { t, tf } from "../i18n";
import { ObjectiveIcon } from "../ui/ObjectiveIcon";
import { clock } from "../ui/format";
import { Icon, topRowStyle } from "./layerParts";
import type { LayerCoach, LayerGoal } from "./layerView";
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

export const SAMPLE_GOAL: LayerGoal = {
  started: 0,
  id: "dragon",
  take: 85,
  at: 0,
  until: 38,
  notes: [
    { k: "no-smite", side: "take" },
    { k: "numbers", side: "take", ours: 5, theirs: 4 },
  ],
};

const goalName = (id?: ObjectiveId) => (id ? t(GOAL[id]) : "");
const thousands = (gold: number) => `${(gold / 1000).toFixed(1)}k`;

function callText({ k, ours = 0, theirs = 0, gold = 0, objective }: CallNote): string {
  switch (k) {
    case "numbers":
      return tf("{ours} of you against {theirs} of them", { ours, theirs });
    case "no-smite":
      return t("Their jungler can't Smite it in time");
    case "steal":
      return t("Your jungler can't Smite it in time");
    case "items-ahead":
      return tf("Your team has {gold} more in items", { gold: thousands(gold) });
    case "items-behind":
      return tf("Their team has {gold} more in items", { gold: thousands(gold) });
    case "our-soul":
      return t("This one gives you the Dragon Soul");
    case "their-soul":
      return t("They get the Dragon Soul if they take it");
    case "buff":
      return tf("You have {objective}, so you win the fight for it", { objective: goalName(objective) });
    case "their-buff":
      return tf("They have {objective}, so don't fight them for it", { objective: goalName(objective) });
    case "low-health":
      return t("Low health: recall before you go");
    case "even":
      return t("Even teams: only go together");
  }
}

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
      return tf("You have {objective}, so push with your wave", { objective: goalName(objective) });
    case "their-buff":
      return tf("They have {objective}, so stay near your towers", { objective: goalName(objective) });
    case "objective":
      return tf("{objective} soon: a pushed wave lets you move first", { objective: goalName(objective) });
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

interface CallProps {
  kind: string;
  icon: ReactNode;
  name: string;
  time?: string;
  share: number;
  yes: string;
  no: string;
  notes: Array<{ text: string; good: boolean }>;
}

function Call({ kind, icon, name, time, share, yes, no, notes }: CallProps) {
  const good = share >= 50;
  return (
    <section className={`nl-call ${kind}`}>
      <div className="nl-coach-head">
        {icon}
        <b>{name}</b>
        {time && <span>{time}</span>}
      </div>
      <div className="nl-coach-odds">
        <span className={good ? "is-best" : ""}>
          {yes} {share}%
        </span>
        <span className={good ? "" : "is-best"}>
          {no} {100 - share}%
        </span>
      </div>
      <div className="nl-coach-bar">
        <i style={{ width: `${share}%` }} />
      </div>
      <ul>
        {notes.map((n) => (
          <li key={n.text} className={n.good ? "" : "is-against"}>
            {n.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LaneCall({ coach, now }: { coach: LayerCoach; now: number }) {
  const left = coach.until === undefined ? 0 : coach.until - now;
  return (
    <Call
      kind={`is-lane is-${coach.status}`}
      icon={<Icon src={coach.who.icon} name={coach.who.name} />}
      name={title(coach, left > 0)}
      time={left > 0 ? tf("back ~{time}", { time: clock(left) }) : undefined}
      share={coach.push}
      yes={t("Push")}
      no={t(coach.status === "map" || coach.status === "team" ? "Stay safe" : "Freeze")}
      notes={coach.notes.map((n) => ({ text: noteText(n), good: n.side === "push" }))}
    />
  );
}

function GoalCall({ goal, now }: { goal: LayerGoal; now: number }) {
  const spawns = goal.at - now;
  const left = goal.until === undefined ? 0 : goal.until - now;
  return (
    <Call
      kind="is-goal"
      icon={<ObjectiveIcon id={goal.id} />}
      name={goalName(goal.id)}
      time={spawns > 0 ? tf("in {time}", { time: clock(spawns) }) : left > 0 ? tf("free ~{time}", { time: clock(left) }) : undefined}
      share={goal.take}
      yes={t("Go for it")}
      no={t("Leave it")}
      notes={goal.notes.map((n) => ({ text: callText(n), good: n.side === "take" }))}
    />
  );
}

export function CoachCard({ coach, goal, now, style, cardRef }: { coach?: LayerCoach | null; goal?: LayerGoal | null; now: number; style?: CSSProperties; cardRef?: Ref<HTMLDivElement> }) {
  return (
    <div className="nl-coach tnum" style={style} ref={cardRef}>
      {coach && <LaneCall coach={coach} now={now} />}
      {goal && <GoalCall goal={goal} now={now} />}
    </div>
  );
}

function RunningCoach({ coach, goal, started }: { coach?: LayerCoach | null; goal?: LayerGoal | null; started: number }) {
  const spot = useLayer((s) => s.settings.hud.layout.coach);
  return <CoachCard coach={coach} goal={goal} now={useGameTime(started)} style={topRowStyle(spot)} />;
}

export function LaneCoach() {
  const coach = useLayer((s) => s.view?.coach);
  const goal = useLayer((s) => s.view?.goal);
  const running = coach ?? goal;
  return running ? <RunningCoach coach={coach} goal={goal} started={running.started} /> : null;
}
