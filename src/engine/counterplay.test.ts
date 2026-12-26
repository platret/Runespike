import { describe, expect, it } from "vitest";
import { riftData } from "../dev/riftData";
import { counterCard, counterCards, type SpellBook } from "./counterplay";

const champion = (id: string) => {
  const found = riftData().championsById.get(id);
  if (!found) throw new Error(`No champion called ${id}`);
  return found;
};
const card = (me: string | undefined, enemy: string, book?: SpellBook) => counterCard(me ? champion(me) : undefined, champion(enemy), book)!;
const answers = (me: string | undefined, enemy: string) => card(me, enemy).dodge.map((d) => [d.ability.key, d.answer?.ability.key]);

describe("counter card", () => {
  it("tells Garen what to dodge against Darius and what to use for it", () => {
    const c = card("Garen", "Darius");
    expect(c.enemy).toMatchObject({ id: "Darius", name: "Darius" });
    expect(c.me?.id).toBe("Garen");
    expect(answers("Garen", "Darius")).toEqual([["Q", "Q"], ["E", "W"]]);
    expect(c.wait.ability.key).toBe("E");
    for (const text of [...c.dodge.flatMap((d) => [d.text, d.answer?.text]), c.wait.text, c.tip]) expect(text).toBeTruthy();
  });

  it("answers the Blitzcrank hook with Vayne's tumble", () => {
    const hook = card("Vayne", "Blitzcrank").dodge.find((d) => d.ability.key === "Q");
    expect(hook).toMatchObject({ threat: "s", answer: { ability: { key: "Q" } } });
  });

  it("leaves out answers and edges without an own champion", () => {
    const c = card(undefined, "Darius");
    expect(answers(undefined, "Darius")).toEqual([["Q", undefined], ["E", undefined]]);
    expect([c.me, c.early, c.late]).toEqual([undefined, undefined, undefined]);
  });

  it("never suggests the same ability twice", () => {
    for (const me of ["Ezreal", "Vayne", "Garen"])
      for (const enemy of riftData().championsById.keys()) {
        const keys = (counterCard(champion(me), champion(enemy))?.dodge ?? []).flatMap((d) => d.answer?.ability.key ?? []);
        expect(new Set(keys).size, `${me} against ${enemy}`).toBe(keys.length);
      }
  });

  it("is empty for a champion it doesn't know", () => {
    const stranger = { ...champion("Darius"), id: "BrandNew" };
    expect(counterCard(champion("Garen"), stranger)).toBeUndefined();
    expect(counterCards(champion("Garen"), [stranger, champion("Darius")]).map((c) => c.enemy.id)).toEqual(["Darius"]);
  });

  it("says who is stronger early and late", () => {
    expect(card("Kayle", "Draven")).toMatchObject({ early: "them", late: "you" });
    expect(card("Draven", "Kayle")).toMatchObject({ early: "you", late: "them" });
    const mirror = card("Garen", "Garen");
    expect([mirror.early, mirror.late]).toEqual([undefined, undefined]);
  });
});

describe("counter cards for a team", () => {
  const enemies = ["Ahri", "Blitzcrank", "Darius"].map(champion);

  it("puts the lane opponent first and keeps the rest in order", () => {
    expect(counterCards(champion("Garen"), enemies, "Darius").map((c) => c.enemy.id)).toEqual(["Darius", "Ahri", "Blitzcrank"]);
    expect(counterCards(champion("Garen"), enemies).map((c) => c.enemy.id)).toEqual(["Ahri", "Blitzcrank", "Darius"]);
  });
});

describe("ability details", () => {
  const spell = (key: "Q" | "W" | "E", name: string, cooldown?: string) => ({ key, name, icon: `${name}.png`, description: "", ...(cooldown ? { cooldown } : {}) });
  const wait = (cooldown?: string) => card("Garen", "Darius", { Darius: [spell("E", "Apprehend", cooldown)] }).wait.ability;

  it("adds names and icons for both champions", () => {
    const [first, second] = card("Garen", "Darius", { Darius: [spell("Q", "Decimate")], Garen: [spell("W", "Courage")] }).dodge;
    expect(first?.ability).toEqual({ key: "Q", name: "Decimate", icon: "Decimate.png" });
    expect(first?.answer?.ability).toEqual({ key: "Q" });
    expect(second?.ability).toEqual({ key: "E" });
    expect(second?.answer?.ability).toEqual({ key: "W", name: "Courage", icon: "Courage.png" });
  });

  it("shows no cooldown for abilities with charges", () => {
    const book = { Darius: [{ ...spell("E", "Apprehend", "3"), detail: { maxammo: "2" } }] } as unknown as SpellBook;
    expect(card("Garen", "Darius", book).wait.ability).toEqual({ key: "E", name: "Apprehend", icon: "Apprehend.png" });
  });

  it("shortens the cooldown to first and last rank", () => {
    expect(wait("120/100/80").cooldown).toBe("120–80");
    expect(wait("7").cooldown).toBe("7");
    expect(wait("7/7/7").cooldown).toBe("7");
    expect(wait("0")).toEqual({ key: "E", name: "Apprehend", icon: "Apprehend.png" });
    expect(wait()).toEqual({ key: "E", name: "Apprehend", icon: "Apprehend.png" });
  });
});
