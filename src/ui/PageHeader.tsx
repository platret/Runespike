import type { ReactNode } from "react";
import { t, tf } from "../i18n";
import { relativeDate } from "./format";

export function PageHeader({
  title,
  sub,
  updatedAt,
  children,
  className = "",
}: {
  title: string;
  sub?: ReactNode;
  updatedAt?: number;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`page-head ${className}`.trim()}>
      <div className="page-head-text">
        <h1 className="page-title">{t(title)}</h1>
        {(sub || updatedAt) && (
          <p className="page-sub">
            {sub && <span className="page-sub-text">{typeof sub === "string" ? t(sub) : sub}</span>}
            {updatedAt ? (
              <span className="page-updated" title={new Date(updatedAt).toLocaleString()}>
                {tf("Updated {t}", { t: relativeDate(new Date(updatedAt).toISOString()) })}
              </span>
            ) : null}
          </p>
        )}
      </div>
      {children && <div className="page-head-extra">{children}</div>}
    </header>
  );
}
