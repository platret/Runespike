import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { Icon, type IconName } from "./icons";
import "./action-menu.css";

interface MenuAction {
  label: string;
  hint?: string;
  icon?: IconName;
  danger?: boolean;
  run: () => void;
}

export interface MenuGroup {
  title?: string;
  actions: MenuAction[];
}

export function ActionMenu({
  label,
  groups,
  align = "right",
  up = false,
  triggerRef,
}: {
  label: string;
  groups: MenuGroup[];
  align?: "left" | "right";
  up?: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const [open, setOpen] = useState<"first" | "last" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const own = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? own;
  const id = useId();
  const items = () => Array.from(root.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);

  useEffect(() => {
    if (!open) return;
    items().at(open === "last" ? -1 : 0)?.focus();
    root.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(null);
      trigger.current?.focus();
    };
    document.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, trigger]);

  const onMenuKey = (e: ReactKeyboardEvent) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const to = (n: number) => {
      e.preventDefault();
      list[(n + list.length) % list.length]?.focus();
    };
    if (e.key === "ArrowDown") to(at + 1);
    else if (e.key === "ArrowUp") to(at < 0 ? -1 : at - 1);
    else if (e.key === "Home") to(0);
    else if (e.key === "End") to(-1);
    else if (e.key === "Tab") setOpen(null);
  };

  return (
    <div className={open ? "dd is-open" : "dd"} ref={root}>
      <button
        ref={trigger}
        type="button"
        className="dd-trigger"
        aria-haspopup="menu"
        aria-expanded={!!open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(open ? null : "first")}
        onKeyDown={(e) => {
          if (open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
          e.preventDefault();
          setOpen(e.key === "ArrowUp" ? "last" : "first");
        }}
      >
        {label}
        <Icon name={up ? "chevronUp" : "chevronDown"} size={14} className="dd-chev" />
      </button>
      {open && (
        <div id={id} className={`dd-menu dd-${align} ${up ? "amenu-up" : ""}`} role="menu" aria-label={label} onKeyDown={onMenuKey}>
          {groups.map((g, i) => (
            <Fragment key={g.title ?? i}>
              {i > 0 && !g.title && <div className="amenu-sep" role="separator" />}
              {g.title && (
                <div className="amenu-title" aria-hidden="true">
                  {g.title}
                </div>
              )}
              {g.actions.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={`dd-opt amenu-item ${a.danger ? "bad" : ""}`}
                  onClick={() => {
                    setOpen(null);
                    trigger.current?.focus();
                    a.run();
                  }}
                >
                  {a.icon && <Icon name={a.icon} size={16} />}
                  <span className="dd-opt-text">
                    <span className="dd-opt-label">{a.label}</span>
                    {a.hint && <span className="dd-opt-hint">{a.hint}</span>}
                  </span>
                </button>
              ))}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
