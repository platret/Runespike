// UI translations. English text is the key: t("Build order") → "Orden de compra" in Spanish.
// Shared components (Card titles, Toggle labels, Segmented options, Empty states, the sidebar,
// Settings tabs, hover tips) call t() themselves, so most of the interface follows the language
// without touching every view. Missing entries fall back to English. Champion / item / augment
// names stay as Riot publishes them in English.
import { useEffect, useState, type ReactNode } from "react";

export type Lang = "en" | "es" | "pt";
export const LANGUAGES: Array<{ value: Lang; label: string }> = [
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
  { value: "pt", label: "Português (BR)" },
];

export type Words = Record<string, string>;
export type Part = "engine" | "overlay" | "app";
const ALL_PARTS: readonly Part[] = ["engine", "overlay", "app"];
export const OVERLAY_PARTS: readonly Part[] = ["engine", "overlay"];

const FILES: Partial<Record<Lang, Record<Part, () => Promise<{ default: Words }>>>> = {
  es: { engine: () => import("./lang/es/engine"), overlay: () => import("./lang/es/overlay"), app: () => import("./lang/es/app") },
  pt: { engine: () => import("./lang/pt/engine"), overlay: () => import("./lang/pt/overlay"), app: () => import("./lang/pt/app") },
};

const words: Partial<Record<Lang, Words>> = {};
const engineWords: Partial<Record<Lang, Words>> = {};
const loading: Partial<Record<Lang, Promise<void>>> = {};

export function loadLanguage(lang: Lang, parts: readonly Part[] = ALL_PARTS): Promise<void> {
  const files = FILES[lang];
  if (!files) return Promise.resolve();
  return (loading[lang] ??= Promise.all(parts.map((p) => files[p]())).then(
    (loaded) => {
      words[lang] = Object.assign({}, ...loaded.map((m) => m.default));
      engineWords[lang] = loaded[parts.indexOf("engine")]?.default;
    },
    () => {
      delete loading[lang];
    },
  ));
}

let current: Lang = "en";
export const setLanguage = (l: Lang) => {
  current = LANGUAGES.some((x) => x.value === l) ? l : "en";
};
export const getLanguage = () => current;
export const getEngineWords = (): Words => engineWords[current] ?? {};

export function useLanguage(wanted: Lang, parts: readonly Part[] = ALL_PARTS): Lang {
  const [lang, show] = useState(getLanguage);
  useEffect(() => {
    let latest = true;
    void loadLanguage(wanted, parts).then(() => {
      if (latest) show(wanted);
    });
    return () => {
      latest = false;
    };
  }, [wanted, parts]);
  setLanguage(lang);
  return lang;
}

/**
 * Translate an English UI string (unchanged when there's no translation). A key can carry a
 * context after "||" when one English word needs different translations: t("Start||skill order")
 * reads "Start" in English and has its own entry ("Empieza") apart from t("Start"). Without an
 * entry of its own, a context key falls back to the plain key's translation.
 */
export function t(s: string): string {
  const own = words[current]?.[s];
  if (own !== undefined) return own;
  const ctx = s.indexOf("||");
  return ctx > 0 ? t(s.slice(0, ctx)) : s;
}
/** t() with {placeholders}: tf("Imported {n} past games", { n: 3 }). */
export function tf(s: string, vars: Record<string, string | number>): string {
  return t(s).replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
/** t() for ReactNode props that are often plain strings. */
export function tn(n: ReactNode): ReactNode {
  return typeof n === "string" ? t(n) : n;
}
