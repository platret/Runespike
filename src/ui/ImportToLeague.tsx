// "Import to League" — opt-in: writes the recommended rune page + item set into the League
// *client* (never the game). Off by default; enabled in Settings → General → League client.

import { useEffect, useState } from "react";
import { actions, importInputFrom, useApp, useDerived } from "../app/store";
import { lcuStatus } from "../bridge";
import { t as tx } from "../i18n";
import { Spinner } from "./controls";
import { Tip } from "./Tip";
import { openSettingsSection } from "../views/settingsUi";

/** Whether the League client is reachable (polled every 10 s while mounted; cheap on the backend). */
export function useLeagueClientConnected(): boolean {
  const [connected, setConnected] = useState(false);
  const inChampSelect = useApp((s) => !!s.champSelect);
  const phase = useApp((s) => s.clientInfo?.phase);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const check = () => {
      void lcuStatus()
        .then((st) => alive && setConnected(!!st?.connected))
        .catch(() => alive && setConnected(false));
    };
    const sync = () => {
      clearInterval(timer);
      if (document.hidden) return;
      check();
      timer = setInterval(check, 10_000);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [inChampSelect, phase]);
  return connected || inChampSelect;
}

export function ImportToLeagueButton() {
  const d = useDerived();
  const li = useApp((s) => s.settings.leagueImport);
  const connected = useLeagueClientConnected();
  const [busy, setBusy] = useState(false);
  const enabled = li.runes || li.itemSets;
  const runes = li.runes && d.gameMode !== "arena";
  const label = runes && li.itemSets ? "Import runes and items" : runes ? "Import runes" : enabled ? "Import items" : connected ? "Turn on import" : "Import runes and items";

  const tip = !connected
    ? tx("Open the League client first. Runespike then writes a rune page and an item set to the client, never to the game.")
    : !enabled
      ? tx("Import is off. This opens the setting that turns it on.")
      : tx("Writes this build into the League client. Only rune pages and item sets named “Runespike:” are replaced.");

  const onClick = async () => {
    if (!enabled) {
      openSettingsSection("client");
      actions.setTab("settings");
      return;
    }
    setBusy(true);
    try {
      await actions.importToLeague(importInputFrom(d));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Tip content={tip}>
      <button type="button" className={`btn ${connected ? "btn-primary" : ""}`} disabled={!connected || busy} aria-disabled={!connected || busy} onClick={() => void onClick()} data-testid="import-league">
        {busy && <Spinner size={14} />}
        {tx(busy ? "Importing…" : label)}
      </button>
    </Tip>
  );
}
