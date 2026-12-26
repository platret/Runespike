import { useEffect, useState } from "react";
import { getCampTimers, setCampTimers } from "../bridge";
import { t } from "../i18n";
import { ToggleRow } from "../views/settingsUi";
import { toast } from "./Toasts";

export function useCampTimers() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    getCampTimers()
      .then((v) => alive && setOn(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const change = (next: boolean) => {
    const before = on;
    setOn(next);
    setCampTimers(next)
      .then((done) => !done && toast(t("League isn't open. This is set the next time it starts."), "info"))
      .catch(() => {
        setOn(before);
        toast(t("Couldn't change League's setting"), "warn");
      });
  };
  return [!!on, change] as const;
}

export function CampTimersRow() {
  const [on, change] = useCampTimers();
  return <ToggleRow checked={on} onChange={change} title="Camp timers on the minimap" hint="Turns on League's own timer for every jungle camp, Dragon and Baron." />;
}
