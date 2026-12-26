import { useMemo } from "react";
import { useApp } from "../app/store";
import { t } from "../i18n";
import { HudCard } from "./MiniHud";
import { sampleHudModel } from "./hudModel";
import { hudOf } from "./hudSettings";
import "./layer.css";

export default function OverlaySample() {
  const data = useApp((s) => s.data);
  const hud = hudOf(useApp((s) => s.settings));
  const model = useMemo(() => sampleHudModel(data, hud.bench), [data, hud.bench]);
  return (
    <div className="play-sample nl-tokens" role="img" aria-label={t("Sample of the overlay")}>
      <HudCard hud={{ ...hud, scale: 1, collapsed: false, showHint: false }} model={model} inline />
    </div>
  );
}
