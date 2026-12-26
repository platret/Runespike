import { createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { t as tr, tn } from "../i18n";
import { ControlLabelCtx } from "../ui/controls";
import { Icon } from "../ui/icons";

export function useDebounced<T>(value: T, commit: (v: T) => void, ms = 200): [T, (v: T) => void] {
  const [local, setLocal] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => setLocal(value), [value]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const change = (v: T) => {
    setLocal(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => commitRef.current(v), ms);
  };
  return [local, change];
}

export const SearchingCtx = createContext(false);

export type SettingsSection = "general" | "hotkeys" | "appearance" | "client" | "detection" | "data" | "diagnostics" | "about" | "overlay";

let pending: SettingsSection | null = null;
const SECTION_EVENT = "nexis:settings-section";

export function openSettingsSection(s: SettingsSection) {
  pending = s;
  window.dispatchEvent(new CustomEvent(SECTION_EVENT, { detail: s }));
}
export function takePendingSection(): SettingsSection | null {
  const s = pending;
  pending = null;
  return s;
}
export function onSettingsSection(fn: (s: SettingsSection) => void): () => void {
  const h = (e: Event) => {
    pending = null;
    fn((e as CustomEvent<SettingsSection>).detail);
  };
  window.addEventListener(SECTION_EVENT, h);
  return () => window.removeEventListener(SECTION_EVENT, h);
}

export function SectionHead({ title, sub }: { title: string; sub: ReactNode }) {
  return (
    <header className="sg-head">
      <h2 className="sg-head-title">{tr(title)}</h2>
      <p className="sg-head-sub">{tn(sub)}</p>
    </header>
  );
}

export function Group({ title, extra, note, children, className = "" }: { title?: string; extra?: ReactNode; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`sg-group ${className}`}>
      {(title || extra) && (
        <div className="sg-group-head">
          {title && <h3 className="sg-group-title">{tr(title)}</h3>}
          {extra}
        </div>
      )}
      <div className="sg-box">{children}</div>
      {note && <p className="sg-note">{tn(note)}</p>}
    </section>
  );
}

function Tip({ text, focusable }: { text: string; focusable?: boolean }) {
  return (
    <span className="sg-tip" title={tr(text)} tabIndex={focusable ? 0 : undefined} role="img" aria-label={tr(text)}>
      <Icon name="info" size={14} />
    </span>
  );
}

export function Row({
  title,
  hint,
  tip,
  children,
  sub,
  stack,
  className = "",
}: {
  title: ReactNode;
  hint?: ReactNode;
  tip?: string;
  children?: ReactNode;
  sub?: boolean;
  stack?: boolean;
  className?: string;
}) {
  const titleId = useId();
  return (
    <div className={`sg-row ${sub ? "is-sub" : ""} ${stack ? "is-stack" : ""} ${className}`} data-search={tip ? tr(tip) : undefined}>
      <div className="sg-text">
        <span className="sg-title" id={titleId}>
          {tn(title)}
          {tip && <Tip text={tip} focusable />}
        </span>
        {hint && <span className="sg-hint">{tn(hint)}</span>}
      </div>
      {children !== undefined && (
        <div className="sg-control">
          <ControlLabelCtx.Provider value={titleId}>{children}</ControlLabelCtx.Provider>
        </div>
      )}
    </div>
  );
}

export function Block({ children, search, className = "" }: { children: ReactNode; search?: string; className?: string }) {
  return (
    <div className={`sg-row sg-block ${className}`} data-search={search ? tr(search) : undefined}>
      {children}
    </div>
  );
}

export function Advanced({ children, label = "Advanced" }: { children: ReactNode; label?: string }) {
  const searching = useContext(SearchingCtx);
  const [open, setOpen] = useState(false);
  const shown = open || searching;
  return (
    <section className="sg-group">
      <button type="button" className="sg-adv-btn" aria-expanded={shown} onClick={() => setOpen(!open)} disabled={searching}>
        <Icon name="chevronDown" size={16} className="sg-adv-chev" />
        {tr(label)}
      </button>
      {shown && <div className="sg-box">{children}</div>}
    </section>
  );
}

export function ActionRow({ title, hint, label, onClick, disabled, danger }: { title: string; hint: ReactNode; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Row title={title} hint={hint}>
      <button type="button" className={`btn btn-sm ${danger ? "btn-danger" : ""}`} disabled={disabled} onClick={onClick}>
        {tr(label)}
      </button>
    </Row>
  );
}

export function Range({
  value,
  min,
  max,
  step,
  format,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  label: string;
}) {
  return (
    <span className="sg-range">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={tr(label)}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <span className="sg-range-val tnum">{format(value)}</span>
    </span>
  );
}

export function RangeRow(props: { title: string; hint?: string; tip?: string; sub?: boolean } & Omit<Parameters<typeof Range>[0], "label">) {
  const { title, hint, tip, sub, ...range } = props;
  return (
    <Row title={title} hint={hint} tip={tip} sub={sub}>
      <Range {...range} label={title} />
    </Row>
  );
}

export function ToggleRow({ title, hint, tip, checked, onChange, sub }: { title: ReactNode; hint?: ReactNode; tip?: string; checked: boolean; onChange: (v: boolean) => void; sub?: boolean }) {
  const id = useId();
  return (
    <label className={`sg-row sg-toggle ${sub ? "is-sub" : ""}`} data-search={tip ? tr(tip) : undefined}>
      <span className="sg-text">
        <span className="sg-title">
          <span id={id}>{tn(title)}</span>
          {tip && <Tip text={tip} />}
        </span>
        {hint && (
          <span className="sg-hint" id={`${id}h`}>
            {tn(hint)}
          </span>
        )}
      </span>
      <span className="sg-control">
        <button type="button" role="switch" aria-checked={checked} aria-labelledby={id} aria-describedby={hint ? `${id}h` : undefined} className={`switch ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}>
          <span className="switch-knob" />
        </button>
      </span>
    </label>
  );
}
