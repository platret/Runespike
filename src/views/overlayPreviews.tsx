import { Suspense, lazy, useEffect, useMemo, type ReactNode } from "react";
import { MODE_LABEL, actions, useApp, type ChampSelectState, type Derived } from "../app/store";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { LogoMark } from "../ui/LogoMark";
import { OverlayScene } from "./OverlayStage";
import { AbilityArrow, Badge, CheckIcon } from "./layerParts";
import { CoachCard, SAMPLE_COACH } from "./LaneCoach";
import { SAMPLE_TIMERS, TimerBar } from "./ObjectiveTimers";
import { SAMPLE_GOLD, ScoreboardSample } from "./ScoreboardGold";
import type { OverlayId } from "./overlaysModel";
import "./layer.css";
import "./loadingTags.css";

const ChampSelectMini = lazy(() => import("./ChampSelectMini").then((m) => ({ default: m.ChampSelectMini })));

const ART = "https://ddragon.leagueoflegends.com/cdn/img/champion/loading";
const CARDS: Array<{ id: string; row: "top" | "bottom"; tag?: [string, string] }> = [
  { id: "Vayne", row: "top" },
  { id: "Thresh", row: "top", tag: ["Hot streak", "good"] },
  { id: "Ahri", row: "top" },
  { id: "Syndra", row: "bottom", tag: ["One-trick", "info"] },
  { id: "Ezreal", row: "bottom" },
  { id: "Lulu", row: "bottom", tag: ["Loss streak", "bad"] },
];

function LoadingPreview() {
  return (
    <div className="ov-cards">
      {CARDS.map(({ id, row, tag }) => (
        <span key={id} className={`ov-card is-${row}`}>
          <img src={`${ART}/${id}_0.jpg`} width={308} height={560} alt="" loading="lazy" draggable={false} />
          {tag && (
            <span className="nl-lt">
              <span className={`nl-lt-tag nl-lt-${tag[1]}`}>
                <i />
                {te(tag[0])}
              </span>
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

function LevelPreview() {
  return (
    <div className="ov-keys">
      {["Q", "W", "E", "R"].map((k) => (
        <span key={k}>
          {k}
          {k === "W" && <AbilityArrow slot={{ left: "50%", top: "50%", size: "100%" }} label={k} />}
        </span>
      ))}
    </div>
  );
}

function PickBarPreview({ d }: { d: Derived }) {
  const champions = useApp((s) => s.data?.championsById);
  useEffect(() => {
    void actions.loadTierList(d.gameMode);
  }, [d.gameMode]);
  const sample = useMemo<ChampSelectState | undefined>(() => {
    const list = (...ids: string[]) => ids.map((id) => champions?.get(id)).filter((c) => !!c);
    const [me, ...rest] = list("Vayne", "Thresh", "Garen", "LeeSin", "Ahri");
    return me && { me, team: [me, ...rest], bench: list("Jinx", "MissFortune", "Ashe"), position: "bottom" };
  }, [champions]);
  return sample ? (
    <div className="ov-bar">
      <Suspense fallback={null}>
        <ChampSelectMini d={d} sample={sample} maxChips={4} />
      </Suspense>
    </div>
  ) : null;
}

function DiscordPreview() {
  return (
    <div className="ov-discord">
      <LogoMark size={44} />
      <span>
        <b>Runespike</b>
        <span>{tf("Playing {name}", { name: "Vayne" })}</span>
        <small>{MODE_LABEL.sr}</small>
      </span>
    </div>
  );
}

const SCENES: Partial<Record<OverlayId, () => ReactNode>> = {
  timers: () => <TimerBar timers={SAMPLE_TIMERS} now={0} />,
  coach: () => <CoachCard coach={SAMPLE_COACH} now={0} />,
  scoreboard: () => <ScoreboardSample gold={SAMPLE_GOLD} />,
  levelup: () => <LevelPreview />,
  augments: () => <Badge name="Draw Your Sword" sample={{ grade: "S", line: "57.2% WR" }} best style={{}} />,
  picks: () => (
    <div className="nl-pick-reminder nl-picked">
      <CheckIcon />
      {t("Picked")} <b>Draw Your Sword</b>
    </div>
  ),
};

export function OverlayPreview({ id, d }: { id: OverlayId; d: Derived }) {
  const scene = SCENES[id];
  return (
    <div className={`ov-prev is-${id} ${id === "champselect" ? "" : "nl-tokens"}`} aria-hidden="true" inert>
      {scene && <OverlayScene />}
      {scene?.()}
      {id === "loadingtags" && <LoadingPreview />}
      {id === "champselect" && <PickBarPreview d={d} />}
      {id === "discord" && <DiscordPreview />}
    </div>
  );
}
