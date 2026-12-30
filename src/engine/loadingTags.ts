// Scouting tags for the loading screen: what the HUD layer draws in the gap between the two rows
// of player cards. The main window (which scouts the players) builds this and sends it to the HUD.
import type { GameSnapshot, PlayerState } from "./types";
import { loadingScoutTags, type PlayerProfile } from "./sources/opggProfile";
import type { LoadingPlayerTags } from "../views/loadingTagSpot";

export { loadingTagSpot, CARD_WIDTH, type LoadingTag, type LoadingPlayerTags } from "../views/loadingTagSpot";

const LANES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
const MIDDLE = 2;
const idOf = (p: PlayerState) => p.champion?.id ?? p.championName;
const bySlot = (team: PlayerState[]) => [...team].sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));

function byLane(team: PlayerState[]): PlayerState[] {
  const lanes = LANES.map((lane) => team.filter((p) => p.position === lane));
  return lanes.every((l) => l.length === 1) ? lanes.flat() : bySlot(team);
}

function aroundMe(team: PlayerState[], me: PlayerState, teamOrder: string[]): PlayerState[] {
  const known = teamOrder.length === team.length && team.every((p) => teamOrder.filter((id) => id === idOf(p)).length === 1);
  const rank = (p: PlayerState) => (known ? teamOrder.indexOf(idOf(p)) : (p.slot ?? 0));
  const row = team.filter((p) => p !== me).sort((a, b) => rank(a) - rank(b));
  row.splice(MIDDLE, 0, me);
  return row;
}

/**
 * The loading screen's tags, or [] when there's nothing to draw: not on the loading screen, not a
 * 5v5 layout (Arena lays its cards out differently), it isn't known yet who you are, or no scouted
 * profile has a tag. Summoner's Rift lines both teams up by lane; in ARAM your card is the middle
 * one, with your teammates in champ select's order (`teamOrder`) around it.
 */
export function loadingTags(game: GameSnapshot | null | undefined, profiles: Record<string, PlayerProfile | string>, teamOrder: string[] = []): LoadingPlayerTags[] {
  if (!game?.loading || game.meUnknown || game.gameMode === "CHERRY") return [];
  const players: PlayerState[] = [game.me, ...game.allies, ...game.enemies];
  const teams = (["ORDER", "CHAOS"] as const).map((side) => players.filter((p) => p.team === side));
  if (teams.some((t) => t.length !== 5)) return [];
  const rift = game.gameMode === "CLASSIC" || game.gameMode === "SWIFTPLAY";
  const queue = rift ? "SOLORANKED" : game.gameMode;
  return teams.flatMap((team, i) => {
    const cards = rift ? byLane(team) : team.includes(game.me) ? aroundMe(team, game.me, teamOrder) : bySlot(team);
    return cards.flatMap((p, col): LoadingPlayerTags[] => {
      const profile = p.riotId ? profiles[p.riotId] : undefined;
      if (typeof profile !== "object") return [];
      const tags = loadingScoutTags(profile, p.champion, queue, { position: p.position }).map(({ label, tone }) => ({ label, tone }));
      return tags.length ? [{ row: i ? "bottom" : "top", col, champion: p.champion?.name ?? p.championName, tags }] : [];
    });
  });
}
