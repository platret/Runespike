import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { MODE_LABEL, useApp } from "../app/store";
import { matchMode } from "../engine/mode";
import { matchAwards } from "../engine/profile";
import type { MatchRecord } from "../engine/types";
import { t as tx } from "../i18n";
import { GameIcon } from "../ui/GameIcon";
import { GoalCheck } from "../ui/NextGoal";
import { clock } from "../ui/format";
import { Icon } from "../ui/icons";
import { useDialogFocus } from "../ui/useDialogFocus";
import { BuildSection, ShareMenu, useReview } from "./gameReview";
import { Awards, GameFigures, champName, modeLabel, resultWord } from "./profileParts";
import { ReportCard } from "./ReportCard";
import "./postgame.css";

const SPLASH = "https://ddragon.leagueoflegends.com/cdn/img/champion/centered";

export function PostGameSummary({ record, onClose, onOpenHistory }: { record: MatchRecord; onClose: () => void; onOpenHistory: () => void }) {
  const data = useApp((s) => s.data);
  const history = useApp((s) => s.history);
  const demo = useApp((s) => s.demoStage === "postgame");
  const done = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const { build } = useReview(record);
  const awards = useMemo(() => matchAwards(record, history), [record, history]);
  const name = champName(data, record.champion);
  const mode = matchMode(record);
  useDialogFocus(dialog, { initial: done });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || dialog.current?.querySelector("[role=menu]")) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="pg-card" role="dialog" aria-modal="true" aria-labelledby="pg-title">
        <header className="pg-head">
          <img className="pg-splash" src={`${SPLASH}/${record.champion}_0.jpg`} alt="" width={1280} height={720} decoding="async" draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />
          <GameIcon src={data?.championsById.get(record.champion)?.icon} name={name} size={56} round />
          <div className="pg-headline">
            <h2 id="pg-title">{resultWord(record.result === "Win")}</h2>
            <p>
              <strong className="pg-champ">{name}</strong> · {mode ? tx(MODE_LABEL[mode]) : modeLabel(record)} · {clock(record.durationSec)}
            </p>
            <Awards awards={awards} champion={name} />
          </div>
          <button type="button" className="icon-btn pg-close" onClick={onClose} aria-label={tx("Close summary")}>
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="pg-body">
          <GoalCheck record={record} />
          <GameFigures record={record} history={history} data={data} />
          <ReportCard record={record} history={history} data={data} />
          <BuildSection record={record} data={data} build={build} />
        </div>
        <footer className="pg-foot">
          <span className="pg-saved">{demo ? tx("Sample game. It isn't saved to your matches.") : tx("Saved to your match history on this PC.")}</span>
          <ShareMenu record={record} up />
          {!demo && (
            <button type="button" className="btn" onClick={onOpenHistory}>
              {tx("See the whole game")}
            </button>
          )}
          <button ref={done} type="button" className="btn btn-primary" onClick={onClose}>
            {tx("Done")}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
