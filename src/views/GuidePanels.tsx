import { Fragment, useMemo, type ReactNode } from "react";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { MODE_LABEL, actions, hasAugments, useApp, type Derived } from "../app/store";
import { championRecord, type ChampionProfile, type CurvePhase } from "../engine/guideFacts";
import { historyForMode } from "../engine/mode";
import type { ChampionDetail } from "../engine/staticData";
import { abilityBody, parseRichText } from "../engine/tooltipText";
import type { ChampionSpell } from "../engine/types";
import { Meter, Section, Segmented } from "../ui/controls";
import { ARCHETYPE_LABEL, relativeDate } from "../ui/format";
import { AugmentIcon } from "../ui/AugmentIcon";
import { GameIcon } from "../ui/GameIcon";
import { AbilityTip, AugmentTip, RichText } from "../ui/GameTips";
import { ItemIcon } from "../ui/ItemIcon";
import { Icon } from "../ui/icons";
import { rateLabel } from "../ui/arenaText";
import { useTierRow } from "./ChampionHero";
import { TIER_SOURCE, fmtPct } from "./TierList";

const DAMAGE_LABEL = { ad: "Physical damage", ap: "Magic damage", mixed: "Mixed damage" } as const;

const openChampionTab = (section: "build" | "augments") => {
  actions.setChampSection(section);
  actions.setTab("build");
};

const MAX_LABEL = ["Max first", "Max second", "Max last"];
const PLAN_LABEL = { stats: "Most common order", curated: "Hand-picked order", generic: "Default order" } as const;

function AbilityRow({ s, d, level }: { s: ChampionSpell; d: Derived; level: number }) {
  const body = useMemo(() => {
    const segs = s.detail && s.key !== "P" ? abilityBody(s.detail, s.resource) : parseRichText(s.detail?.description ?? s.description);
    return segs.filter((x, i) => x.t !== "\n" || segs[i - 1]?.t !== "\n");
  }, [s]);
  const meta = [
    s.cooldown && tf("{s} s cooldown", { s: s.cooldown }),
    s.key !== "P" && (s.cost ?? tx("No cost")),
    Number(s.range) > 1 && tf("{n} range", { n: s.range! }),
  ].filter(Boolean);
  const levels = d.levelOrder.flatMap((k, i) => (k === s.key ? [i + 1] : []));
  const order = d.skillPlan?.max.findIndex((k) => k === s.key) ?? -1;
  return (
    <li className="row gd-abil">
      <b className="gd-abil-key">{s.key}</b>
      <AbilityTip spell={s}>
        <span className="gt-focus" tabIndex={0}>
          <GameIcon src={s.icon} name={s.name} size={44} />
        </span>
      </AbilityTip>
      <div className="row-main">
        <span className="gd-abil-name">
          {s.name}
          <span className="gd-abil-meta tnum">{s.key === "P" ? tx("Passive") : meta.join(" · ")}</span>
        </span>
        <p className="gd-abil-desc">{body.length ? <RichText segs={body} /> : s.description}</p>
      </div>
      {levels.length > 0 && (
        <div className="gd-abil-order tnum">
          <b>{tx(s.key === "R" ? "As soon as you can" : (MAX_LABEL[order] ?? ""))}</b>
          <span>
            {tx("Level")}{" "}
            {levels.map((n, i) => (
              <span key={n} className={n <= level ? "is-past" : undefined}>
                {n}
                {i < levels.length - 1 && ", "}
              </span>
            ))}
          </span>
        </div>
      )}
    </li>
  );
}

export function Abilities({ d, spells }: { d: Derived; spells: ChampionSpell[] }) {
  const plan = d.skillPlan;
  const level = d.mode === "live" || d.mode === "demo" ? (d.game?.me.level ?? 0) : 0;
  if (!spells.length) return null;
  const source = plan && (plan.note ? te(plan.note) : tx(PLAN_LABEL[plan.source]));
  return (
    <Section title="Abilities and skill order" className="gd-abils-card" extra={<span className="row-note">{[source, level > 0 && tf("You are level {n}", { n: level })].filter(Boolean).join(" · ")}</span>}>
      <ul className="panel card-flush rows">
        {spells.map((s) => (
          <AbilityRow key={s.key} s={s} d={d} level={level} />
        ))}
      </ul>
    </Section>
  );
}

const PHASES: Array<[CurvePhase, string]> = [
  ["early", "Early"],
  ["mid", "Mid"],
  ["late", "Late"],
];
const PEAK_TEXT: Record<CurvePhase, string> = {
  early: "Strongest early: force fights before the enemy's items come online.",
  mid: "Strongest in the mid game: group and fight around your first items.",
  late: "Strongest late: play safe early and scale into full items.",
};
const power = (v: number) => (v <= 1 ? "Weak" : v < 2.5 ? "Solid" : "Strong");

