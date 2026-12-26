import { BUILD, REPO_URL, actions, useApp } from "../app/store";
import { openUrl, restartApp, type UpdateStatus } from "../bridge";
import { t, tf } from "../i18n";
import { Icon } from "./icons";

const SHORT: Record<UpdateStatus["stage"], string> = {
  idle: "Version {version}",
  checking: "Version {version}",
  current: "Up to date · {version}",
  downloading: "Version {version}",
  ready: "{version} is ready",
  manual: "{version} is out",
  failed: "That didn't work, try again",
};

const LABEL: Record<UpdateStatus["stage"], string> = {
  idle: "Check for updates",
  checking: "Checking…",
  current: "Check for updates",
  downloading: "Installing…",
  ready: "Restart now",
  manual: "Download",
  failed: "Check for updates",
};

export function useUpdate() {
  const status = useApp((s) => s.update);
  const stage = status?.stage ?? "idle";
  const run = () => {
    if (stage === "ready") void restartApp();
    else if (stage === "manual") void openUrl(`${REPO_URL}/releases/latest`);
    else void actions.checkForUpdate();
  };
  return { stage, version: status?.version ?? "", label: LABEL[stage], busy: stage === "checking" || stage === "downloading", run };
}

export function UpdateButton() {
  const { stage, version, label, busy, run } = useUpdate();
  const text = tf(SHORT[stage], { version: version || BUILD.version });
  return (
    <button type="button" className="side-update" data-stage={stage} onClick={run} disabled={busy} title={`${t(label)} (${text})`}>
      <Icon name={stage === "manual" ? "external" : "refresh"} size={16} />
      <span className="side-label">
        <strong>{t(label)}</strong>
        <small className="tnum" aria-live="polite">
          {text}
        </small>
      </span>
    </button>
  );
}
