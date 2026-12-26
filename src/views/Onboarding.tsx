import { useEffect, useRef, useState, type ReactNode } from "react";
import { actions, useApp } from "../app/store";
import { LANGUAGES, t, tf, type Lang } from "../i18n";
import { Dropdown } from "../ui/Dropdown";
import { LogoMark, LogoWord } from "../ui/LogoMark";
import { CheckRow, QuickToggles, useWindowCheck } from "../ui/QuickSetup";
import { Kbd, Toggle } from "../ui/controls";
import { Icon, type IconName } from "../ui/icons";
import "./onboarding.css";

const STEPS = 3;

const POINTS: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: "build", title: "Your next item", text: "The best buy for this game, next to your items" },
  { icon: "enemies", title: "Your lane opponent", text: "What to dodge and when to go in" },
  { icon: "window", title: "Everyone in the game", text: "Both teams on your second monitor" },
];

const finish = () => void actions.updateSettings({ onboarded: true });

function trySample() {
  finish();
  actions.setDemoStage("game");
}

function Welcome() {
  const language = useApp((s) => s.settings.language);
  return (
    <>
      <LogoMark size={148} />
      <h1 className="ob-word">
        <LogoWord height={64} />
      </h1>
      <p className="ob-lead">{t("Know what to buy next while you play League.")}</p>
      <ul className="ob-points">
        {POINTS.map((p) => (
          <li key={p.title}>
            <Icon name={p.icon} size={22} />
            <strong>{t(p.title)}</strong>
            <span>{t(p.text)}</span>
          </li>
        ))}
      </ul>
      <Dropdown<Lang> label="Language" value={language} options={LANGUAGES} onChange={(v) => void actions.updateSettings({ language: v })} />
    </>
  );
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <header className="ob-head">
      <LogoMark size={56} />
      <h1>{t(title)}</h1>
      <p>{t(sub)}</p>
    </header>
  );
}

function Setup() {
  const autoUpdate = useApp((s) => s.settings.autoUpdate);
  const league = useWindowCheck();
  return (
    <>
      <Head title="Set it up" sub="You can change all of this later in Settings." />
      <div className="panel ob-toggles">
        <QuickToggles />
        <Toggle checked={autoUpdate} onChange={(v) => void actions.updateSettings({ autoUpdate: v })} label="Update automatically" sub="New versions come from GitHub." />
      </div>
      <ul className="panel card-flush rows">
        <CheckRow check={league} />
      </ul>
    </>
  );
}

function Ready() {
  const s = useApp((st) => st.settings);
  const keys = [
    { combo: s.hudBig ? s.hotkeyBig : "", label: "Hold for the full view" },
    { combo: s.hotkeyHud, label: "Close or open the overlay" },
    { combo: s.hotkeyBoard, label: "Show or hide the match window" },
    { combo: s.hotkeyPlayers, label: "Show or hide the players" },
    { combo: s.hotkeyToggle, label: "Show or hide this window" },
  ].filter((k) => k.combo);
  return (
    <>
      <Head title="You're ready" sub="Start a game and Runespike does the rest." />
      <dl className="panel card-flush ob-keys">
        {keys.map((k) => (
          <div key={k.label}>
            <dt>{t(k.label)}</dt>
            <dd>
              <Kbd>{k.combo}</Kbd>
            </dd>
          </div>
        ))}
      </dl>
      <p className="ob-fair">
        <Icon name="shield" size={18} />
        {t("It never reads game memory, never clicks or types for you and never buys items.")}
      </p>
    </>
  );
}

const BODY: Array<() => ReactNode> = [Welcome, Setup, Ready];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const page = useRef<HTMLElement>(null);
  const Body = BODY[step];
  const last = step === STEPS - 1;
  useEffect(() => page.current?.focus({ preventScroll: true }), [step]);
  return (
    <main className="ob" ref={page} tabIndex={-1} data-step={step + 1} aria-label={t("Welcome to Runespike")}>
      <div className="ob-body" key={step}>
        <Body />
      </div>
      <footer className="ob-foot">
        {step > 0 ? (
          <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>
            {t("Back")}
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={finish}>
            {t("Skip")}
          </button>
        )}
        <span className="ob-steps" role="img" aria-label={tf("Step {n} of {total}", { n: step + 1, total: STEPS })}>
          {BODY.map((_, i) => (
            <i key={i} className={i === step ? "on" : undefined} />
          ))}
        </span>
        <span className="ob-next">
          {last && (
            <button type="button" className="btn" onClick={trySample}>
              {t("See a sample game")}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => (last ? finish() : setStep(step + 1))}>
            {t(last ? "Done" : step ? "Continue" : "Get started")}
          </button>
        </span>
      </footer>
    </main>
  );
}