export function Traits({ profile }: { profile: ChampionProfile }) {
  const lists = [
    { title: "Strengths", cls: "gd-plus", items: profile.strengths },
    { title: "Weaknesses", cls: "gd-minus", items: profile.weaknesses },
  ];
  return (
    <div className="gd-traits">
      {lists.map((l) => (
        <div key={l.title}>
          <h3>{tx(l.title)}</h3>
          <ul className={l.cls}>
            {l.items.map((s) => (
              <li key={s}>{tx(s)}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function PowerCurve({ d, profile }: { d: Derived; profile: ChampionProfile }) {
  const core = (d.plan?.order ?? []).filter((r) => r.kind !== "boots").slice(0, 3);
  return (
    <div className="gd-power">
      <div className="gd-curve" role="group" aria-label={tx("Power curve")}>
        {PHASES.map(([k, label]) => (
          <div key={k} className={profile.peak === k ? "is-peak" : undefined}>
            <span className="gd-curve-label">
              <b>{tx(label)}</b> {tx(power(profile.curve[k]))}
            </span>
            <Meter value={Math.max(0.08, profile.curve[k] / 3)} />
          </div>
        ))}
      </div>
      <p>
        {tx(PEAK_TEXT[profile.peak])}{" "}
        {core.length > 0
          ? tf("You get stronger at level 6, 11 and 16, and with {items}.", { items: core.map((r) => r.item.name).join(", ") })
          : tx("You get stronger at level 6, 11 and 16.")}
      </p>
    </div>
  );
}

function Fact({ label, action, children }: { label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <li className="row gd-quick">
      <span className="gd-quick-label">{tx(label)}</span>
      <div className="row-main gd-quick-body">{children}</div>
      {action}
    </li>
  );
}

export function QuickFacts({ d }: { d: Derived }) {
  const plan = d.plan?.order.length ? d.plan : undefined;
  const base = d.baseChampion!;
  const record = useRecord(d);
  const top = hasAugments(d.gameMode) ? d.allRanked.slice(0, 6) : [];
  const styles = d.variants.length > 1 && d.variant;
  if (!plan && !record && !top.length && !styles) return null;
  return (
    <ul className="panel card-flush rows">
      {styles && (
        <Fact label="Build style">
          <Segmented<string>
            size="sm"
            label={tx("Build style")}
            value={styles.id}
            onChange={(id) => void actions.setBuildStyle(base.id, id)}
            options={d.variants.map((x) => ({ value: x.id, label: x.label, hint: x.blurb ?? ARCHETYPE_LABEL[x.archetype] }))}
          />
        </Fact>
      )}
      {plan && (
        <Fact
          label="Core build"
          action={
            <button type="button" className="btn btn-sm" onClick={() => openChampionTab("build")}>
              {tx("Full build")}
            </button>
          }
        >
          {plan.starter.length > 0 && (
            <span className="gd-items" role="group" aria-label={tx("Start")}>
              {plan.starter.map((it, i) => (
                <ItemIcon key={`${it.id}-${i}`} item={it} size={32} />
              ))}
            </span>
          )}
          <span className="gd-items gd-order" role="group" aria-label={tx("Build order")} title={te(plan.sourceLabel)}>
            {plan.order.map((r, i) => (
              <Fragment key={`${r.item.id}-${i}`}>
                {i > 0 && <Icon name="chevron" size={14} />}
                <ItemIcon item={r.item} rec={r} size={32} />
              </Fragment>
            ))}
          </span>
        </Fact>
      )}
      {top.length > 0 && (
        <Fact
          label="Best augments"
          action={
            <button type="button" className="btn btn-sm" onClick={() => openChampionTab("augments")}>
              {tx("All augments")}
            </button>
          }
        >
          {top.map((s) => (
            <AugmentTip key={s.augment.name} name={s.augment.name}>
              <span className="gd-aug gt-focus" tabIndex={0}>
                <AugmentIcon name={s.augment.name} rarity={s.augment.rarity} size={28} />
                {s.augment.name}
              </span>
            </AugmentTip>
          ))}
        </Fact>
      )}
      {record}
    </ul>
  );
}

function useRecord(d: Derived): ReactNode {
  const history = useApp((s) => s.history);
  const id = d.baseChampion?.id;
  const r = useMemo(() => (id ? championRecord(historyForMode(history, d.gameMode), id) : undefined), [history, id, d.gameMode]);
  if (!r?.games) return null;
  const per = (n: number) => (n / r.games).toFixed(1);
  const kda = r.deaths ? (r.kills + r.assists) / r.deaths : r.kills + r.assists;
  return (
    <Fact label="Your record">
      <span>
        {tf("{n} games", { n: r.games })} · {fmtPct(r.wins / r.games, 0)} {tx(rateLabel(d.gameMode, "Win rate")).toLowerCase()} · {kda.toFixed(2)} KDA ({per(r.kills)} / {per(r.deaths)} / {per(r.assists)})
        {r.last && <span className="dim"> · {tf("last played {when}", { when: relativeDate(r.last) })}</span>}
      </span>
    </Fact>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3>{title}</h3>
      <ul>
        {items.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </div>
  );
}

export function Tips({ name, style, more, basics }: { name: string; style: string; more: string[]; basics: string[] }) {
  if (!more.length && !basics.length) return null;
  return (
    <Section title="Tips" className="gd-rtips">
      <div className="panel gd-lists">
        <List title={tf("Playing as {name}", { name })} items={more} />
        <List title={tf("{style} basics", { style })} items={basics} />
      </div>
    </Section>
  );
}

const AXES: Array<[keyof ChampionProfile["axes"], string]> = [
  ["frontline", "Frontline"],
  ["engage", "Engage"],
  ["peel", "Peel"],
  ["cc", "Crowd control"],
  ["poke", "Poke"],
  ["sustain", "Sustain"],
  ["waveclear", "Waveclear"],
];

function Rating({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="gd-rating">
      <span>{tx(label)}</span>
      <Meter value={value / max} />
      <span className="dim tnum">{max === 10 ? value : `${Math.round(value * 10) / 10}/${max}`}</span>
    </div>
  );
}

export function About({ d, detail, profile }: { d: Derived; detail?: ChampionDetail; profile: ChampionProfile }) {
  const champ = d.champion ?? d.baseChampion!;
  const row = useTierRow(d);
  const info = detail?.info;
  const src = TIER_SOURCE[d.gameMode];
  const facts: Array<[string, string | undefined]> = [
    ["Class", champ.tags.map((t) => tx(t)).join(", ")],
    ["Style", tx(ARCHETYPE_LABEL[champ.archetype])],
    ["Damage", tx(DAMAGE_LABEL[champ.damage])],
    ["Range", tx(champ.ranged ? "Ranged" : "Melee")],
    ["Resource", detail?.resource && tx(detail.resource)],
    ["Ban rate", row?.banRate === undefined ? undefined : `${fmtPct(row.banRate)} (${src.name}, ${tx(MODE_LABEL[d.gameMode])})`],
  ];
  const ratings: Array<[string, number | undefined]> = [
    ["Attack", info?.attack],
    ["Defense", info?.defense],
    ["Magic", info?.magic],
    ["Difficulty", info?.difficulty],
  ];
  const axes = AXES.filter(([k]) => d.gameMode !== "arena" || k !== "waveclear");
  return (
    <details className="panel gd-about">
      <summary>
        <Icon name="chevron" size={16} />
        {tf("More about {name}", { name: champ.name })}
        <span className="row-note">{tx("Class, ratings and what it brings to a team")}</span>
      </summary>
      {detail?.blurb && <p className="gd-blurb">{detail.blurb}</p>}
      <div className="gd-about-grid">
        <dl className="gd-facts">
          {facts.map(([k, v]) =>
            v ? (
              <Fragment key={k}>
                <dt>{tx(k)}</dt>
                <dd>{v}</dd>
              </Fragment>
            ) : null,
          )}
        </dl>
        {info && (
          <div>
            <h3>{tx("Riot's ratings, out of 10")}</h3>
            {ratings.map(([k, v]) => (v === undefined ? null : <Rating key={k} label={k} value={v} max={10} />))}
          </div>
        )}
        <div>
          <h3>{tx("Brings to a team")}</h3>
          {axes.map(([k, label]) => (
            <Rating key={k} label={label} value={profile.axes[k]} max={3} />
          ))}
        </div>
      </div>
    </details>
  );
}

const names = (sources: string[]) => [...new Set(sources.map((x) => x.replace(/ \(.*$/, "")))].slice(0, 2);

export function EnemySummary({ d }: { d: Derived }) {
  const enemies = d.game?.enemies ?? [];
  if (!enemies.length) return null;
  const top = [...d.threat.meters].filter((m) => m.value >= 0.45).sort((a, b) => b.value - a.value).slice(0, 3);
  const ap = Math.round(d.threat.apShare * 100);
  return (
    <li className="row">
      <span className="gd-enemy-champs">
        {enemies.map((e, i) => (
          <span key={i} title={e.champion ? `${e.champion.name} · ${tx(ARCHETYPE_LABEL[e.champion.archetype])}` : e.championName}>
            <GameIcon src={e.champion?.icon} name={e.champion?.name ?? e.championName} size={32} round />
          </span>
        ))}
      </span>
      <span className="row-main">
        <span>
          {tx("Their damage")}: <b className="ad">{100 - ap}%</b> {tx("physical")}, <b className="ap">{ap}%</b> {tx("magic")}
        </span>
        {top.length > 0 && (
          <span className="row-note">
            {tx("Watch out for")}:{" "}
            {top.map((m) => `${tx(m.label).toLowerCase()}${m.sources.length ? ` (${names(m.sources).join(", ")})` : ""}`).join(", ")}
          </span>
        )}
      </span>
    </li>
  );
}
