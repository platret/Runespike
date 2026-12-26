import { useEffect, useState } from "react";
import { actions, useApp } from "../app/store";
import { t } from "../i18n";
import { Icon } from "./icons";

let hidden = false;

export function FullscreenNotice() {
  const on = useApp((s) => s.fullscreenExclusive);
  const off = useApp((s) => s.settings.fullscreenNoticeOff);
  const [, rerender] = useState(0);

  useEffect(() => {
    if (!on) hidden = false;
  }, [on]);

  if (!on || off || hidden) return null;
  return (
    <div className="note" role="alert" data-testid="fullscreen-notice">
      <Icon name="warning" size={16} />
      <span className="note-text">
        <strong>{t("League is in fullscreen, so the overlay can't show.")}</strong>
        <span>{t("In League, press Esc and set Video > Window Mode to Borderless.")}</span>
      </span>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => void actions.updateSettings({ fullscreenNoticeOff: true })}>
        {t("Don't show again")}
      </button>
      <button
        type="button"
        className="icon-btn icon-btn-sm"
        onClick={() => {
          hidden = true;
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
