// On-screen layout editor for the pieces the HUD layer draws (edit mode: hotkey, or "Move it in
// game"). Each piece that is switched on is drawn as a sample with a frame on top. Positions are
// saved as screen fractions in the active HUD layout, so they follow the game window and survive
// resolution changes.
//
// Ban safety: this only makes the app's own transparent window clickable while edit mode is on. The
// backend turns click-through back on with Done, Esc, the hotkey, a focus change or a timeout
// (src-tauri/src/hud.rs). Arrow keys / Alt reach this window (which never takes focus) as events
// from the backend's key-state poll, the same read-only poll that already ends edit mode on Esc.

import { keyLabel } from "../ui/keyLabel";
import { t, tf } from "../i18n";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { getLayerState, layerActions as actions, useLayer } from "../app/layerStore";
import * as bridge from "../bridge";
import { HudCard, hudHasContent, sampleModel } from "./MiniHud";
import { HUD_DEFAULTS, HUD_ELEMENTS, HUD_OPACITY, abilityBar, abilitySlotCss, handBar, hudOf, sameLayout, withLayoutOf, withReset, type HudElementId, type HudSettings } from "./hudSettings";
import { dragRect, moveElement, nudgeStep, resizable, resizeElement, unionRect, type Guide, type Rect } from "./layoutMath";
import { AbilityArrow, Badge, SAMPLE_CARDS, badgeStyle, topRowStyle, type SampleBadge } from "./layerParts";
import { CoachCard, SAMPLE_COACH, SAMPLE_GOAL } from "./LaneCoach";
import { SAMPLE_TIMERS, TimerBar } from "./ObjectiveTimers";
import "./layoutEditor.css";

const LABEL: Record<HudElementId, string> = {
  hud: "Item panel",
  badges: "Augment badges",
  levelup: "Level-up marker",
  notices: "Notices",
  timers: "Objective timers",
  coach: "Lane coach",
};

/** What to measure inside each piece's container (null: the container itself). */
const BOX: Record<HudElementId, string | null> = {
  hud: null,
  badges: ".nl-badge",
  levelup: ".nl-lvl-arrow",
  notices: ".nl-pick-reminder",
  timers: null,
  coach: null,
};

const SAMPLE_BADGES: SampleBadge[] = [
  { grade: "A", line: "54.8% WR" },
  { grade: "S", line: "57.2% WR" },
  { grade: "B", line: "51.3% WR" },
];

/** Space between a piece and its frame (px). */
const FRAME_PAD = 5;
const SNAP_PREF = "nexis:hudEditSnap";
/** Keyboard nudges are saved once the keys go quiet. */
const NUDGE_SAVE_MS = 400;

type Rects = Partial<Record<HudElementId, Rect>>;

interface DragState {
  id: HudElementId;
  kind: "move" | "resize";
  grow: 1 | -1;
  pointer: number;
  sx: number;
  sy: number;
  rect: Rect;
  base: HudSettings;
  others: Rect[];
}

const readSnapPref = () => {
  try {
    return localStorage.getItem(SNAP_PREF) !== "off";
  } catch {
    return true;
  }
};
const writeSnapPref = (on: boolean) => {
  try {
    localStorage.setItem(SNAP_PREF, on ? "on" : "off");
  } catch {
    /* private mode etc.: the toggle still works for this session */
  }
};

const toRect = (r: DOMRect): Rect => ({ left: r.left, top: r.top, width: r.width, height: r.height });
const sameRect = (a: Rect | undefined, b: Rect | undefined) =>
  !!a && !!b && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
const sameRects = (a: Rects, b: Rects) => HUD_ELEMENTS.every((id) => (!a[id] && !b[id]) || sameRect(a[id], b[id]));
const screenSize = () => ({ width: window.innerWidth, height: window.innerHeight });
const onRight = (r: Rect) => r.left + r.width / 2 > window.innerWidth / 2;
const growsLeft = (id: HudElementId, r: Rect) => id === "hud" && onRight(r);

