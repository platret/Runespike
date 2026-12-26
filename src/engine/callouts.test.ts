import { describe, expect, it } from "vitest";
import { riftData } from "../dev/riftData";
import { scenarioPayload } from "../dev/scenarios";
import { NOTHING_SAID, VOICE_DEFAULTS, nextCallout, normalizeVoice, type Callout, type CalloutInput, type CalloutMemory, type VoiceSettings } from "./callouts";
import { parseLiveGame, type AllGameDataRaw } from "./live";

const at = (time: number) => {
  const raw = structuredClone(scenarioPayload("even")) as AllGameDataRaw;
  raw.gameData!.gameTime = time;
  return parseLiveGame(raw, riftData())!;
};
const ON: VoiceSettings = { ...VOICE_DEFAULTS, on: true };

function play(steps: Array<[number, CalloutInput?]>, voice = ON) {
  let memory: CalloutMemory = NOTHING_SAID;
  const said: Array<[number, Callout]> = [];
  for (const [time, input = {}] of steps) {
    const r = nextCallout(memory, at(time), voice, input);
    memory = r.memory;
    if (r.say) said.push([time, r.say]);
  }
  return said;
}

const dead = { status: "dead" as const, who: { name: "Draven", icon: "" }, push: 85, until: 400 };

describe("voice callouts", () => {
  it("are off until you turn them on", () => {
    expect(VOICE_DEFAULTS.on).toBe(false);
    expect(play([[245], [250, { item: "Infinity Edge" }]], VOICE_DEFAULTS)).toEqual([]);
  });

  it("announce an objective once, a minute ahead", () => {
    expect(play([[230], [241], [250], [259], [290]])).toEqual([[241, { k: "objective", id: "dragon", seconds: 60 }]]);
    expect(play([[285], [290]])).toEqual([]);
  });

  it("say when your lane opponent dies and when to be careful again", () => {
    expect(play([[360, { coach: dead }], [370, { coach: dead }], [390, { coach: { ...dead, status: "returning", push: 30 } }]])).toEqual([
      [360, { k: "lane-dead" }],
      [390, { k: "lane-back" }],
    ]);
    expect(play([[360, { coach: { ...dead, push: 60 } }], [390, { coach: { ...dead, status: "returning", push: 30 } }]])).toEqual([]);
  });

  it("mention an item once, and never talk over themselves", () => {
    const item = "Infinity Edge";
    expect(play([[360, { coach: dead, item }], [362, { coach: dead, item }], [369, { coach: dead, item }], [380, { item }]])).toEqual([
      [360, { k: "lane-dead" }],
      [369, { k: "buy" }],
    ]);
  });

  it("start over in a new game", () => {
    expect(play([[700, { item: "Infinity Edge" }], [400, { item: "Infinity Edge" }]])).toHaveLength(2);
  });

  it("each kind has its own switch", () => {
    expect(play([[245, { coach: dead, item: "Infinity Edge" }]], { ...ON, objectives: false, lane: false })[0]![1].k).toBe("buy");
    expect(play([[245, { coach: dead, item: "Infinity Edge" }]], { ...ON, objectives: false, lane: false, gold: false })).toEqual([]);
  });

  it("reads broken settings safely", () => {
    expect(normalizeVoice(null)).toEqual(VOICE_DEFAULTS);
    expect(normalizeVoice({ on: "yes", volume: 9, lane: false })).toEqual({ ...VOICE_DEFAULTS, volume: 1, lane: false });
  });
});
