import { useMemo } from "react";
import { getState, useApp } from "../app/store";
import { sayCallout } from "../app/voice";
import type { VoiceSettings } from "../engine/callouts";
import { coachMemory } from "../engine/coachLog";
import { t, tf } from "../i18n";
import { toast } from "../ui/Toasts";
import { pct0, update } from "./overlaySettings";
import { ActionRow, RangeRow, ToggleRow, useDebounced } from "./settingsUi";

const patch = (voice: Partial<VoiceSettings>) => update({ voice: { ...getState().settings.voice, ...voice } });

function test() {
  const { voice, language } = getState().settings;
  void sayCallout({ k: "objective", id: "dragon", seconds: 60 }, voice.volume, language)
    .catch(() => false)
    .then((heard) => !heard && toast(t("Windows couldn't play the sound."), "warn"));
}

export function VoiceRows() {
  const voice = useApp((s) => s.settings.voice);
  const coach = useApp((s) => s.settings.laneCoach && s.settings.hudEnabled);
  const [volume, setVolume] = useDebounced(voice.volume, (v) => patch({ volume: v }));
  return (
    <>
      <ToggleRow checked={voice.objectives} onChange={(objectives) => patch({ objectives })} title="Objectives" hint="Dragon, Voidgrubs, Herald and Baron, a minute before they spawn" />
      <ToggleRow checked={voice.lane} onChange={(lane) => patch({ lane })} title="Your lane" hint={coach ? "When your lane opponent is dead, and when they're coming back" : "Needs the lane coach and the item panel"} />
      <ToggleRow checked={voice.gold} onChange={(gold) => patch({ gold })} title="Gold for your next item" hint="Once per item" />
      <RangeRow title="Volume" value={volume} min={0.1} max={1} step={0.05} format={pct0} onChange={setVolume} />
      <ActionRow title="Hear it" hint="Recorded lines in your language, played from the app" label="Play||sound" onClick={test} />
    </>
  );
}

export function CoachLearnsRow() {
  const on = useApp((s) => s.settings.coachLearns);
  const history = useApp((s) => s.history);
  const games = useMemo(() => coachMemory(history).games, [history]);
  const hint = games >= 5 ? tf("From your last {n} games: more careful where you often die, bolder where it goes well", { n: games }) : tf("Starts after 5 Rift games with the coach on, {n} so far", { n: games });
  return <ToggleRow checked={on} onChange={(coachLearns) => update({ coachLearns })} title="Learn from my games" hint={hint} />;
}