export function LayoutEditor() {
  const settings = useLayer((s) => s.settings);
  const hud = settings.hud;
  // The main window's model (and its sample, with real pictures); a plain sample until it's heard from.
  const live = useLayer((s) => s.view?.model);
  const sampleView = useLayer((s) => s.view?.sample);
  const augments = useLayer((s) => !!s.view?.augments);
  const hudScale = useLayer((s) => s.view?.hudScale ?? null);
  const from = useCallback((id: HudElementId, h: HudSettings) => (id === "levelup" ? handBar(h, hudScale, screenSize()) : h), [hudScale]);
  const fallback = useMemo(() => sampleModel(), []);
  const model = live && hudHasContent(hud, live) ? live : (sampleView ?? fallback);

  // Tooltips (portaled to <body>) would pop up under the cursor while dragging.
  useEffect(() => {
    document.body.classList.add("nl-editing");
    return () => document.body.classList.remove("nl-editing");
  }, []);

  // Local copy of the layout while it's being changed (saved on release / after a nudge).
  const [draft, setDraftState] = useState<HudSettings | null>(null);
  const draftRef = useRef<HudSettings | null>(null);
  const setDraft = useCallback((h: HudSettings | null) => {
    draftRef.current = h;
    setDraftState(h);
  }, []);
  const cur = useMemo(() => (draft ? withLayoutOf(hud, draft) : hud), [hud, draft]);
  const curRef = useRef(cur);
  curRef.current = cur;

  const [selected, setSelectedState] = useState<HudElementId>("hud");
  const selectedRef = useRef<HudElementId>("hud");
  const setSelected = (id: HudElementId) => {
    selectedRef.current = id;
    setSelectedState(id);
  };
  const [snapOn, setSnapOnState] = useState(readSnapPref);
  const snapRef = useRef(snapOn);
  const setSnapOn = (on: boolean) => {
    snapRef.current = on;
    setSnapOnState(on);
    writeSnapPref(on);
  };
  const altHeld = useRef(false);
  const [guides, setGuides] = useState<Guide[]>([]);
  const drag = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState<HudElementId | null>(null);
  const saveTimer = useRef(0);

  // ---- saving

  const commit = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    const d = draftRef.current;
    if (!d) return;
    const latest = hudOf(getLayerState().settings);
    if (sameLayout(latest, d)) {
      setDraft(null);
      return;
    }
    void actions.updateSettings({ hud: withLayoutOf(latest, d) });
  }, [setDraft]);
  // The save landed (or the settings changed elsewhere): show the stored layout again.
  useEffect(() => {
    if (!drag.current && !saveTimer.current && draftRef.current) setDraft(null);
  }, [hud, setDraft]);
  // Leaving edit mode (Done, Esc, the hotkey, focus change) keeps what was changed.
  useEffect(() => () => commit(), [commit]);

  // ---- measuring (frames sit on the pieces' real rects, so they follow every size change)

  const nodes = useRef<Partial<Record<HudElementId, HTMLElement | null>>>({});
  const [rects, setRects] = useState<Rects>({});
  const rectsRef = useRef<Rects>({});
  const measure = useCallback(() => {
    const next: Rects = {};
    for (const id of HUD_ELEMENTS) {
      const el = nodes.current[id];
      if (!el) continue;
      const sel = BOX[id];
      const els = sel ? Array.from(el.querySelectorAll<HTMLElement>(sel)) : [el];
      const u = unionRect(els.map((e) => toRect(e.getBoundingClientRect())));
      if (u) next[id] = u;
    }
    rectsRef.current = next;
    setRects((prev) => (sameRects(prev, next) ? prev : next));
  }, []);
  useLayoutEffect(measure);
  useEffect(() => {
    const id = window.setInterval(measure, 250);
    window.addEventListener("resize", measure);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  // ---- dragging

  const onDown = (id: HudElementId, kind: DragState["kind"]) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(id);
    const rect = rectsRef.current[id];
    if (!rect) return;
    const others = HUD_ELEMENTS.filter((o) => o !== id)
      .map((o) => rectsRef.current[o])
      .filter((r): r is Rect => !!r);
    drag.current = { id, kind, grow: growsLeft(id, rect) ? -1 : 1, pointer: e.pointerId, sx: e.clientX, sy: e.clientY, rect, base: curRef.current, others };
    window.clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging(id);
  };
  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const screen = screenSize();
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (d.kind === "move") {
      const free = !snapRef.current || e.altKey || e.shiftKey || altHeld.current;
      const r = dragRect(d.rect, dx, dy, screen, d.others, free);
      setDraft(moveElement(d.id, r.dx || r.dy ? from(d.id, d.base) : d.base, d.rect, r.dx, r.dy, screen));
      setGuides(r.guides);
    } else {
      setDraft(resizeElement(d.id, dx ? from(d.id, d.base) : d.base, (d.rect.width + d.grow * dx) / Math.max(1, d.rect.width)));
    }
  };
  const onUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    setDragging(null);
    setGuides([]);
    commit();
  };

  // ---- keyboard nudges

  const nudge = useCallback(
    (dx: number, dy: number) => {
      if (drag.current) return;
      const id = selectedRef.current;
      const rect = rectsRef.current[id];
      if (!rect) return;
      const screen = screenSize();
      const r = dragRect(rect, dx, dy, screen, [], true);
      if (!r.dx && !r.dy) return;
      const next = moveElement(id, from(id, curRef.current), rect, r.dx, r.dy, screen);
      // Repeats can come faster than a render: move the references along right away.
      curRef.current = next;
      rectsRef.current = { ...rectsRef.current, [id]: { ...rect, left: rect.left + r.dx, top: rect.top + r.dy } };
      setDraft(next);
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(commit, NUDGE_SAVE_MS);
    },
    [commit, from, setDraft],
  );
  useEffect(() => {
    // The desktop layer never takes keyboard focus: the backend reports arrow keys / Alt while
    // editing. In a browser (dev, tests) the page gets the keys itself.
    if (bridge.isTauri) {
      let alive = true;
      const offs: Array<() => void> = [];
      const keep = (u: () => void) => (alive ? offs.push(u) : u());
      void bridge.on<{ key: string; shift: boolean }>("hud-edit-key", (k) => {
        const step = nudgeStep(k.key, k.shift);
        if (step) nudge(step.dx, step.dy);
      }).then(keep);
      void bridge.on<boolean>("hud-edit-alt", (v) => (altHeld.current = !!v)).then(keep);
      return () => {
        alive = false;
        offs.forEach((u) => u());
      };
    }
    const onKey = (e: KeyboardEvent) => {
      const step = nudgeStep(e.key, e.shiftKey);
      if (!step) return;
      e.preventDefault();
      nudge(step.dx, step.dy);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nudge]);

  // ---- actions

  const reset = (id: HudElementId | "all") => {
    setDraft(withReset(curRef.current, id));
    commit();
  };
  const fade = (step: number) => {
    const h = withLayoutOf(hudOf(getLayerState().settings), curRef.current);
    void actions.updateSettings({ hud: { ...h, opacity: Math.round(Math.min(HUD_OPACITY.max, Math.max(HUD_OPACITY.min, h.opacity + step)) * 100) / 100 } });
  };
  const done = () => {
    commit();
    void bridge.setHudEdit(false);
  };

  // ---- drawing

  const region = settings.scanRegion;
  const placement = settings.badgePlacement;
  const badges = cur.layout.badges;
  const badgeScope = { "--u": `calc(var(--u-base) * ${badges.scale})`, fontSize: "var(--u)" } as CSSProperties;
  const sizeOf: Partial<Record<HudElementId, number>> = { hud: cur.scale, badges: badges.scale, levelup: abilityBar(cur, hudScale).gap / abilityBar(HUD_DEFAULTS, hudScale).gap };
  // Smaller frames on top, so a piece dropped onto the HUD panel can still be grabbed.
  const order = HUD_ELEMENTS.filter((id) => rects[id]).sort((a, b) => area(rects[b]!) - area(rects[a]!));

  return (
    <>
      <div className="nl-ed-scrim" />
      <div className="nl-ed-content">
        {augments && (
          <div className="nl-ed-piece" ref={(el) => void (nodes.current.badges = el)} style={badgeScope}>
            {SAMPLE_CARDS.map((x, i) => (
              <Badge key={i} name={tf("Sample augment {n}", { n: i + 1 })} sample={SAMPLE_BADGES[i]} best={i === 1} style={badgeStyle(region, x, badges, placement)} />
            ))}
          </div>
        )}
        {cur.levelArrows && (
          <div className="nl-ed-piece" ref={(el) => void (nodes.current.levelup = el)}>
            {(["Q", "W", "E", "R"] as const).map((k) => (
              <AbilityArrow key={k} slot={abilitySlotCss(cur, k, hudScale)} label={k} sample active={k === "Q"} />
            ))}
          </div>
        )}
        {augments && cur.pickReminder && (
          <div className="nl-top-notices" style={topRowStyle(cur.layout.notices)} ref={(el) => void (nodes.current.notices = el)}>
            <div className="nl-top-notice">
              <div className="nl-pick-reminder">
                {t("Mark your augment pick")} · <b>{keyLabel(settings.hotkeyToggle)}</b>
              </div>
            </div>
          </div>
        )}
        {settings.objectiveTimers && settings.hudEnabled && !augments && <TimerBar timers={SAMPLE_TIMERS} now={0} style={topRowStyle(cur.layout.timers)} barRef={(el) => void (nodes.current.timers = el)} />}
        {settings.laneCoach && settings.hudEnabled && !augments && <CoachCard coach={SAMPLE_COACH} goal={SAMPLE_GOAL} now={0} style={topRowStyle(cur.layout.coach)} cardRef={(el) => void (nodes.current.coach = el)} />}
        <HudCard hud={cur} model={model} hotkey={settings.hotkeyToggle} editing panelRef={(el) => void (nodes.current.hud = el)} />
      </div>

      <div className={`nl-edit nl-ed-overlay ${dragging ? "is-dragging" : ""}`}>
        {guides.map((g, i) => (
          <div key={i} className={`nl-ed-guide nl-ed-guide-${g.axis} is-${g.kind}`} style={g.axis === "x" ? { left: g.at } : { top: g.at }} />
        ))}
        {order.map((id) => {
          const r = rects[id]!;
          const low = r.top - FRAME_PAD < 48;
          const size = sizeOf[id];
          const frame = ["nl-ed-frame", selected === id && "is-selected", dragging === id && "is-dragging", low && "is-low", onRight(r) && "is-right", growsLeft(id, r) && "is-left-grip"].filter(Boolean).join(" ");
          return (
            <div
              key={id}
              className={frame}
              data-el={id}
              style={{ left: r.left - FRAME_PAD, top: r.top - FRAME_PAD, width: r.width + 2 * FRAME_PAD, height: r.height + 2 * FRAME_PAD }}
              onPointerDown={onDown(id, "move")}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              <div className="nl-ed-label">
                <span>{t(LABEL[id])}</span>
                {resizable(id) && size !== undefined && <span className="nl-ed-size">{Math.round(size * 100)}%</span>}
                <button type="button" className="nl-ed-btn" aria-label={`${t("Put it back")}: ${t(LABEL[id])}`} onClick={() => reset(id)}>
                  {t("Put it back")}
                </button>
                {id === "hud" && (
                  <button type="button" className="nl-ed-btn nl-ed-close" aria-label={t("Close the overlay")} title={keyLabel(settings.hotkeyHud)} onClick={() => void actions.hideOverlay()}>
                    ×
                  </button>
                )}
              </div>
              {resizable(id) && <span className="nl-ed-resize" onPointerDown={onDown(id, "resize")} />}
            </div>
          );
        })}

        <div className={`nl-ed-bar ${augments ? "is-low" : ""}`} role="toolbar" aria-label={t("Move the overlay")} onPointerDown={(e) => e.stopPropagation()}>
          <strong>{t("Drag to move. Pull the corner to resize.")}</strong>
          <div className="nl-ed-hint">{t("Arrow keys nudge it. Hold Alt to move without snapping.")}</div>
          {settings.hudBig && settings.hotkeyBig && (
            <div className="nl-ed-hint">{tf("In game, hold {key} for the full view.", { key: keyLabel(settings.hotkeyBig) })}</div>
          )}
          {!settings.hudEnabled && (
            <div className="nl-ed-hint is-warn">{tf("The overlay is off. Press {key} in game to show it.", { key: keyLabel(settings.hotkeyHud) || "-" })}</div>
          )}
          <div className="nl-ed-bar-row" role="group" aria-label={t("Background")}>
            <span>{t("Background")}</span>
            <button type="button" className="nl-ed-btn" aria-label={t("More see-through")} disabled={cur.opacity <= HUD_OPACITY.min} onClick={() => fade(-0.1)}>
              −
            </button>
            <b className="nl-ed-size">{Math.round(cur.opacity * 100)}%</b>
            <button type="button" className="nl-ed-btn" aria-label={t("More solid")} disabled={cur.opacity >= HUD_OPACITY.max} onClick={() => fade(0.1)}>
              +
            </button>
          </div>
          <div className="nl-ed-bar-row">
            <button type="button" className="nl-ed-btn" aria-pressed={snapOn} onClick={() => setSnapOn(!snapOn)}>
              {t(snapOn ? "Snapping on" : "Snapping off")}
            </button>
            {order.length > 1 && (
              <button type="button" className="nl-ed-btn" onClick={() => reset("all")}>
                {t("Reset all")}
              </button>
            )}
            <button type="button" className="nl-ed-btn nl-ed-done" onClick={done}>
              {t("Done")}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

const area = (r: Rect) => r.width * r.height;
