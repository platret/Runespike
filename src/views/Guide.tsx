import { Fragment, Suspense, lazy, useEffect, useMemo, useState, type CSSProperties } from "react";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { actions, useChampionDetail, useChampionSpells, useDerived, type Derived } from "../app/store";
import { counterCard } from "../engine/counterplay";
import type { ChampionGuide, CoachAdvice } from "../engine/guide";
import { championProfile, type ChampionProfile } from "../engine/guideFacts";
import type { GameModeKind } from "../engine/mode";
import type { Archetype, Champion, ChampionSpell } from "../engine/types";
import { APHELIOS_INFO, STANDARD_BURNS, pairNote, simulateBurns } from "../data/aphelios";
import { STACK_PLANS } from "../data/stackGoals";
import { CounterCard } from "../ui/CounterCard";
import { Section, Segmented } from "../ui/controls";
import { ARCHETYPE_LABEL } from "../ui/format";
import { AbilityTip } from "../ui/GameTips";
import { GameIcon } from "../ui/GameIcon";
import { Icon, type IconName } from "../ui/icons";
import { ChampionHero } from "./ChampionHero";
import { About, Abilities, EnemySummary, PowerCurve, QuickFacts, Tips, Traits } from "./GuidePanels";
import "./guide.css";

const GuideStart = lazy(() => import("./GuideStart").then((m) => ({ default: m.GuideStart })));

type FightKind = keyof NonNullable<ChampionGuide["fights"]>;
type MechSection = NonNullable<ChampionGuide["mechanics"]>[number];
const FIGHTS: Array<{ id: FightKind; label: string }> = [
  { id: "teamfight", label: "Teamfight" },
  { id: "poke", label: "Poke" },
  { id: "dive", label: "Dive" },
  { id: "skirmish", label: "Skirmish" },
];

const splitKeys = (keys: string) =>
  keys
    .split(/\s*(?:→|->)\s*/)
    .map((k) => k.trim())
    .filter(Boolean);

const sentences = (t: string) =>
  t
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((x) => x.trim())
    .filter(Boolean);

const ARAM_ONLY = /\bARAM\b|Howling Abyss|[Hh]ealth relic|\b[Nn]o recall|can't recall/;

function forMode(text: string, mode: GameModeKind): string {
  if (mode === "aram" || mode === "mayhem") return text;
  return sentences(text.replace(/\bARAM (?=fights?\b)/g, ""))
    .filter((s) => !ARAM_ONLY.test(s))
    .join(" ");
}

const ARCHETYPE_TIPS: Record<Archetype, string[]> = {
  mage_burst: [
    "Hold your full combo for a priority target: burst is wasted on the frontline.",
    "Land your longest-range spell first, then commit.",
    "Mana and cooldowns are your health bar; back off between rotations instead of trading autos.",
  ],
  mage_poke: [
    "Win the fight before it starts: chip HP from max range while the enemy walks up.",
    "Stand behind your frontline and never be the closest champion to the enemy team.",
    "Keep zoning with your spells, so the enemy can't walk up for free.",
  ],
  mage_dps: [
    "You scale with fight length: stay alive in the middle of the brawl rather than all-in early.",
    "Position on the flank so your area damage hits multiple targets at once.",
    "Build at least one defensive item: your damage only counts while you're standing.",
  ],
  ap_assassin: [
    "Wait for the key crowd control to be used before diving the backline.",
    "Target the squishiest carry: enchanters and marksmen die to a single rotation.",
    "Plan the exit before you jump in.",
  ],
  ap_bruiser: [
    "Engage when your sustain and damage-over-time can outlast their burst.",
    "Stick to the closest high-value target instead of chasing deep into their team.",
    "Your survivability ramps with items: play patient early, dominant late.",
  ],
  ap_onhit: [
    "Auto-attacks are your damage: stay in range of a target and keep attacking.",
    "Kite backwards while hitting divers: on-hit rewards uptime over burst.",
    "Pick fights after the enemy's engage cooldowns are down.",
  ],
  adc_crit: [
    "Hit the closest safe target: damage on the frontline still wins fights.",
    "Stay at max range and let your frontline absorb the first wave of crowd control.",
    "Your power spikes on each crit item; avoid coin-flip fights before them.",
  ],
  adc_onhit: [
    "Keep attacking whatever is in range: on-hit damage shreds tanks over time.",
    "Kite back while auto-attacking divers instead of running away.",
    "Peel for yourself with positioning; you have no burst to save you.",
  ],
  adc_caster: [
    "Weave spells between auto-attacks for maximum damage on every rotation.",
    "Poke with abilities in the downtime, then commit with your full kit.",
    "Spells give you range: use it to deal damage without stepping forward.",
  ],
  ad_assassin: [
    "Look for enemies walking alone, away from their team.",
    "Wait for the enemy's peel and crowd control before going in.",
    "Lethality falls off against tanks: end fights by deleting a carry.",
  ],
  bruiser: [
    "You're a front-to-back fighter: engage the closest target and keep sustaining.",
    "Don't go in first against heavy crowd control: follow your tank's engage.",
    "Healing reduction from the enemy is your biggest weakness: respect it.",
  ],
  tank: [
    "Start the fights: your engage creates the space your carries need.",
    "Peel for your backline when divers jump in: that matters more than chasing.",
    "Absorb the enemy's skillshots and crowd control so your carries don't have to.",
  ],
  enchanter: [
    "Your shields and heals win fights: stay close to your highest-damage ally.",
    "Hold crowd control for divers rather than using it to start fights.",
    "Ability haste and heal/shield power multiply your impact; avoid all-damage builds.",
  ],
};

