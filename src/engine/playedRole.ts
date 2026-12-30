import { gameCsPerMin } from "./farm";
import type { Role } from "./pickTypes";
import { roleOf } from "./riftBaseline";
import type { Champion, MatchRecord } from "./types";

const JUNGLE_MONSTERS = 2;
const HARDLY_FARMS = 1.8;
const LANE_CS = 3;
const SUPPORT_VISION = 1.2;

export function playedRole(m: MatchRecord, champion?: Champion, told?: Role): Role {
  const aMinute = (n: number | undefined) => (n === undefined || m.durationSec <= 0 ? undefined : n / (m.durationSec / 60));
  const minions = aMinute(m.stats?.totalMinionsKilled);
  const monsters = aMinute(m.stats?.neutralMinionsKilled);
  if (minions !== undefined && monsters !== undefined && monsters >= JUNGLE_MONSTERS && monsters > minions) return "jungle";
  const cs = gameCsPerMin(m) ?? (minions === undefined ? undefined : minions + (monsters ?? 0));
  const vision = aMinute(m.stats?.visionScore) ?? 0;
  if (cs !== undefined && (cs < HARDLY_FARMS || (cs < LANE_CS && vision >= SUPPORT_VISION))) return "support";
  const farmed = cs !== undefined && cs >= LANE_CS;
  return [told, roleOf(undefined, champion)].find((r) => r && !(farmed && r === "support")) ?? "mid";
}
