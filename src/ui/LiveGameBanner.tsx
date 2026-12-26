import { useEffect, useState } from "react";
import { actions, gameHasOwnWindow, useApp } from "../app/store";
import { t } from "../i18n";
import { Icon } from "./icons";

let closedFor: string | null = null;

export function LiveGameBanner() {
  const tab = useApp((s) => s.tab);
  const inGame = useApp((s) => !!s.live && !s.live.ended);
  const inChampSelect = useApp((s) => !!s.champSelect);
  const offer = useApp((s) => !!s.live && (s.offered.length > 0 || s.statCards.length > 0));
  const phase = inChampSelect ? "champselect" : inGame ? "live" : null;
  const elsewhere = useApp(gameHasOwnWindow);
  const [, rerender] = useState(0);

  useEffect(() => {
    if (!phase) closedFor = null;
  }, [phase]);

  const key = offer ? "offer" : phase;
  if (!phase || tab === "live" || tab === "champselect" || closedFor === key || (elsewhere && !offer)) return null;
  return (
    <div className="note note-float live-banner" role="status">
      <Icon name={offer ? "augments" : "play"} size={16} />
      <span className="note-text">
        <strong>{t(offer ? "Augments offered" : phase === "champselect" ? "Champ select is on" : "You're in a game")}</strong>
        <span>{t(offer ? "See them ranked on the Play page." : phase === "champselect" ? "Your best picks are on the Play page." : "Your build is on the Play page.")}</span>
      </span>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => actions.setTab("live")}>
        {t("Go to Play")}
      </button>
      <button
        type="button"
        className="icon-btn icon-btn-sm"
        onClick={() => {
          closedFor = key;
          rerender((n) => n + 1);
        }}
        aria-label={t("Hide")}
        title={t("Hide")}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
