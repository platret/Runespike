import { readdirSync, readFileSync, statSync } from "node:fs";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { getLanguage, loadLanguage, setLanguage, t, tf, type Part, type Words } from "./i18n";
import { te } from "./i18nText";
import esApp from "./lang/es/app";
import esEngine from "./lang/es/engine";
import esOverlay from "./lang/es/overlay";
import ptApp from "./lang/pt/app";
import ptEngine from "./lang/pt/engine";
import ptOverlay from "./lang/pt/overlay";

const ES: Record<Part, Words> = { engine: esEngine, overlay: esOverlay, app: esApp };
const PT: Record<Part, Words> = { engine: ptEngine, overlay: ptOverlay, app: ptApp };
const PARTS = Object.keys(ES) as Part[];
const TRANSLATORS = new Set(["t", "tf", "tn", "te"]);
const OVERLAY_FILES = ["src/views/Layer.tsx", "src/views/layerParts.tsx", "src/views/LoadingTags.tsx", "src/views/LayoutEditor.tsx", "src/views/MiniHud.tsx", "src/views/PicksPanel.tsx", "src/views/ObjectiveTimers.tsx", "src/views/ScoreboardGold.tsx", "src/ui/keyLabel.ts"];

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });

function translated(path: string): string[] {
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = new Set<string>();
  const out: string[] = [];
  const collect = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node)) out.push(node.text);
    else if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(collect);
    else if (ts.isParenthesizedExpression(node)) collect(node.expression);
    else if (ts.isBinaryExpression(node) && ["??", "||"].includes(node.operatorToken.getText())) [node.left, node.right].forEach(collect);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && /i18n(Text)?$/.test((node.moduleSpecifier as ts.StringLiteral).text)) {
      const bindings = node.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) for (const e of bindings.elements) if (TRANSLATORS.has((e.propertyName ?? e.name).text)) names.add(e.name.text);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text) && node.arguments[0]) collect(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out.filter((s) => /[A-Za-z]{2}/.test(s.replace(/\{\w+\}/g, "")));
}

const holes = (s: string) => (s.match(/\{\*?\w+\}/g) ?? []).map((h) => h.replace("*", "")).sort();
const known = (dicts: Words[], s: string) => dicts.some((d) => s in d || s.split("||")[0]! in d);

describe("dictionaries", () => {
  it("have the same strings in Spanish and Portuguese", () => {
    for (const p of PARTS) expect(Object.keys(PT[p]), p).toEqual(Object.keys(ES[p]));
  });

  it("list every string once", () => {
    const keys = PARTS.flatMap((p) => Object.keys(ES[p]));
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  it("keep the placeholders", () => {
    for (const dict of [ES, PT])
      for (const p of PARTS) for (const [en, own] of Object.entries(dict[p])) expect(holes(own).every((h) => holes(en).includes(h)), `${en} -> ${own}`).toBe(true);
  });

  it("cover every string the app translates", () => {
    const missing = sources("src").flatMap((f) => translated(f).filter((s) => !known(Object.values(ES), s)).map((s) => `${f}: ${s}`));
    expect(missing).toEqual([]);
  });

  it("give the overlay all of its own strings", () => {
    const missing = OVERLAY_FILES.flatMap((f) => translated(f).filter((s) => !known([esOverlay, esEngine], s)));
    expect(missing).toEqual([]);
  });
});

describe("loading a language", () => {
  afterEach(() => setLanguage("en"));

  it("shows English until the words are there", async () => {
    setLanguage("es");
    expect(t("Settings")).toBe("Settings");
    await loadLanguage("es");
    expect(t("Settings")).toBe("Ajustes");
    expect(tf("{n} games", { n: 3 })).toBe("3 partidas");
  });

  it("switches back and forth", async () => {
    await loadLanguage("es");
    await loadLanguage("pt");
    setLanguage("pt");
    expect(te("Default for your champion type")).toBe(ptEngine["Default for your champion type"]);
    setLanguage("es");
    expect(te("Default for your champion type")).toBe(esEngine["Default for your champion type"]);
    setLanguage("en");
    expect(te("Default for your champion type")).toBe("Default for your champion type");
  });

  it("writes long game counts with a thousands separator", async () => {
    expect(te("OP.GG most played build · 53.1% over 1258 games")).toBe("OP.GG most played build · 53.1% over 1,258 games");
    await loadLanguage("es");
    setLanguage("es");
    expect(te("OP.GG most played build · 53.1% over 1258 games")).toBe("Build más jugada (OP.GG) · 53.1% en 1,258 partidas");
  });

  it("falls back to English for an unknown language", async () => {
    await loadLanguage("xx" as never);
    setLanguage("xx" as never);
    expect(getLanguage()).toBe("en");
  });
});
