import { getAutostart, getCampTimers, setAutostart, setCampTimers } from "../bridge";
import { actions, type Settings } from "./store";

export interface SetupChoices {
  autostart: boolean;
  openWithLeague: boolean;
  autoUpdate: boolean;
  overlay: boolean;
  matchWindow: boolean;
  runesAndItems: boolean;
  campTimers: boolean;
}

const RECOMMENDED: SetupChoices = { autostart: true, openWithLeague: true, autoUpdate: true, overlay: true, matchWindow: true, runesAndItems: true, campTimers: true };

export const importsByItself = ({ auto, runes, itemSets }: Settings["leagueImport"]) => auto && (runes || itemSets);

export const importChoice = (on: boolean, { runes, itemSets }: Settings["leagueImport"]): Settings["leagueImport"] => (on ? { runes: true, itemSets: true, auto: true } : { runes, itemSets, auto: false });

export async function currentChoices(s: Settings): Promise<SetupChoices> {
  if (!s.setupDone) return RECOMMENDED;
  const [autostart, campTimers] = await Promise.all([getAutostart().catch(() => null), getCampTimers().catch(() => null)]);
  return {
    autostart: !!autostart,
    openWithLeague: s.openWithLeague,
    autoUpdate: s.autoUpdate,
    overlay: s.hudEnabled,
    matchWindow: s.matchWindow,
    runesAndItems: importsByItself(s.leagueImport),
    campTimers: !!campTimers,
  };
}

export async function applyChoices(c: SetupChoices, s: Settings): Promise<void> {
  await actions.updateSettings({
    openWithLeague: c.openWithLeague,
    autoUpdate: c.autoUpdate,
    hudEnabled: c.overlay,
    matchWindow: c.matchWindow,
    leagueImport: importsByItself(s.leagueImport) === c.runesAndItems ? s.leagueImport : importChoice(c.runesAndItems, s.leagueImport),
    setupDone: true,
  });
  await Promise.allSettled([setAutostart(c.autostart), getCampTimers().then((now) => (!!now === c.campTimers ? true : setCampTimers(c.campTimers)))]);
}
