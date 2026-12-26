import { t } from "../i18n";

export interface SectionTab<T extends string> {
  id: T;
  label: string;
}

export function SectionTabs<T extends string>({
  sections,
  value,
  onChange,
  label,
  idPrefix = "st",
  panels = false,
  className = "",
}: {
  sections: Array<SectionTab<T>>;
  value: T;
  onChange: (s: T) => void;
  label: string;
  idPrefix?: string;
  panels?: boolean;
  className?: string;
}) {
  const move = (from: HTMLElement, dir: number) => {
    const i = sections.findIndex((s) => s.id === value);
    const next = sections[(i + dir + sections.length) % sections.length];
    onChange(next.id);
    requestAnimationFrame(() => from.querySelector<HTMLElement>(`[data-section="${next.id}"]`)?.focus());
  };
  return (
    <div
      className={`sec-tabs ${className}`.trim()}
      role="tablist"
      aria-label={t(label)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          move(e.currentTarget, e.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      {sections.map((s) => (
        <button
          key={s.id}
          type="button"
          role="tab"
          id={`${idPrefix}-${s.id}-tab`}
          aria-controls={panels ? s.id : undefined}
          aria-selected={value === s.id}
          tabIndex={value === s.id ? 0 : -1}
          data-section={s.id}
          className={`sec-tab ${value === s.id ? "active" : ""}`}
          onClick={() => onChange(s.id)}
        >
          {t(s.label)}
        </button>
      ))}
    </div>
  );
}
