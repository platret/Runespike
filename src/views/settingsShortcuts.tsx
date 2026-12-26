import { useRef, useState, type KeyboardEvent } from "react";
import { DEFAULT_SETTINGS, KNOWN_HOTKEY_CONFLICTS, actions, getState, useApp } from "../app/store";
import { t, tf } from "../i18n";
import { openShortcuts } from "../ui/Shortcuts";
import { toast } from "../ui/Toasts";
import { Kbd } from "../ui/controls";
import { Icon } from "../ui/icons";
import { keyLabel } from "../ui/keyLabel";
import { ActionRow, Advanced, Block, Group, Row, SectionHead } from "./settingsUi";

type HotkeyField = "hotkeyBig" | "hotkeyHud" | "hotkeyHudEdit" | "hotkeyToggle" | "hotkeyBoard" | "hotkeyPlayers" | "hotkeyBuildPrev" | "hotkeyBuildNext" | "hotkeyScan";

interface Shortcut {
  field: HotkeyField;
  label: string;
  hint: string;
  hold?: boolean;
}

const SHORTCUTS: Shortcut[] = [
  { field: "hotkeyBig", label: "Hold for the full view", hint: "Shows more items and the enemy team while you hold it in game.", hold: true },
  { field: "hotkeyHud", label: "Close or open the overlay", hint: "Hides or shows the item panel over the game." },
  { field: "hotkeyHudEdit", label: "Move the overlay", hint: "Drag, resize or fade it in game. Esc finishes." },
  { field: "hotkeyBuildPrev", label: "Previous build", hint: "Switches between OP.GG builds, in champ select and in game." },
  { field: "hotkeyBuildNext", label: "Next build", hint: "Includes the build against your lane opponent." },
  { field: "hotkeyToggle", label: "Show or hide this window", hint: "Opens Runespike over the game or the League client." },
  { field: "hotkeyBoard", label: "Show or hide the match window", hint: "What to buy, your lane and the gold, on your second monitor." },
  { field: "hotkeyPlayers", label: "Show or hide the players", hint: "Rank, mastery and habits of all ten players. Only works while you play." },
  { field: "hotkeyScan", label: "Read augment cards", hint: "Reads the cards on screen once. ARAM: Mayhem and Arena only." },
];

const CODE_NAMES: Record<string, string> = {
  Space: "Space",
  Tab: "Tab",
  Enter: "Enter",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Insert: "Insert",
  Delete: "Delete",
  PrintScreen: "PrintScreen",
  Pause: "Pause",
  NumpadAdd: "NumAdd",
  NumpadSubtract: "NumSubtract",
  NumpadMultiply: "NumMultiply",
  NumpadDivide: "NumDivide",
  NumpadDecimal: "NumDecimal",
  NumpadEnter: "NumEnter",
};

const CANT_HOLD = /^(PrintScreen|Numpad\D)/;
const LEAGUE_KEY = /^[A-Z0-9]$/;

function keyName(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return `Num${code.slice(6)}`;
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code;
  return CODE_NAMES[code] ?? null;
}

