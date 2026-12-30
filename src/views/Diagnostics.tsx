import { useEffect, useMemo, useState, type ReactNode } from "react";
import { tf, t as tx } from "../i18n";
import { BUILD, REPO_URL, actions, getState, useApp, type Settings } from "../app/store";
import {
  getAppInfo,
  getDiagnostics,
  getHudPreview,
  isTauri,
  leagueWindowMode,
  on,
  openUrl,
  setHudPreview,
  testAugmentScan,
  type AppInfo,
  type Diagnostics,
  type LeagueWindowMode,
  type ScanDebugPayload,
} from "../bridge";
import { ago, buildReport, capturePrivacyStatus, clientEventsStatus, layerText, providerStatus, scanLoopText, windowModeLevel, type Level, type StatusRow } from "../app/diagnostics";
import { AUGMENTS } from "../engine/augments";
import { matchAugments, type OcrMatch } from "../engine/ocrMatch";
import { Empty } from "../ui/controls";
import { ActionRow, Group, Row, SectionHead, ToggleRow } from "./settingsUi";
import { Icon, type IconName } from "../ui/icons";
import { toast } from "../ui/Toasts";
import { hudOf } from "./hudSettings";
import "./diagnostics.css";

const POLL_MS = 2000;

function useDiagnostics() {
  const [diag, setDiag] = useState<Diagnostics | null | undefined>(undefined);
  const [mode, setMode] = useState<LeagueWindowMode | null>(null);
  const [info, setInfo] = useState<AppInfo | null | undefined>(undefined);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () =>
      getDiagnostics()
        .then((d) => alive && setDiag(d))
        .catch(() => alive && setDiag(null));
    void load();
    const t = window.setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [tick]);
  useEffect(() => {
    let alive = true;
    void actions.readHudScale();
    leagueWindowMode()
      .then((m) => alive && setMode(m))
      .catch(() => alive && setMode({ mode: null }));
    getAppInfo()
      .then((i) => alive && setInfo(i))
      .catch(() => alive && setInfo(null));
    return () => {
      alive = false;
    };
  }, [tick]);
  return { diag, mode, info, refresh: () => setTick((t) => t + 1) };
}

/** Riot IDs of the players in the current game (stripped from the copied report). */
function playerNames(): string[] {
  const s = getState();
  const names = new Set<string>();
  const players = s.live ? [s.live.me, ...s.live.allies, ...s.live.enemies] : [];
  for (const p of players) {
    if (!p.riotId) continue;
    names.add(p.riotId);
    names.add(p.riotId.split("#")[0]);
  }
  for (const k of Object.keys(s.scout.profiles)) {
    names.add(k);
    names.add(k.split("#")[0]);
  }
  return [...names].filter((n) => n.length >= 2);
}

const LEVEL_ICON: Record<Level, { icon: IconName; label: string }> = {
  ok: { icon: "check", label: "Fine" },
  warn: { icon: "warning", label: "Needs a look" },
  bad: { icon: "close", label: "Not working" },
  off: { icon: "info", label: "Not in use" },
};

function StatusLine({ id, level, label, children }: { id: string; level: Level; label: string; children: ReactNode }) {
  const { icon, label: meaning } = LEVEL_ICON[level];
  return (
    <div className={`diag-row is-${level}`} data-diag={id}>
      <span role="img" aria-label={tx(meaning)}>
        <Icon name={icon} size={16} />
      </span>
      <span className="diag-label">{tx(label)}</span>
      <span className="diag-value">{children}</span>
    </div>
  );
}

const WINDOW_LABEL: Record<string, string> = { borderless: "Borderless", windowed: "Windowed", fullscreen: "Fullscreen", unknown: "Unknown" };

