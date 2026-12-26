import { Component, type ReactNode } from "react";
import { actions } from "../app/store";
import { diagNote } from "../bridge";
import { t } from "../i18n";
import { Icon } from "./icons";

/** Keeps one broken view from blanking the whole overlay. */
export class ErrorBoundary extends Component<{ children: ReactNode; label: string; retryOn?: unknown }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  noted = "";

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.warn(`[nexis] ${this.props.label} view crashed:`, error);
    const note = `${this.props.label} page crashed: ${error.message}`.slice(0, 240);
    if (note !== this.noted) diagNote("ui", (this.noted = note));
  }

  componentDidUpdate(prev: { retryOn?: unknown }) {
    if (this.state.error && prev.retryOn !== this.props.retryOn) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="center-state">
        <div className="error-card" role="alert">
          <span className="error-icon">
            <Icon name="warning" size={22} />
          </span>
          <h2>{t("This page hit a problem")}</h2>
          <p>{t("Something on this page didn't work as expected. Try again, or go back to Play.")}</p>
          <details className="error-details">
            <summary>{t("Details")}</summary>
            <code>{this.state.error.message}</code>
          </details>
          <div className="error-actions">
            <button type="button" className="btn btn-primary" onClick={() => this.setState({ error: null })}>
              <Icon name="refresh" size={14} />
              {t("Try again")}
            </button>
            {this.props.label !== "home" && (
              <button type="button" className="btn" onClick={() => actions.setTab("home")}>
                <Icon name="play" size={14} />
                {t("Go to Play")}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
