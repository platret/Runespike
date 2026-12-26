import { useApp } from "../app/store";
import { t as tx } from "../i18n";
import { ScoutPanel, type ScoutPlayer } from "./Scout";

export function ChampSelectScout() {
  const cs = useApp((s) => s.champSelect);
  const scout = useApp((s) => s.scout);
  const webOn = useApp((s) => s.settings.webStats);
  if (!cs?.mates?.length || !webOn) return null;
  const players: ScoutPlayer[] = cs.mates.flatMap((m) =>
    m.riotId ? [{ riotId: m.riotId, championId: m.champion?.id, championName: m.champion?.name ?? "", championIcon: (m.champion ?? m.hover)?.icon, team: "ORDER" as const, isMe: m.isMe, position: m.position }] : [],
  );
  if (!players.length) return <p className="draft-aside">{tx("League hides teammate names in this champ select. Scouting starts at the loading screen.")}</p>;
  const pending = players.filter((p) => scout.profiles[p.riotId] === "loading").length;
  const status = !scout.region ? tx("Waiting for the League client to report your region…") : pending ? `${tx("Loading OP.GG profiles…")} ${players.length - pending}/${players.length}` : `OP.GG · ${scout.region.toUpperCase()}`;
  return <ScoutPanel title="Your teammates" players={players} profiles={scout.profiles} region={scout.region} status={status} />;
}