function useRows(diag: Diagnostics | null | undefined, mode: LeagueWindowMode | null, info: AppInfo | null | undefined): StatusRow[] {
  const clientInfo = useApp((s) => s.clientInfo);
  const live = useApp((s) => s.live);
  const hotkeyErrors = useApp((s) => s.hotkeyErrors);
  const cards = useApp((s) => s.cards);
  const scan = useApp((s) => s.scan);
  const autoDetect = useApp((s) => s.settings.autoDetectAugments);
  const hudScale = useApp((s) => s.hudScale);
  const desktopOnly = "Desktop app only";
  const rows: StatusRow[] = [];
  const now = Date.now();

  // League client
  if (!diag) rows.push({ id: "lcu", label: "League client", level: "off", value: desktopOnly });
  else {
    const parts = [diag.lcu.connected ? "Connected" : "Not found"];
    if (clientInfo?.phase) parts.push(`phase ${clientInfo.phase}`);
    if (clientInfo?.region || clientInfo?.platformId) parts.push(`region ${clientInfo.region ?? clientInfo.platformId}`);
    rows.push({
      id: "lcu",
      label: "League client",
      level: diag.lcu.connected ? "ok" : "warn",
      value: parts.join(" · "),
      hint: diag.lcu.connected ? undefined : "Start League. If it's running and still not found, set its folder in Settings > League client.",
    });
    rows.push(clientEventsStatus(diag.lcu, now));
  }

  // Live Client API
  if (!diag) rows.push({ id: "live", label: "Live game API", level: "off", value: desktopOnly });
  else {
    const l = diag.live;
    const last = `last data ${ago(l.lastOk, now)}`;
    if (l.inGame) rows.push({ id: "live", label: "Live game API", level: live ? "ok" : "warn", value: `In game · ${last}`, hint: live ? undefined : "Data arrives, but no game was read from it yet." });
    else if (l.reachable)
      rows.push({ id: "live", label: "Live game API", level: l.lastError ? "warn" : "ok", value: `Answering, waiting for the game to start${l.lastError ? ` · ${l.lastError}` : ""} · ${last}` });
    else rows.push({ id: "live", label: "Live game API", level: "off", value: `No game running · ${last}${l.lastError ? ` · ${l.lastError}` : ""}` });
  }

  // Window mode
  const m = mode?.mode ?? null;
  rows.push({
    id: "window",
    label: "Game window mode",
    level: windowModeLevel(m),
    value: m ? `${WINDOW_LABEL[m] ?? m}${mode?.source ? ` (from ${mode.source})` : ""}` : isTauri ? "Unknown (League not found)" : desktopOnly,
    hint: m === "fullscreen" ? "The overlay can't show over it. In League, press Esc and set Video > Window Mode to Borderless." : undefined,
  });

  rows.push({
    id: "hudsize",
    label: "HUD size in League",
    level: hudScale === null ? "off" : "ok",
    value: hudScale === null ? (isTauri ? "Not known, using the usual size" : desktopOnly) : `${Math.round(hudScale * 100)}%`,
  });

  // Exclusive fullscreen, as seen live from the game window (the row above reads League's settings)
  if (!diag) rows.push({ id: "fullscreen", label: "Fullscreen check", level: "off", value: desktopOnly });
  else {
    const fs = diag.fullscreen;
    rows.push({
      id: "fullscreen",
      label: "Fullscreen check",
      level: fs?.exclusive ? "bad" : "ok",
      value: fs?.exclusive ? `League is in exclusive fullscreen${fs.signal ? ` (${fs.signal})` : ""}` : "Not detected",
      hint: fs?.exclusive ? "In League, press Esc and set Video > Window Mode to Borderless." : undefined,
    });
  }

  // Hotkeys
  if (!diag) rows.push({ id: "hotkeys", label: "Shortcuts", level: hotkeyErrors.length ? "warn" : "off", value: hotkeyErrors.length ? hotkeyErrors.join("; ") : desktopOnly });
  else {
    // A single key with no modifier (the ` toggle) is deliberately left unregistered and read by
    // the key poller only (works while League or Nexis is in front): not a failure.
    const failed = diag.hotkeys.filter((h) => !h.registered && !(h.polled && !h.error));
    const pollOnly = diag.hotkeys.filter((h) => !h.registered && h.polled && !h.error);
    const unreachable = failed.filter((h) => !h.polled);
    const level: Level = unreachable.length ? "bad" : failed.length ? "warn" : diag.hotkeys.length ? "ok" : "off";
    const value = !diag.hotkeys.length
      ? "None set"
      : failed.length
        ? `${diag.hotkeys.length - failed.length} of ${diag.hotkeys.length} work · ${failed.map((h) => `${h.combo} ${h.polled ? "(only while League is in front)" : "(not working)"}`).join(", ")}`
        : pollOnly.length
          ? `All ${diag.hotkeys.length} working · ${pollOnly.map((h) => h.combo).join(", ")} while League or Runespike is in front`
          : `All ${diag.hotkeys.length} working`;
    rows.push({
      id: "hotkeys",
      label: "Shortcuts",
      level,
      value,
      hint: failed.length ? "Another app already uses those keys. They may still work in game. Pick others in Settings > Shortcuts to be sure." : undefined,
    });
  }

  // HUD layer
  if (!diag) rows.push({ id: "hud", label: "Overlay", level: "off", value: desktopOnly });
  else {
    const h = diag.hud;
    const stuck = !h.editing && !h.clickThrough;
    rows.push({
      id: "hud",
      label: "Overlay",
      level: stuck ? "bad" : h.editing || h.preview ? "warn" : "ok",
      value: [h.visible ? "Visible" : "Hidden", h.editing ? "being moved, so it takes the mouse" : "clicks go to the game", h.enabled ? "turned on" : "turned off", h.preview ? "preview on" : "", layerText(diag)].filter(Boolean).join(" · "),
      hint: h.visible ? undefined : "It shows by itself in game.",
    });
  }

  // Hidden from screen captures (setting; Windows 10 2004+)
  if (diag) rows.push(capturePrivacyStatus(diag.capturePrivacy));

  // Augment auto-detect
  const matched = (cards.length ? cards : (scan.matches ?? [])).map((c) => c.augment.name);
  if (!diag) rows.push({ id: "ocr", label: "Screen reading", level: "off", value: desktopOnly });
  else {
    const a = diag.augment;
    const sc = diag.scan;
    const waiting = !a.autoDetect ? "turned off" : !a.inGame ? "waiting for a game" : !a.modeHasAugments ? "paused: this mode has no augments" : !a.gameInFront ? "paused: League isn't in front" : "reading";
    const last = sc.lastAt ? `last scan ${ago(sc.lastAt, now)} · ${sc.lines} lines · ${sc.millis} ms` : "no scan yet";
    const errNewer = sc.lastError && (sc.lastErrorAt ?? 0) >= (sc.lastAt ?? 0);
    const augmentLoop = scanLoopText(diag.scanLoops?.augment, now);
    const shopLoop = scanLoopText(diag.scanLoops?.shop, now);
    const paused = [diag.scanLoops?.augment, diag.scanLoops?.shop].some((l) => (l?.pausedUntil ?? 0) > now);
    rows.push({
      id: "ocr",
      label: "Screen reading",
      level: !a.ocrAvailable ? "bad" : errNewer ? "bad" : paused ? "warn" : !autoDetect ? "off" : "ok",
      value: `${waiting} · ${last}${matched.length ? ` · matched: ${matched.join(", ")}` : ""}${errNewer ? ` · error: ${sc.lastError}` : ""}${augmentLoop ? ` · augment scans ${augmentLoop}` : ""}${shopLoop ? ` · shop scans ${shopLoop}` : ""}`,
      hint: !a.ocrAvailable
        ? "It needs Windows' own text recognition."
        : paused
          ? "Scans kept failing, so they pause and retry (5 s at first, up to every 2 min). One scan that works ends the pause."
          : errNewer
            ? "Settings > Screen reading has a test that shows what it reads."
            : undefined,
    });
  }

  // Storage
  if (info === null || !diag) rows.push({ id: "data", label: "Data folder", level: "off", value: "Kept in this browser" });
  else if (info) {
    rows.push({
      id: "data",
      label: "Data folder",
      level: !diag.storage.writable ? "bad" : info.portable ? "ok" : "warn",
      value: `${info.dataDir} · ${diag.storage.writable ? "writable" : "NOT writable"} · ${info.portable ? "portable" : "fallback (user profile)"}`,
      hint: !diag.storage.writable ? "Runespike can't save settings. Move its folder somewhere you can write to." : info.portable ? undefined : "The folder next to the app isn't writable, so your data is in your user profile.",
    });
  }

  rows.push({
    id: "version",
    label: "App version",
    level: "ok",
    value: `${info?.version ?? (BUILD.version || "dev")} · build ${BUILD.sha.slice(0, 7)}${BUILD.date ? ` · ${BUILD.date.slice(0, 10)}` : ""}${diag ? ` · ${diag.platform}` : ""}`,
  });
  return rows;
}

