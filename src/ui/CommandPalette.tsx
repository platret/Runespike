// Ctrl+K command palette: jump to any champion, tab, mode or setting from the keyboard.

import { championMatchScore } from "../engine/championSearch";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MODE_LABEL, THEME_PRESETS, actions, getState, liveTabAvailable, useApp, type ChampSection, type GameModeKind, type Tab, type ThemePreset } from "../app/store";
import { openBuild } from "../views/Home";
import { openSettingsSection, type SettingsSection } from "../views/settingsUi";
import { openShortcuts } from "./Shortcuts";
import { toast } from "./Toasts";
import { norm } from "../engine/text";
import { GameIcon } from "./GameIcon";
import { Icon, type IconName } from "./icons";
import { tf, t as tx } from "../i18n";

interface Command {
  id: string;
  label: string;
  hint?: string;
  group: "Champions" | "Go to" | "Mode" | "Actions" | "Theme";
  icon?: IconName;
  image?: string;
  keywords?: string;
  run: () => void;
}

const OPEN_EVENT = "nextitem:palette";

export function openPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

function openSection(section: ChampSection) {
  const { live, champSelect, demo, explore, recentPicks } = getState();
  if (!live && !champSelect && !demo && !explore.champion && recentPicks[0]) actions.setExploreChampion(recentPicks[0].id);
  actions.setChampSection(section);
}

const TABS: Array<{ tab: Tab; label: string; icon: IconName; keywords?: string; before?: () => void }> = [
  { tab: "live", label: "Current game", icon: "play", keywords: "Live game Champ select Play Players" },
  { tab: "home", label: "Play", icon: "play", keywords: "Play Home" },
  { tab: "build", label: "Champions", icon: "user", keywords: "Champions Build" },
  { tab: "augments", label: "Augments", icon: "augments" },
  { tab: "build", label: "How to play", icon: "book", keywords: "Champions Guide", before: () => openSection("guide") },
  { tab: "champions", label: "Tier list", icon: "tiers", before: () => actions.setChampList("tiers") },
  { tab: "pool", label: "Champion pool", icon: "enemies", keywords: "Your pool Matchups Counters" },
  { tab: "history", label: "Matches", icon: "history", keywords: "Matches Profile History" },
  { tab: "overlays", label: "Overlay", icon: "layers", keywords: "Overlay HUD in-game badges pick bar" },
  { tab: "settings", label: "Settings", icon: "settings" },
];

/** Sections inside pages: Champions, Profile and Settings. */
const CHAMP_SECTIONS: Array<{ id: ChampSection; label: string; icon: IconName }> = [
  { id: "build", label: "Build", icon: "build" },
  { id: "augments", label: "Augments", icon: "augments" },
  { id: "counters", label: "Counters", icon: "enemies" },
];
const PROFILE_TABS: Array<{ id: string; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "pool", label: "Champion pool" },
  { id: "form", label: "Form" },
];
const SETTINGS_SECTIONS: Array<{ id: SettingsSection; label: string; icon: IconName; keywords?: string }> = [
  { id: "general", label: "General", icon: "settings", keywords: "language startup tray streamer game mode updates Discord" },
  { id: "hotkeys", label: "Shortcuts", icon: "keyboard", keywords: "keybind hotkeys" },
  { id: "appearance", label: "Look", icon: "spark", keywords: "appearance theme color scale" },
  { id: "client", label: "League client", icon: "window", keywords: "import runes item sets borderless" },
  { id: "detection", label: "Screen reading", icon: "scan", keywords: "detection ocr scan augments" },
  { id: "data", label: "Data", icon: "history", keywords: "web stats live stats sources backup privacy" },
  { id: "diagnostics", label: "Diagnostics", icon: "shield", keywords: "log problem record sample" },
  { id: "about", label: "About", icon: "info", keywords: "version credits license" },
];

