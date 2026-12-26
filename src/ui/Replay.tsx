import { useEffect, useState } from "react";
import { replayState, watchReplay, type ReplayInfo } from "../bridge";
import type { MatchRecord } from "../engine/types";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { toast } from "./Toasts";
import { clock } from "./format";
import { Icon } from "./icons";

const LEAD = 15;

export interface Replay {
  available: boolean;
  offline: boolean;
  firstTime: boolean;
  busy: boolean;
  watch: (at?: number) => void;
}

export function replayId(m: MatchRecord): number | undefined {
  const id = m.gameId ?? Number(/^lcu-(\d+)$/.exec(m.id)?.[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function useReplay(record: MatchRecord, demo = false): Replay {
  const id = demo ? undefined : replayId(record);
  const [info, setInfo] = useState<ReplayInfo | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setInfo(null);
    if (!id) return;
    let alive = true;
    replayState(id)
      .then((found) => alive && setInfo(found))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);
  const watch = (at?: number) => {
    if (!id || busy) return;
    setBusy(true);
    const from = at === undefined ? undefined : Math.max(0, at - LEAD);
    toast(from === undefined ? t("Opening the replay") : tf("Opening the replay. It jumps to {time} once League has loaded it.", { time: clock(from) }), "info");
    watchReplay(id, from)
      .then(() => setInfo((i) => i && { ...i, controls: true }))
      .catch((e: unknown) => toast(te(e instanceof Error ? e.message : String(e)), "warn"))
      .finally(() => setBusy(false));
  };
  return { available: info?.status === "ready" || info?.status === "download", offline: info?.status === "offline", firstTime: info?.controls === false, busy, watch };
}

export function ReplayButton({ replay, at, label, name }: { replay: Replay; at?: number; label: string; name?: string }) {
  return (
    <button type="button" className="btn btn-sm" disabled={replay.busy} aria-label={name} onClick={() => replay.watch(at)}>
      <Icon name="play" size={14} />
      {t(label)}
    </button>
  );
}

export function ReplayNote({ replay }: { replay: Replay }) {
  if (replay.offline) return <p className="row-note">{t("Open League to watch these moments in the replay.")}</p>;
  if (replay.available && replay.firstTime) return <p className="row-note">{t("The first time, this turns on League's own replay controls in its settings file.")}</p>;
  return null;
}
