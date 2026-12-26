import { actions, useApp } from "../app/store";
import { t } from "../i18n";
import { Icon } from "./icons";

export function OfflineNote() {
  const offline = useApp((s) => s.net === "offline");
  const webOn = useApp((s) => s.settings.webStats);
  if (!offline) return null;
  return (
    <div className="note offline-note" role="status">
      <Icon name="power" size={16} />
      <span className="note-text">
        <strong>{t("You're offline")}</strong>
        <span>{t(webOn ? "Showing saved data where there is some. Live stats come back once you're online." : "Builds, guides and your games still work from saved data.")}</span>
      </span>
      <button type="button" className="btn btn-sm" onClick={() => actions.retryNetwork()}>
        {t("Try again")}
      </button>
    </div>
  );
}
