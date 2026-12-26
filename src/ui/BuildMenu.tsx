import { useEffect, useRef, useState, type ReactNode } from "react";
import { actions, type Derived } from "../app/store";
import { t as tx } from "../i18n";
import { te } from "../i18nText";
import { sourceOptions } from "./DataSourceBar";
import { ShareBuildItems } from "./ShareBuild";
import { RoleSelect } from "./championControls";
import { ARCHETYPE_LABEL } from "./format";
import { Icon } from "./icons";
import "./build-menu.css";

interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
  badge?: ReactNode;
}

function Choices<T extends string>({ title, value, options, onChange }: { title: string; value?: T; options: Choice<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="bm-group" role="radiogroup" aria-label={tx(title)}>
      <p className="bm-title">{tx(title)}</p>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className="bm-item" title={o.hint && tx(o.hint)} onClick={() => onChange(o.value)}>
          {tx(o.label)}
          {o.badge}
          {o.value === value && <Icon name="check" size={14} className="bm-check" />}
        </button>
      ))}
    </div>
  );
}

export function styleAdvice(d: Derived) {
  const rec = d.advice.find((a) => a.variantId && d.variants.some((v) => v.id === a.variantId));
  const variant = rec && d.variants.find((v) => v.id === rec.variantId);
  return rec && variant ? { rec, variant } : undefined;
}

export function BuildMenu({ d, embedded = false }: { d: Derived; embedded?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const base = d.baseChampion;
  useEffect(() => {
    if (!open) return;
    root.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, [open]);
  if (!base) return null;
  const advised = styleAdvice(d)?.variant.id;
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div
      className="bm"
      ref={root}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => {
        if (!open || e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <button ref={trigger} type="button" className="btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {tx("More")}
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="pop bm-pop" role="dialog" aria-label={tx("More build options")}>
          {embedded && d.gameMode === "sr" && (
            <div className="bm-role">
              <p className="bm-title">{tx("Role")}</p>
              <RoleSelect d={d} />
            </div>
          )}
          {d.variants.length > 1 && (
            <Choices
              title="Build style"
              value={d.variant?.id}
              onChange={(id) => void actions.setBuildStyle(base.id, id)}
              options={d.variants.map((v) => ({
                value: v.id,
                label: v.label,
                hint: v.blurb ?? ARCHETYPE_LABEL[v.archetype],
                badge: v.id === advised ? <span className="badge">{tx("Fits this game")}</span> : undefined,
              }))}
            />
          )}
          {d.source && <Choices title="Data source" value={d.source.selected} onChange={(id) => void actions.setDataSource(d.gameMode, id)} options={sourceOptions(d)} />}
          <div className="bm-group">
            <ShareBuildItems d={d} onDone={close} />
            {embedded && (
              <button
                type="button"
                className="bm-item"
                onClick={() => {
                  actions.setChampSection("guide");
                  actions.setTab("build");
                }}
              >
                {tx("Open the champion guide")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function StyleNote({ d }: { d: Derived }) {
  const advice = styleAdvice(d);
  const id = d.baseChampion?.id;
  if (!advice || !id || advice.variant.id === d.variant?.id) return null;
  return (
    <div className="note" title={te(advice.rec.text)}>
      <p className="note-text">
        <strong>{te(advice.rec.title)}</strong> {te(advice.rec.text)}
      </p>
      <button type="button" className="btn btn-sm" onClick={() => void actions.setBuildStyle(id, advice.variant.id)}>
        {tx("Use")} {advice.variant.label}
      </button>
    </div>
  );
}
