import { useState } from "react";
import { validDiscordAppId } from "../app/discordStatus";
import { getState, useApp, type Settings } from "../app/store";
import { t } from "../i18n";
import { update } from "./overlaySettings";
import { Row, ToggleRow } from "./settingsUi";

const patch = (discord: Partial<Settings["discord"]>) => update({ discord: { ...getState().settings.discord, ...discord } });

function DiscordIdRow({ appId }: { appId: string }) {
  const [id, setId] = useState(appId);
  return (
    <Row
      title="Discord application ID"
      hint={id && !validDiscordAppId(id) ? <span className="sg-warn">{t("That doesn't look like an application ID (15 to 22 digits).")}</span> : "Free: make an application at discord.com/developers and copy its ID"}
      tip="One-time setup: open discord.com/developers/applications, click New Application, name it “Runespike”, then copy its Application ID here. Runespike only talks to the Discord app on this PC."
      stack
      sub
    >
      <input
        className="input"
        value={id}
        onChange={(e) => setId(e.target.value)}
        onBlur={() => patch({ appId: id.trim() })}
        placeholder={`${t("e.g.")} 1234567890123456789`}
        aria-label={t("Discord application ID")}
        inputMode="numeric"
        spellCheck={false}
      />
    </Row>
  );
}

export function DiscordRows() {
  const { enabled, appId } = useApp((s) => s.settings.discord);
  return (
    <>
      <ToggleRow
        checked={enabled}
        onChange={(on) => patch({ enabled: on })}
        title="Discord status"
        hint={enabled && !validDiscordAppId(appId) ? <span className="sg-warn">{t("Needs your Discord application ID below.")}</span> : "Shows your champion and mode on your Discord profile."}
      />
      {enabled && <DiscordIdRow appId={appId} />}
    </>
  );
}
