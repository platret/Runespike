import { describe, expect, it } from "vitest";
import { riftData } from "../dev/riftData";
import { ANSWERS, COUNTERS } from "./counterKb";

const KEYS = ["P", "Q", "W", "E", "R"];
const THREATS = ["s", "d", "p", "a", "z"];
const MAX = 110;
const GENDERED = /\b(he|she|him|her|his|hers|himself|herself)\b/i;
const STARTS_LOW = /^([a-z]|[PQWER] |Black Shield |Flay )/;

const counters = Object.entries(COUNTERS);
const answers = Object.entries(ANSWERS).flatMap(([id, list]) => list.map(([key, against, text]) => ({ id, key, against, text })));
const counterTexts = counters.flatMap(([id, c]) => [...c.dodge.map((d) => d[2]), c.wait[1], c.tip].map((text) => ({ id, text })));
const failing = <T extends { id: string }>(rows: T[], ok: (row: T) => boolean) => rows.filter((row) => !ok(row));

describe("counter tips", () => {
  it("cover every champion and nothing else", () => {
    expect(Object.keys(COUNTERS).sort()).toEqual(riftData().champions.map((c) => c.id).sort());
  });

  it("have one or two things to dodge, with real keys and threats", () => {
    for (const [id, { dodge, wait }] of counters) {
      expect([1, 2], id).toContain(dodge.length);
      expect(KEYS, id).toContain(wait[0]);
      for (const [key, threat] of dodge) {
        expect(KEYS, id).toContain(key);
        expect(THREATS, id).toContain(threat);
      }
    }
  });

  it("are short full sentences", () => {
    expect(failing(counterTexts, ({ text }) => text.trim() === text && text.length > 0 && text.length <= MAX && /[.!?]$/.test(text))).toEqual([]);
  });
});

describe("own answers", () => {
  it("belong to known champions and name a real key and threats", () => {
    expect(Object.keys(ANSWERS).filter((id) => !COUNTERS[id])).toEqual([]);
    expect(Object.keys(ANSWERS).filter((id) => !ANSWERS[id]!.length)).toEqual([]);
    expect(failing(answers, ({ key, against }) => KEYS.includes(key) && against.length > 0 && [...against].every((x) => THREATS.includes(x)))).toEqual([]);
  });

  it("read on after a colon", () => {
    expect(failing(answers, ({ text }) => text.trim() === text && text.length <= MAX && STARTS_LOW.test(text) && !/[.,:;!?]$/.test(text))).toEqual([]);
  });
});

it("uses they and them for everyone", () => {
  expect(failing([...counterTexts, ...answers], ({ text }) => !GENDERED.test(text))).toEqual([]);
});