const MELEE_CARRY_TIPS = [
  "Don't go in first: wait until the enemy's main crowd control is used.",
  "Pick a target you can stay on, and know your way out before you start.",
  "Your power spikes on each finished item; avoid coin-flip fights before them.",
];

const WEAPONS = [
  { name: "Calibrum", kind: "Rifle", role: "Long-range marks: poke and finish from afar." },
  { name: "Severum", kind: "Scythe pistol", role: "Lifesteal and rapid fire: survive dives." },
  { name: "Gravitum", kind: "Cannon", role: "Slows, then roots everything it marked." },
  { name: "Infernum", kind: "Flamethrower", role: "Cone splash: your teamfight damage." },
  { name: "Crescendum", kind: "Chakram", role: "Sentry turret and point-blank damage." },
] as const;
const WEAPON_RE = new RegExp(`\\b(${WEAPONS.map((w) => w.name).join("|")})\\b`, "g");

function Weapon({ name }: { name: keyof typeof APHELIOS_INFO }) {
  return (
    <span className="gd-weapon" style={{ "--w": APHELIOS_INFO[name].color } as CSSProperties}>
      {name}
    </span>
  );
}

function Rich({ text, weapons }: { text: string; weapons: boolean }) {
  if (!weapons) return <>{text}</>;
  return (
    <>
      {text.split(WEAPON_RE).map((p, i) => {
        const w = WEAPONS.find((x) => x.name === p);
        return w ? <Weapon key={i} name={w.name} /> : <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

function Terms({ title, items, weapons }: { title: string; items: Array<{ name: string; text: string }>; weapons: boolean }) {
  return (
    <div className="gd-terms">
      <h3>{title}</h3>
      <dl>
        {items.map((it) => (
          <Fragment key={it.name}>
            <dt>
              <Rich text={it.name} weapons={weapons} />
            </dt>
            <dd>
              <Rich text={it.text} weapons={weapons} />
            </dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}

function Mechanics({ g, champ }: { g: ChampionGuide; champ: string }) {
  const sections = g.mechanics ?? [];
  const aphelios = champ === "Aphelios";
  if (!sections.length && !aphelios) return null;
  const guns: MechSection | undefined = aphelios ? sections.find((s) => /^weapons/i.test(s.title)) : undefined;
  return (
    <Section title="How the champion works">
      <div className="panel gd-mech">
        {aphelios && (
          <Terms
            title={tx("The five weapons, in order. The empty one goes to the back of the queue.")}
            weapons
            items={WEAPONS.map((w) => ({ name: w.name, text: `${w.kind}. ${guns?.items.find((it) => it.name.startsWith(w.name))?.text ?? w.role}` }))}
          />
        )}
        {sections
          .filter((s) => s !== guns)
          .map((s) => (
            <Terms key={s.title} title={s.title} items={s.items} weapons={aphelios} />
          ))}
      </div>
    </Section>
  );
}

const TONE_ICON: Record<CoachAdvice["tone"], { icon: IconName; tone: string }> = {
  good: { icon: "check", tone: "ok" },
  info: { icon: "info", tone: "dim" },
  warn: { icon: "warning", tone: "ad" },
};

function SwitchBtn({ d, a }: { d: Derived; a: CoachAdvice }) {
  const target = a.variantId ? d.variants.find((v) => v.id === a.variantId) : undefined;
  if (!target || !d.baseChampion) return null;
  if (d.variant?.id === target.id)
    return (
      <span className="badge">
        <Icon name="check" size={12} strokeWidth={3} /> {tx("Current build style")}
      </span>
    );
  return (
    <button type="button" className="btn btn-sm" onClick={() => void actions.setBuildStyle(d.baseChampion!.id, target.id)}>
      {tf("Switch to {style}", { style: target.label })}
    </button>
  );
}

const KAYN_FORMS = [
  { id: "red", name: "Rhaast", note: "Darkin · drain tank", vs: "Charges vs melee" },
  { id: "blue", name: "Shadow Assassin", note: "Backline assassin", vs: "Charges vs ranged" },
];

function Coach({ d }: { d: Derived }) {
  const enemies = d.game?.enemies.length ?? 0;
  if (!d.advice.length && !enemies) return null;
  const form = d.baseChampion?.id === "Kayn" ? d.advice.find((a) => a.variantId === "red" || a.variantId === "blue") : undefined;
  return (
    <Section title="Matchup coach" extra={enemies > 0 && <span className="row-note">{tf("vs {n} enemies", { n: enemies })}</span>}>
      <ul className="panel card-flush rows gd-coach">
        <EnemySummary d={d} />
        {!d.advice.length && (
          <li className="row">
            <Icon name="check" size={18} className="ok" />
            <span className="row-main">{tx("Nothing in their composition changes your plan. Play the standard game below.")}</span>
          </li>
        )}
        {form &&
          KAYN_FORMS.map((f) => (
            <li key={f.id} className="row">
              <Icon name={form.variantId === f.id ? "check" : "close"} size={18} className={form.variantId === f.id ? "ok" : "dim"} />
              <span className="row-main">
                <span className="gd-adv-title">
                  {f.name} {form.variantId === f.id && <span className="badge">{tx("Recommended")}</span>}
                </span>
                <span className="row-note">
                  {tx(f.note)} · {tx(f.vs)}. {form.variantId === f.id ? te(form.text) : tx("Not favoured by this enemy team.")}
                </span>
              </span>
              {form.variantId === f.id && <SwitchBtn d={d} a={form} />}
            </li>
          ))}
        {d.advice
          .filter((a) => a !== form)
          .map((a) => (
            <li key={a.title} className="row">
              <Icon name={TONE_ICON[a.tone].icon} size={18} className={TONE_ICON[a.tone].tone} />
              <span className="row-main">
                <span className="gd-adv-title">{te(a.title)}</span>
                <span className="row-note">
                  <Rich text={te(a.text)} weapons={d.baseChampion?.id === "Aphelios"} />
                </span>
              </span>
              <SwitchBtn d={d} a={a} />
            </li>
          ))}
      </ul>
    </Section>
  );
}

function ApheliosBurnOrder() {
  const steps = simulateBurns(STANDARD_BURNS);
  return (
    <Section title="Weapon burn order" extra={<span className="row-note">{tx("Standard opening rotation")}</span>}>
      <div className="panel gd-mech">
        <ol className="gd-burn">
          {steps.map((st, i) => (
            <li key={i}>
              <span>
                <Weapon name={st.main} /> + <Weapon name={st.off} />
              </span>
              <span>
                {st.note}.{" "}
                <span className="dim">
                  {i < steps.length - 1 ? tf("Empty {gun}, then {next} comes in.", { gun: st.burn ?? "", next: st.queue[0] }) : tf("Then empty the gun the fight doesn't need. Next in line: {guns}.", { guns: st.queue.join(", ") })}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <p className="row-note no-margin">
          {tx("The game shows your next gun under your ammo; the overlay shows your current main hand.")} {pairNote("Crescendum", "Infernum")}.
        </p>
      </div>
    </Section>
  );
}

const MODE_COL: Array<[GameModeKind, string]> = [
  ["sr", "Rift"],
  ["aram", "ARAM"],
  ["mayhem", "Mayhem"],
];

function StackGoals({ champ, mode }: { champ: string; mode: GameModeKind }) {
  const plan = STACK_PLANS[champ];
  if (!plan) return null;
  const cols = MODE_COL.filter(([m]) => plan.goals.some((g) => g.by[m] !== undefined));
  return (
    <Section title="Stack goals" extra={<span className="row-note">{plan.name} · {tx("Rough pace to aim for")}</span>}>
      <div className="panel card-flush gd-stacks">
        <table className="table">
          <thead>
            <tr>
              <th className="num">{tx("Stacks")}</th>
              <th>{tx("Unlocks")}</th>
              {cols.map(([m, label]) => (
                <th key={m} className={`num ${m === mode ? "is-cur" : ""}`}>
                  {tf("By {mode}", { mode: tx(label) })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plan.goals.map((g) => (
              <tr key={g.stacks}>
                <td className="num">
                  <b>{g.stacks}</b>
                </td>
                <td>{g.unlock}</td>
                {cols.map(([m]) => (
                  <td key={m} className={`num ${m === mode ? "is-cur" : ""}`}>
                    {g.by[m] !== undefined ? `~${g.by[m]}:00` : "–"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="row-note">{plan.tip} {tx("The overlay shows the next goal for the game time. League doesn't share your stack count with apps, so it's a pace, not a counter.")}</p>
      </div>
    </Section>
  );
}

function KeyChip({ k, byKey, weapons }: { k: string; byKey: Map<string, ChampionSpell>; weapons: boolean }) {
  const [, key, rest] = /^([QWER])(?![a-z])\s*(.*)$/.exec(k) ?? [];
  const spell = key ? byKey.get(key) : undefined;
  if (!key)
    return (
      <span className="gd-key">
        <span>
          <Rich text={k.replace(/^\((.*)\)$/, "$1")} weapons={weapons} />
        </span>
      </span>
    );
  return (
    <AbilityTip spell={spell}>
      <span className="gd-key gt-focus" tabIndex={spell ? 0 : undefined}>
        <GameIcon src={spell?.icon} name={spell?.name ?? key} size={24} />
        <b>{key}</b>
        {rest && (
          <span>
            <Rich text={rest} weapons={weapons} />
          </span>
        )}
      </span>
    </AbilityTip>
  );
}

function Combos({ g, spells, champ }: { g: ChampionGuide; spells: ChampionSpell[]; champ: string }) {
  if (!g.combos.length) return null;
  const byKey = new Map<string, ChampionSpell>(spells.map((s) => [s.key, s]));
  return (
    <Section title="Combos">
      <ul className="panel card-flush rows">
        {g.combos.map((c) => (
          <li key={c.name} className="row gd-combo">
            <span className="row-main">
              <span className="gd-adv-title">{c.name}</span>
              {c.when && <span className="row-note">{c.when}</span>}
            </span>
            <span className="gd-keys">
              {splitKeys(c.keys).map((k, i) => (
                <Fragment key={i}>
                  {i > 0 && <Icon name="chevron" size={14} />}
                  <KeyChip k={k} byKey={byKey} weapons={champ === "Aphelios"} />
                </Fragment>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Against({ champ, spells, tips }: { champ: Champion; spells: ChampionSpell[]; tips: string[] }) {
  const card = counterCard(undefined, champ, { [champ.id]: spells });
  if (!card && !tips.length) return null;
  return (
    <Section title={tf("Playing against {name}", { name: champ.name })}>
      <div className="panel gd-against">
        {card && <CounterCard card={card} />}
        {tips.length > 0 && (
          <div className="gd-lists">
            <div>
              <h3>{tx("More tips")}</h3>
              <ul>
                {tips.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

type PlayTab = "overview" | FightKind;

function HowToPlay({ d, g, points, profile }: { d: Derived; g?: ChampionGuide; points: string[]; profile: ChampionProfile }) {
  const mode = d.gameMode;
  const plan = (id: FightKind) => forMode(g?.fights?.[id] ?? "", mode);
  const fights = FIGHTS.filter((f) => plan(f.id));
  const [tab, setTab] = useState<PlayTab>("overview");
  const active = fights.find((f) => f.id === tab)?.id;
  const weapons = d.baseChampion?.id === "Aphelios";
  const summary = forMode(g?.summary ?? "", mode);
  const shown = active ? sentences(plan(active)) : points;
  return (
    <Section
      title="How to play"
      extra={
        fights.length > 0 && (
          <Segmented<PlayTab>
            size="sm"
            label={tx("Situation")}
            value={active ?? "overview"}
            onChange={setTab}
            options={[{ value: "overview", label: tx("Overview") }, ...fights.map((f) => ({ value: f.id as PlayTab, label: tx(f.label) }))]}
          />
        )
      }
    >
      <div className="panel gd-play gd-profile">
        <div className="gd-points">
          {!active && summary && (
            <p>
              <Rich text={summary} weapons={weapons} />
            </p>
          )}
          {shown.length === 1 ? (
            <Rich text={shown[0]} weapons={weapons} />
          ) : (
            <ol>
              {shown.map((t) => (
                <li key={t}>
                  <Rich text={t} weapons={weapons} />
                </li>
              ))}
            </ol>
          )}
        </div>
        <Traits profile={profile} />
        <PowerCurve d={d} profile={profile} />
      </div>
    </Section>
  );
}

export default function Guide({ embedded = false }: { embedded?: boolean }) {
  const d = useDerived();
  const base = d.baseChampion;
  const champ = d.champion ?? base;
  const mode = d.gameMode;
  const spells = useChampionSpells(base?.id);
  const detail = useChampionDetail(base?.id);
  const profile = useMemo(() => (champ ? championProfile(champ) : undefined), [champ]);
  useEffect(() => {
    void actions.loadTierList(mode);
  }, [mode]);

  if (!base || !champ || !profile)
    return (
      <Suspense fallback={null}>
        <GuideStart d={d} />
      </Suspense>
    );

  const g = d.guide;
  const own = (g?.tips ?? []).map((t) => forMode(t, mode)).filter(Boolean);
  const basics = !champ.ranged && champ.archetype.startsWith("adc_") ? MELEE_CARRY_TIPS : ARCHETYPE_TIPS[champ.archetype];
  const advice = [...own, ...(detail?.allyTips ?? [])];
  const points = [...advice, ...basics].slice(0, 3);
  return (
    <div className={`view view-guide ${embedded ? "view-guide-embedded" : ""}`}>
      {!embedded && <ChampionHero d={d} section="guide" />}
      <HowToPlay key={base.id} d={d} g={g} points={points} profile={profile} />
      <QuickFacts d={d} />
      <Coach d={d} />
      <Abilities d={d} spells={spells} />
      <Against champ={base} spells={spells} tips={detail?.enemyTips ?? []} />
      {g && <Combos g={g} spells={spells} champ={base.id} />}
      <StackGoals champ={base.id} mode={mode} />
      {g && <Mechanics g={g} champ={base.id} />}
      {base.id === "Aphelios" && <ApheliosBurnOrder />}
      <Tips
        name={base.name}
        style={tx(ARCHETYPE_LABEL[champ.archetype])}
        more={advice.slice(3)}
        basics={own.length ? [] : basics.filter((t) => !points.includes(t))}
      />
      <About d={d} detail={detail} profile={profile} />
      <p className="gd-foot">{tx("Ability texts and some tips come from Riot. This is a guide to read before a fight: Runespike never tells you what to press during one.")}</p>
    </div>
  );
}