export function DiagnosticsSection({ testing }: { testing: ReactNode }) {
  const { diag, mode, info, refresh } = useDiagnostics();
  const rows = useRows(diag, mode, info);
  const providers = useMemo(() => providerStatus(diag?.fetch ?? {}), [diag]);
  const webStatus = useApp((s) => s.web.status);
  const webError = useApp((s) => s.web.error);
  const problems = rows.filter((r) => r.level === "bad" || r.level === "warn").length;

  const copy = async () => {
    const s = getState();
    const extra = [
      `Mode setting: ${s.settings.mode} (last ${s.settings.lastMode}) · queue ${s.clientInfo?.queueId ?? "–"} · gameMode ${s.clientInfo?.gameMode ?? s.live?.gameMode ?? "–"}`,
      `Scan region: x ${s.settings.scanRegion.x} y ${s.settings.scanRegion.y} w ${s.settings.scanRegion.w} h ${s.settings.scanRegion.h} · badge shift ${JSON.stringify(hudOf(s.settings).layout.badges)}`,
      `Shortcuts: ${diag?.hotkeys.map((h) => `${h.action}=${h.combo}${h.registered ? "" : ` [${h.error ?? "not registered"}${h.polled ? ", polled" : ""}]`}`).join(" | ") ?? "–"}`,
      `Web stats: ${s.settings.webStats ? webStatus : "off"}${webError ? ` (${webError})` : ""} · game data ${s.data?.version ?? "–"}`,
      `Window: ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio} · screen ${screen.width}x${screen.height}`,
      `Game window: ${diag ? layerText(diag) : "–"}`,
      `Exclusive fullscreen: ${diag?.fullscreen ? (diag.fullscreen.exclusive ? `yes (${diag.fullscreen.signal ?? "?"})` : "no") : "–"}`,
      `Scan loops: ${Object.entries(diag?.scanLoops ?? {}).map(([k, l]) => `${k} ${scanLoopText(l) || "ok"}`).join(" | ") || "ok"}`,
      `Log file: ${diag?.logFile ?? "–"}`,
    ];
    const text = buildReport({
      version: info?.version ?? "dev",
      sha: BUILD.sha,
      platform: diag?.platform ?? navigator.userAgent,
      rows,
      providers,
      log: diag?.log ?? [],
      extra,
      names: playerNames(),
    });
    try {
      await navigator.clipboard.writeText(text);
      toast(tx("Diagnostics copied"), "good", { id: "diag", detail: tx("No names or Riot IDs included. Paste it into your bug report.") });
      return true;
    } catch {
      toast(tx("Couldn't copy to the clipboard"), "bad", { id: "diag" });
      return false;
    }
  };
  const report = async () => {
    const copied = await copy();
    const body = [
      "**App:** Runespike (based on NexisOverlay)",
      "",
      "**What happened?**",
      "",
      "",
      "**What did you expect?**",
      "",
      "",
      "**Diagnostics**",
      copied ? "<!-- Your report is on the clipboard: paste it below (Ctrl+V). -->" : "<!-- Settings > Diagnostics > Copy report, then paste it below. -->",
      "",
    ].join("\n");
    void openUrl(`${REPO_URL}/issues/new?title=${encodeURIComponent("Bug: ")}&body=${encodeURIComponent(body)}`);
  };
  const summary = !diag ? "These checks run in the desktop app." : problems === 0 ? "Everything looks fine." : problems === 1 ? "One thing needs a look." : tf("{n} things need a look.", { n: problems });

  return (
    <>
      <SectionHead title="Diagnostics" sub={summary} />
      <Group
        title="Status"
        extra={
          <button type="button" className="btn btn-ghost btn-sm" onClick={refresh}>
            <Icon name="refresh" size={16} />
            {tx("Check again")}
          </button>
        }
      >
        {rows.map((r) => (
          <StatusLine key={r.id} id={r.id} level={r.level} label={r.label}>
            {tx(r.value)}
            {r.hint && <span className="diag-hint">{tx(r.hint)}</span>}
          </StatusLine>
        ))}
      </Group>
      <Group title="Stats sites">
        {providers.map((p) => (
          <StatusLine key={p.id} id={p.id} level={p.level} label={p.label}>
            {tx(p.value)}
          </StatusLine>
        ))}
      </Group>
      <Group title="Help with a problem">
        <ActionRow title="Copy a report" hint="The checks above and the log, without player names or Riot IDs." label="Copy report" onClick={() => void copy()} />
        <ActionRow
          title="Report a problem"
          hint="Copies the report and opens the issue page of the project Runespike is based on."
          label="Open GitHub"
          onClick={() => void report()}
        />
      </Group>
      {testing}
      <EventLog diag={diag} />
    </>
  );
}

