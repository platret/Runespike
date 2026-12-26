import { existsSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Callout } from "../engine/callouts";
import type { ObjectiveId } from "../engine/objectives";
import { LANGUAGES } from "../i18n";
import { clipOf } from "./voice";

const OBJECTIVES: ObjectiveId[] = ["dragon", "elder", "grubs", "herald", "baron"];
const EVERY: Callout[] = [
  ...OBJECTIVES.flatMap((id) => [60, 50, 40].map((seconds): Callout => ({ k: "objective", id, seconds }))),
  { k: "lane-dead" },
  { k: "lane-back" },
  { k: "buy" },
];

describe("recorded callouts", () => {
  it.each(LANGUAGES.map((l) => l.value))("has a recording of every line in %s, and nothing else", (lang) => {
    const folder = `public/voice/${lang}`;
    for (const c of EVERY) {
      const file = `${folder}/${clipOf(c)}.mp3`;
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(4000);
    }
    expect(readdirSync(folder)).toHaveLength(EVERY.length);
  });
});
