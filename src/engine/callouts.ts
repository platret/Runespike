import type { LaneCoach } from "./laneCoach";
import { objectives, type ObjectiveId } from "./objectives";
import type { GameSnapshot } from "./types";

export interface VoiceSettings {
  on: boolean;
  volume: number;
  objectives: boolean;
  lane: boolean;
  gold: boolean;
}

export type Callout =
  | { k: "objective"; id: ObjectiveId; seconds: number }
  | { k: "lane-dead" }
  | { k: "lane-back" }
  | { k: "buy" };

export interface CalloutMemory {
  time: number;
  last: number;
  said: string[];
}

export interface CalloutInput {
  coach?: Pick<LaneCoach, "status" | "who" | "push" | "until"> | null;
  item?: string;
}

export const VOICE_DEFAULTS: VoiceSettings = { on: false, volume: 0.8, objectives: true, lane: true, gold: true };
export const NOTHING_SAID: CalloutMemory = { time: 0, last: -Infinity, said: [] };

const PAUSE = 8;
const AHEAD = 60;
const STALE = 40;
const STRONG_PUSH = 75;
const REMEMBER = 60;

export function normalizeVoice(raw: unknown): VoiceSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof VoiceSettings, unknown>>;
  const flag = (k: "on" | "objectives" | "lane" | "gold") => (typeof r[k] === "boolean" ? r[k] : VOICE_DEFAULTS[k]);
  const volume = typeof r.volume === "number" && Number.isFinite(r.volume) ? Math.min(1, Math.max(0.1, r.volume)) : VOICE_DEFAULTS.volume;
  return { on: flag("on"), volume, objectives: flag("objectives"), lane: flag("lane"), gold: flag("gold") };
}

export function nextCallout(memory: CalloutMemory, snap: GameSnapshot, voice: VoiceSettings, { coach, item }: CalloutInput): { memory: CalloutMemory; say?: Callout } {
  const now = snap.gameTime;
  const known = now < memory.time - PAUSE ? NOTHING_SAID : memory;
  const quiet = { memory: { ...known, time: now } };
  if (!voice.on || snap.loading || snap.ended || now - known.last < PAUSE) return quiet;

  const options: Array<[key: string, say: Callout]> = [];
  if (voice.objectives)
    for (const { id, at, up } of objectives(snap)?.timers ?? []) {
      const left = at - now;
      if (!up && left <= AHEAD && left > STALE) options.push([`${id}@${Math.round(at)}`, { k: "objective", id, seconds: Math.round(left / 10) * 10 }]);
    }
  if (voice.lane && coach?.until !== undefined) {
    const death = `${coach.who.name}@${coach.until}`;
    if (coach.status === "dead" && coach.push >= STRONG_PUSH) options.push([`dead:${death}`, { k: "lane-dead" }]);
    if (coach.status === "returning" && known.said.includes(`dead:${death}`) && now <= coach.until) options.push([`back:${death}`, { k: "lane-back" }]);
  }
  if (voice.gold && item) options.push([`buy:${item}`, { k: "buy" }]);

  const [key, say] = options.find(([k]) => !known.said.includes(k)) ?? [];
  return key ? { memory: { time: now, last: now, said: [...known.said, key].slice(-REMEMBER) }, say } : quiet;
}