function score(cmd: Command, q: string): number {
  if (!q) return cmd.group === "Champions" ? 0 : 1;
  // Champions: the same guessing as every other champion search ("yas", "mf", typos).
  if (cmd.group === "Champions") {
    const s = championMatchScore(q, { id: cmd.keywords ?? cmd.label, name: cmd.label });
    return s > 0 ? s : -1;
  }
  const label = norm(cmd.label);
  const kw = norm(cmd.keywords ?? "");
  if (label === q) return 100;
  if (label.startsWith(q)) return 80 - label.length * 0.01;
  if (label.includes(q)) return 60;
  if (kw.includes(q)) return 40;
  // subsequence match ("mlph" → malphite)
  let i = 0;
  for (const ch of label) if (ch === q[i]) i++;
  return i === q.length ? 20 : -1;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const champions = useApp((s) => s.data)?.champions ?? [];
  const demo = useApp((s) => !!s.demoStage);
  const inPlay = useApp(liveTabAvailable);
  // Labels are translated when the list is built; English labels stay searchable as keywords.
  const lang = useApp((s) => s.settings.language);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQ("");
        setSel(0);
        setOpen((o) => !o);
      } else if (e.key === "Escape" && document.querySelector(".cp") && !input.current?.contains(e.target as Node)) {
        // Open but focus is elsewhere (clicked outside): Esc still closes it.
        setOpen(false);
      }
    };
    const onOpen = () => {
      setQ("");
      setSel(0);
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  // Focus the search box as it mounts (before the next key event), so keys typed right after
  // Ctrl+K land in it instead of the page.
  useLayoutEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    const close = (fn: () => void) => () => {
      fn();
      setOpen(false);
    };
    const out: Command[] = [];
    for (const t of TABS) if (inPlay || t.tab !== "live")
        out.push({
          id: `tab:${t.label}`,
          group: "Go to",
          label: tx(t.label),
          keywords: t.keywords ?? t.label,
          icon: t.icon,
          run: close(() => {
            t.before?.();
            actions.setTab(t.tab);
          }),
        });
    for (const c of CHAMP_SECTIONS)
      out.push({
        id: `champ-section:${c.id}`,
        group: "Go to",
        label: `${tx("Champions")}: ${tx(c.label)}`,
        keywords: `Champions ${c.id} Champions ${c.label}`,
        icon: c.icon,
        run: close(() => {
          openSection(c.id);
          actions.setTab("build");
        }),
      });
    for (const p of PROFILE_TABS)
      out.push({
        id: `profile:${p.id}`,
        group: "Go to",
        label: `${tx("Matches")}: ${tx(p.label)}`,
        keywords: `Matches Profile History ${p.label}`,
        icon: "history",
        run: close(() => {
          actions.setProfileTab(p.id);
          actions.setTab("history");
        }),
      });
    for (const st of SETTINGS_SECTIONS)
      out.push({
        id: `settings:${st.id}`,
        group: "Go to",
        label: `${tx("Settings")}: ${tx(st.label)}`,
        keywords: `Settings ${st.label} ${st.keywords ?? ""}`,
        icon: st.icon,
        run: close(() => {
          openSettingsSection(st.id);
          actions.setTab("settings");
        }),
      });
    const modes: Array<["auto" | GameModeKind, string]> = [
      ["auto", "Auto-detect mode"],
      ...(Object.keys(MODE_LABEL) as GameModeKind[]).map((m) => [m, MODE_LABEL[m]] as ["auto" | GameModeKind, string]),
    ];
    for (const [m, label] of modes)
      out.push({
        id: `mode:${m}`,
        group: "Mode",
        label: `${tx("Mode")}: ${tx(label)}`,
        icon: "spark",
        keywords: `queue game mode aram mayhem normal ranked rift ${label}`,
        run: close(() => void actions.setMode(m)),
      });
    const act = (id: string, label: string, icon: IconName, keywords: string, run: () => void) =>
      out.push({ id, group: "Actions", label: tx(label), icon, keywords: `${keywords} ${label}`, run: close(run) });
    act("act:refresh", "Refresh stats now", "history", "update data reload", () => void actions.refreshData());
    act("act:update", "Check for updates", "refresh", "new version install", () => void actions.checkForUpdate().then(() => getState().update?.stage === "current" && toast(tx("You have the newest version."), "good", { id: "update" })));
    act("act:demo", demo ? "Stop the sample game" : "Try a sample game", "play", "demo example preview", () => actions.setDemo(!demo));
    act("act:scan", "Scan screen for augments", "augments", "ocr detect", () => void actions.scan());
    act("act:lastgame", "Last game stats", "history", "post-game summary", actions.openLastGame);
    act("act:hide", "Hide this window", "close", "overlay", () => actions.hide());
    act("act:shortcuts", "Keyboard shortcuts", "keyboard", "keys hotkeys help ?", openShortcuts);
    for (const [key, p] of Object.entries(THEME_PRESETS))
      out.push({
        id: `theme:${key}`,
        group: "Theme",
        label: `${tx("Theme")}: ${p.label}`,
        icon: "spark",
        keywords: "appearance color theme",
        run: close(() => void actions.updateTheme({ preset: key as ThemePreset })),
      });
    for (const c of champions)
      out.push({
        id: `champ:${c.id}`,
        group: "Champions",
        label: c.name,
        image: c.icon,
        keywords: c.id,
        hint: tx("Show build"),
        run: close(() => openBuild(c.id)),
      });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `lang` re-runs tx() on a language change
  }, [champions, demo, inPlay, lang]);

  const results = useMemo(() => {
    const nq = norm(q);
    const scored = commands.map((c) => ({ c, s: score(c, nq) })).filter((x) => x.s >= 0);
    scored.sort((a, b) => b.s - a.s);
    const sure = scored.filter((x) => x.s >= (x.c.group === "Champions" ? 60 : 40));
    const shown = (nq && sure.length ? sure : scored).slice(0, nq ? 12 : 9).map((x) => x.c);
    const groups = [...new Set(shown.map((c) => c.group))];
    return groups.flatMap((g) => shown.filter((c) => c.group === g));
  }, [commands, q]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!open) return null;
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      results[sel]?.run();
    }
  };

  let lastGroup = "";
  return (
    <div className="cp-backdrop" onMouseDown={() => setOpen(false)}>
      <div className="cp" role="dialog" aria-label={tx("Search")} onMouseDown={(e) => e.stopPropagation()}>
        <div className="cp-search">
          <Icon name="search" size={16} />
          <input
            ref={input}
            value={q}
            placeholder={tx("Search champions, pages and settings")}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            aria-label={tx("Search commands")}
          />
          <kbd className="kbd">Esc</kbd>
        </div>
        <div className="cp-list" ref={list} role="listbox">
          {results.length === 0 && <div className="cp-empty">{tf("No matches for “{q}”", { q })}</div>}
          {results.map((c, i) => {
            const header = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <div key={c.id}>
                {header && <div className="cp-group">{tx(header)}</div>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === sel}
                  data-i={i}
                  className={`cp-item ${i === sel ? "is-sel" : ""}`}
                  onMouseMove={() => setSel(i)}
                  onClick={c.run}
                >
                  {c.image ? <GameIcon src={c.image} name={c.label} size={24} round /> : <span className="cp-ico">{c.icon && <Icon name={c.icon} size={15} />}</span>}
                  <span className="cp-label">{c.label}</span>
                  {c.hint && <span className="cp-hint">{c.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