function EventLog({ diag }: { diag: Diagnostics | null | undefined }) {
  const entries = [...(diag?.log ?? [])].reverse();
  return (
    <Group title="Event log" note={diag?.logFile ? tf("Also saved to {file}", { file: diag.logFile }) : undefined}>
      {entries.length ? (
        <ol className="diag-log" tabIndex={0} aria-label={tx("Event log")}>
          {entries.map((e, i) => (
            <li key={`${e.t}-${i}`} className={`is-${e.level}`}>
              <time>{new Date(e.t).toLocaleTimeString()}</time>
              <span>{e.area}</span>
              <span className="diag-log-msg">{e.msg}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div>
          <Empty compact icon="history" title={diag ? "Nothing logged yet" : "Desktop app only"}>
            {diag ? "Connections, failed downloads and scans show up here." : "The browser preview keeps no log."}
          </Empty>
        </div>
      )}
    </Group>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const regionStyle = (r: { x: number; y: number; w: number; h: number }) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

interface TestResult {
  payload: ScanDebugPayload;
  region: Settings["scanRegion"];
  matches: OcrMatch[];
  /** Best augment match per OCR line (same order as the lines), if any. */
  lineHits: Array<string | undefined>;
  at: number;
}

export function DetectionTest() {
  const region = useApp((s) => s.settings.scanRegion);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);

  const test = async () => {
    setBusy(true);
    const used = getState().settings.scanRegion;
    try {
      const payload = await testAugmentScan();
      const lines = payload.ok && payload.scan ? payload.scan.lines : [];
      const matches = matchAugments(lines, AUGMENTS);
      const lineHits = lines.map((l) => matchAugments([l], AUGMENTS)[0]?.augment.name);
      setResult({ payload, region: used, matches, lineHits, at: Date.now() });
    } catch (e) {
      setResult({ payload: { ok: false, error: String(e) }, region: used, matches: [], lineHits: [], at: Date.now() });
    } finally {
      setBusy(false);
    }
  };

  const scan = result?.payload.scan;
  const hits = result?.lineHits ?? [];
  const done = result?.payload.ok && scan ? `${tf("{n} lines in {ms} ms", { n: scan.lines.length, ms: scan.millis })} · ${new Date(result.at).toLocaleTimeString()}` : undefined;

  return (
    <div className="diag-test">
      <Row title="Test augment detection" hint={done ?? "Open an augment choice in game first. Takes one picture and keeps nothing."}>
        <button type="button" className="btn btn-sm" onClick={test} disabled={busy}>
          {tx(busy ? "Reading…" : "Run test")}
        </button>
      </Row>
      {result && !result.payload.ok && (
        <div className="sg-alert" role="alert">
          <Icon name="warning" size={16} />
          <span>{tx(result.payload.error ?? "")}</span>
        </div>
      )}
      {result && scan && (
        <>
          <div className="diag-shot" style={scan.screen && { aspectRatio: `${scan.screen[0]} / ${scan.screen[1]}` }}>
            {scan.preview && <img src={scan.preview} alt={tx("Captured screen (downscaled)")} />}
            <div className="diag-shot-region" style={regionStyle(result.region)}>
              {scan.lines.map((l, i) => (
                <span key={i} className={hits[i] ? "is-hit" : ""} title={hits[i] ? `${l.text} → ${hits[i]}` : l.text} style={regionStyle(l)} />
              ))}
            </div>
            {region !== result.region && <div className="diag-shot-current" style={regionStyle(region)} title={tx("Region after your changes")} />}
          </div>
          <p className="diag-found">
            {result.matches.length ? (
              <>
                <strong>{tx("Augments found:")}</strong> {result.matches.map((m) => `${m.augment.name} (${pct(m.confidence)})`).join(", ")}
              </>
            ) : (
              tx(scan.lines.length ? "It read some text, but no augment name. Check that the area covers the card titles." : "It read no text. The area may be off the cards.")
            )}
          </p>
          {scan.lines.length > 0 && (
            <ol className="diag-lines">
              {scan.lines.map((l, i) => (
                <li key={i} className={hits[i] ? "is-hit" : ""}>
                  {l.text}
                  {hits[i] && ` → ${hits[i]}`}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

export function GamePreviewToggle() {
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    let alive = true;
    let off: (() => void) | undefined;
    void getHudPreview().then((v) => alive && setPreview(v));
    void on<boolean>("hud-preview", (v) => setPreview(!!v)).then((u) => (alive ? (off = u) : u()));
    return () => {
      alive = false;
      off?.();
      void setHudPreview(false);
    };
  }, []);
  return (
    <ToggleRow
      checked={preview}
      onChange={(v) => {
        setPreview(v);
        void setHudPreview(v);
      }}
      title="Show the area in game"
      hint="Draws the area and sample grades over the game. Turns off after 3 minutes."
    />
  );
}
