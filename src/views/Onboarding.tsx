import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { applyChoices, currentChoices, type SetupChoices } from "../app/setup";
import { actions, getState, useApp } from "../app/store";
import type { BuyStep } from "../engine/pickTypes";
import { findItem } from "../engine/staticData";
import type { StaticData } from "../engine/types";
import { LANGUAGES, t, tf, type Lang } from "../i18n";
import { BuySteps } from "../ui/BuySteps";
import { Dropdown } from "../ui/Dropdown";
import { LogoMark, LogoWord } from "../ui/LogoMark";
import { CheckRow, useWindowCheck } from "../ui/QuickSetup";
import { Kbd, Toggle } from "../ui/controls";
import { Icon, type IconName } from "../ui/icons";
import "./onboarding.css";

const POINTS: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: "build", title: "Your next item", text: "The best buy for this game, piece by piece" },
  { icon: "enemies", title: "Your lane opponent", text: "What to dodge and when to go in" },
  { icon: "user", title: "Everyone in the game", text: "Rank, mastery and habits of all ten players" },
];

interface Choice {
  key: keyof SetupChoices;
  label: string;
  sub: string;
}

const GROUPS: Array<{ title: string; list: Choice[] }> = [
  {
    title: "Starts by itself",
    list: [
      { key: "autostart", label: "Launch with Windows", sub: "Waits in the tray" },
      { key: "openWithLeague", label: "Open with League", sub: "Comes up with the League client" },
      { key: "autoUpdate", label: "Update automatically", sub: "Your settings stay as they are" },
    ],
  },
  {
    title: "In your games",
    list: [
      { key: "overlay", label: "Overlay in game", sub: "Your next item, over the game" },
      { key: "matchWindow", label: "Match window", sub: "Both teams on your second monitor" },
      { key: "runesAndItems", label: "Set runes and items for me", sub: "When you lock in a champion" },
      { key: "campTimers", label: "Camp timers on the minimap", sub: "Turns on League's own timers" },
    ],
  },
];

const finish = () => void actions.updateSettings({ onboarded: true, setupDone: true });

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

function Setup({ choices, first, onChange }: { choices: SetupChoices; first: boolean; onChange: (c: SetupChoices) => void }) {
  const league = useWindowCheck();
  return (
    <>
      <Head title="Set it up" sub={first ? "Everything we recommend is on. Switch off what you don't want." : "You can change all of this later in Settings."} />
      <div className="ob-groups">
        {GROUPS.map((g) => (
          <section key={g.title} className="panel" aria-label={t(g.title)}>
            <h2>{t(g.title)}</h2>
            {g.list.map((c) => (
              <Toggle key={c.key} checked={choices[c.key]} onChange={(on) => onChange({ ...choices, [c.key]: on })} label={c.label} sub={c.sub} />
            ))}
          </section>
        ))}
      </div>
      <ul className="panel card-flush rows">
        <CheckRow check={league} />
      </ul>
    </>
  );
}

function sampleSteps(data: StaticData): BuyStep[] {
  const [part, item, boots] = ["Serrated Dirk", "The Collector", "Berserker's Greaves"].map((name) => findItem(data, name));
  if (!part || !item || !boots) return [];
  const step = (i: typeof part, price: number, now = false): BuyStep => ({ id: i.id, name: i.name, icon: i.icon, cost: i.cost, price, kind: "item", now });
  return [step(part, part.cost, true), step(item, item.cost - part.cost), step(boots, boots.cost)];
}

function Tour() {
  const s = useApp((st) => st.settings);
  const data = useApp((st) => st.data);
  const steps = useMemo(() => (data ? sampleSteps(data) : []), [data]);
  const moments: Array<{ icon: IconName; title: string; text: string; key?: string }> = [
    { icon: "swap", title: "Champ select", text: "Counters for every lane, and who your teammates are" },
    { icon: "user", title: "Loading screen", text: "Rank, mastery, form and duos of all ten players", key: s.hotkeyPlayers },
    { icon: "trendUp", title: "In game", text: "What to buy, and how you do against your lane and your rank", key: s.hotkeyBoard },
    ...(s.hudBig ? [{ icon: "coin" as const, title: "While you hold it", text: "The full view, with the gold lead of every lane", key: s.hotkeyBig }] : []),
  ];
  return (
    <>
      <Head title="Your game, step by step" sub="Runespike shows the right thing at the right moment." />
      {steps.length > 0 && (
        <div className="panel ob-buy">
          <p>{t("It tells you each small buy, and changes with your gold and the enemy's items.")}</p>
          <BuySteps list={steps} />
        </div>
      )}
      <ol className="panel card-flush ob-moments">
        {moments.map((m) => (
          <li key={m.title}>
            <Icon name={m.icon} size={20} />
            <span>
              <strong>{t(m.title)}</strong>
              <span>{t(m.text)}</span>
            </span>
            {m.key ? <Kbd>{m.key}</Kbd> : <span className="badge">{t("Opens by itself")}</span>}
          </li>
        ))}
      </ol>
    </>
  );
}

function Ready() {
  const s = useApp((st) => st.settings);
  const keys = [
    { combo: s.hotkeyHud, label: "Close or open the overlay" },
    { combo: s.hotkeyHudEdit, label: "Move the overlay" },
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

const STEPS = ["welcome", "setup", "tour", "ready"] as const;

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [first] = useState(() => !getState().settings.setupDone);
  const [choices, setChoices] = useState<SetupChoices | null>(null);
  const page = useRef<HTMLElement>(null);
  const last = step === STEPS.length - 1;
  useEffect(() => page.current?.focus({ preventScroll: true }), [step]);
  useEffect(() => void currentChoices(getState().settings).then(setChoices), []);
  const next = () => {
    if (last) return finish();
    if (STEPS[step] === "setup" && choices) void applyChoices(choices, getState().settings);
    setStep(step + 1);
  };
  const body: Record<(typeof STEPS)[number], ReactNode> = {
    welcome: <Welcome />,
    setup: choices && <Setup choices={choices} first={first} onChange={setChoices} />,
    tour: <Tour />,
    ready: <Ready />,
  };
  return (
    <main className="ob" ref={page} tabIndex={-1} data-step={step + 1} aria-label={t("Welcome to Runespike")}>
      <div className="ob-body" key={step}>
        {body[STEPS[step]!]}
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
        <span className="ob-steps" role="img" aria-label={tf("Step {n} of {total}", { n: step + 1, total: STEPS.length })}>
          {STEPS.map((id, i) => (
            <i key={id} className={i === step ? "on" : undefined} />
          ))}
        </span>
        <span className="ob-next">
          {last && (
            <button type="button" className="btn" onClick={trySample}>
              {t("See a sample game")}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={next}>
            {t(last ? "Done" : step ? "Continue" : "Get started")}
          </button>
        </span>
      </footer>
    </main>
  );
}