const heldModifiers = (e: KeyboardEvent) => [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter((m): m is string => !!m);

function recordCombo(e: KeyboardEvent, hold: boolean): { combo: string } | { error: string } | null {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph", "OS"].includes(e.key)) return null;
  const key = keyName(e.code);
  if (!key || (hold && CANT_HOLD.test(e.code))) return { error: tf("“{key}” can't be used in a shortcut", { key: e.key }) };
  const mods = heldModifiers(e);
  if (!hold && !mods.length && !/^F\d+$/.test(key) && key !== "`") return { error: t("Add Ctrl, Alt or Shift (F-keys and ` work alone)") };
  return { combo: [...mods, key].join("+") };
}

function warningFor({ hold }: Shortcut, combo: string): string | undefined {
  if (hold && LEAGUE_KEY.test(combo)) return tf("League uses {key} too, so both will react", { key: combo });
  const clash = KNOWN_HOTKEY_CONFLICTS[combo];
  return clash && tf("May clash with {what}", { what: clash });
}

function announce(shortcut: Shortcut, combo: string, others: string[]) {
  const id = "hotkey";
  const label = t(shortcut.label);
  if (!combo) return void toast(`${label}: ${t("shortcut disabled")}`, "info", { id });
  const errors = getState().hotkeyErrors;
  if (errors.length) return void toast(tf("Couldn't register {combo}", { combo: keyLabel(combo) }), "bad", { id, detail: errors[0] });
  if (others.includes(combo))
    return void toast(tf("{combo} is already used by another action", { combo: keyLabel(combo) }), "warn", { id, detail: t("Pick a different combination so both keep working.") });
  const warning = warningFor(shortcut, combo);
  toast(`${label}: ${keyLabel(combo)}`, warning ? "warn" : "good", { id, detail: warning ?? t("Shortcut saved") });
}

function KeybindRow({ shortcut, value, others }: { shortcut: Shortcut; value: string; others: string[] }) {
  const { field, label, hold = false } = shortcut;
  const bigOff = useApp((s) => hold && !s.settings.hudBig);
  const [recording, setRecording] = useState(false);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const btn = useRef<HTMLButtonElement>(null);

  const start = () => {
    if (recording) return;
    setRecording(true);
    setPreview("");
    setError("");
    void actions.suspendHotkeys(true);
  };
  const stop = async (combo?: string) => {
    if (!recording) return;
    setRecording(false);
    setPreview("");
    const changed = combo !== undefined && combo !== value;
    if (changed) await actions.updateSettings({ [field]: combo });
    await actions.suspendHotkeys(false);
    btn.current?.blur();
    if (changed) announce(shortcut, combo, others);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    const mods = heldModifiers(e);
    if (e.key === "Escape" && !mods.length) return void stop();
    if (e.key === "Backspace" && !mods.length) return void stop("");
    const r = recordCombo(e, hold);
    if (!r) return setPreview(mods.length ? `${mods.join("+")}+…` : "");
    if ("error" in r) return setError(r.error);
    void stop(r.combo);
  };

  const duplicate = !!value && others.includes(value);
  const warning = value ? warningFor(shortcut, value) : undefined;
  const problem = recording ? error : duplicate ? t("Same shortcut as another action") : warning;
  const hint = bigOff ? "The full view is turned off on the Overlay page." : shortcut.hint;

  return (
    <Row title={label} hint={problem ? <span className={duplicate && !recording ? "bad" : "sg-warn"}>{problem}</span> : hint}>
      <button
        ref={btn}
        type="button"
        className={`kb-btn ${recording ? "recording" : ""}`}
        onClick={start}
        onKeyDown={onKeyDown}
        onBlur={() => void stop()}
        aria-label={`${t(label)}: ${value ? keyLabel(value) : t("not set")}. ${t("Click to change.")}`}
      >
        {recording ? <span className="kb-rec">{preview || t(hold ? "Press a key…" : "Press keys…")}</span> : <Kbd>{value}</Kbd>}
      </button>
    </Row>
  );
}

function resetShortcuts() {
  const defaults = Object.fromEntries(SHORTCUTS.map(({ field }) => [field, DEFAULT_SETTINGS[field]]));
  void actions.updateSettings(defaults).then(() => {
    const [error] = getState().hotkeyErrors;
    if (error) toast(t("Couldn't register the default shortcuts"), "bad", { id: "hotkey", detail: error });
    else toast(t("Shortcuts reset to defaults"), "good", { id: "hotkey" });
  });
}

export function ShortcutsSection() {
  const settings = useApp((s) => s.settings);
  const errors = useApp((s) => s.hotkeyErrors);
  const mine = new Set(SHORTCUTS.map(({ field }) => settings[field]));
  return (
    <>
      <SectionHead
        title="Shortcuts"
        sub={
          <>
            {t("Click a shortcut, then press the new keys.")} <Kbd>Esc</Kbd> {t("cancels,")} <Kbd>Backspace</Kbd> {t("clears it.")}
          </>
        }
      />
      <Group note="They work in game too. A single key only counts while League or Runespike is in front.">
        {SHORTCUTS.map((shortcut) => (
          <KeybindRow key={shortcut.field} shortcut={shortcut} value={settings[shortcut.field]} others={SHORTCUTS.filter((o) => o !== shortcut).map((o) => settings[o.field])} />
        ))}
        {errors.length > 0 && (
          <Block>
            <div className="sg-alert" role="alert">
              <Icon name="warning" size={16} />
              <span>{errors.join(" ")}</span>
            </div>
          </Block>
        )}
      </Group>
      <Group>
        <ActionRow title="Keys inside this window" hint="Search, move between tabs, close dialogs." label="Show the list" onClick={openShortcuts} />
        <ActionRow
          title="Reset shortcuts"
          hint="Puts all five back to their defaults."
          label="Reset"
          disabled={SHORTCUTS.every(({ field }) => settings[field] === DEFAULT_SETTINGS[field])}
          onClick={resetShortcuts}
        />
      </Group>
      <Advanced label="Shortcuts to avoid">
        <Block search="Shortcuts to avoid">
          <p className="sg-hint">{t("These already do something in League, Windows or another overlay.")}</p>
          <ul className="sg-pairs">
            {Object.entries(KNOWN_HOTKEY_CONFLICTS).map(([combo, what]) => (
              <li key={combo} className={mine.has(combo) ? "is-hit" : ""}>
                <Kbd>{combo}</Kbd>
                <span>{what}</span>
              </li>
            ))}
          </ul>
        </Block>
      </Advanced>
    </>
  );
}
