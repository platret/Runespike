import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { augmentTargets, RARITY_ORDER, type AugmentTarget } from "../engine/augmentPlan";
import { DataSourceBar } from "../ui/DataSourceBar";
import { MODE_LABEL as GAME_MODE_LABEL, actions, hasAugments, useApp, webKey, type Derived } from "../app/store";
import { combosFor, rerollAdvice, synergiesFor, type AugmentScore, type AugmentSynergy } from "../engine/augments";
import { buildLabel, type AugmentCombo } from "../engine/sources/combos";
import { statName, type StatCardScore, type StatScore } from "../engine/statPicks";
import { norm } from "../engine/text";
import type { AugmentRarity } from "../engine/types";
import { Card, Empty, Kbd, Segmented, SkeletonCard, Spinner } from "../ui/controls";
import { ChampionPicker } from "../ui/ChampionPicker";
import { GameIcon } from "../ui/GameIcon";
import { AugmentTip, AugmentTooltip } from "../ui/GameTips";
import { ItemIcon } from "../ui/ItemIcon";
import { RARITY_LABEL } from "../ui/format";
import { Icon } from "../ui/icons";
import { ModeSelect } from "../ui/ModeSelect";
import { Tip } from "../ui/Tip";
import { PageHeader } from "../ui/PageHeader";
import { ArenaPlacement } from "../ui/arenaText";
import { AugmentIcon } from "../ui/AugmentIcon";
import "./augments.css";

type Grade = AugmentScore["grade"];
type SynCtx = Parameters<typeof synergiesFor>[1];
const GRADES: Grade[] = ["S", "A", "B", "C", "D"];
const GRADE_HINT: Record<Grade, string> = { S: "Take it", A: "Strong", B: "Solid", C: "Situational", D: "Avoid" };
const WR_SOURCE: Record<string, string> = { champion: "this champion", global: "all champions", personal: "your games" };

const pct = (rate: number) => `${(rate * 100).toFixed(1)}%`;

function shortDesc(text: string, max = 110): string {
  const t = text.trim();
  if (t.length <= max) return t;
  let out = "";
  for (const s of t.match(/[^.!?]+[.!?]+(\s+|$)/g) ?? []) {
    if ((out + s).trim().length > max) break;
    out += s;
  }
  if (out.trim()) return `${out.trim()} …`;
  const cut = t.slice(0, max + 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.5 ? cut.slice(0, sp) : t.slice(0, max)).replace(/[\s,;:.–—-]+$/, "")}…`;
}

function fmtN(n: number): string {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
}

function useSynergyContext(d: Derived): SynCtx {
  const owned = useApp((s) => s.myAugments);
  const combos = useApp((s) => (s.web as { combos?: AugmentCombo[] }).combos);
  return useMemo<SynCtx>(() => ({ combos, owned, champion: d.champion ?? d.baseChampion }), [combos, owned, d.champion, d.baseChampion]);
}

function withSynergies(s: AugmentScore, ctx: SynCtx): { syn: AugmentSynergy[]; reasons: string[] } {
  const syn = ctx.combos?.length ? synergiesFor(s.augment, ctx) : [];
  const combo = syn.slice(0, 1).map((x) => x.reason);
  return { syn, reasons: [...combo, ...s.reasons.filter((r) => !combo.includes(r))].slice(0, 3) };
}

function GradeMark({ grade, className = "aug-grade" }: { grade: Grade; className?: string }) {
  return (
    <span className={`${className} g-${grade}`} title={`${tx("Tier")} ${grade} · ${tx(GRADE_HINT[grade])}`}>
      {grade}
    </span>
  );
}

function WinLine({ s }: { s: AugmentScore }) {
  if (!s.winRate) return null;
  const pr = s.winRate.pickRate;
  return (
    <span className="aug-wr">
      {[
        `${pct(s.winRate.rate)} ${s.winRate.metric === "top4" ? tx("top 4") : tx("win||stats line")}`,
        pr !== undefined && `${pct(pr)} ${tx("pick||stats line")}`,
        `${fmtN(s.winRate.games)} ${tx("games")}`,
        tx(WR_SOURCE[s.winRate.source]),
      ]
        .filter(Boolean)
        .join(" · ")}
    </span>
  );
}

function AugTip({ s, ctx }: { s: AugmentScore; ctx: SynCtx }) {
  const { syn, reasons } = withSynergies(s, ctx);
  return (
    <div className="tt tt-game">
      <div className="tt-game-head">
        <AugmentIcon name={s.augment.name} rarity={s.augment.rarity} size={40} />
        <div className="tt-game-title">
          <strong>{s.augment.name}</strong>
          <span className="tt-game-sub">
            {tx(RARITY_LABEL[s.augment.rarity])} · {tx("Tier")} {s.grade} · {Math.round(s.score * 100)}/100
          </span>
        </div>
      </div>
      <p className="tt-desc">{s.augment.desc}</p>
      {reasons.length > 0 && (
        <ul className="tt-list">
          {reasons.map((r) => (
            <li key={r}>{te(r)}</li>
          ))}
        </ul>
      )}
      {syn[0]?.combo.note && <div className="tt-note">{syn[0].combo.note}</div>}
      {s.winRate && (
        <div className="tt-foot">
          <WinLine s={s} />
        </div>
      )}
    </div>
  );
}

function OfferFrame({
  name,
  grade,
  score,
  best,
  sub,
  icon,
  onRemove,
  className = "",
  children,
}: {
  name: string;
  grade: Grade;
  score: number;
  best: boolean;
  sub: string;
  icon?: ReactNode;
  onRemove?: () => void;
  className?: string;
  children: ReactNode;
}) {
  const points = Math.round(score * 100);
  return (
    <article className={`offer ${best ? "offer-best" : ""} ${className}`} data-offer={name}>
      <div className="offer-top">
        {best ? (
          <span className="ribbon">
            <Icon name="check" size={14} strokeWidth={3} />
            {tx(grade === "C" || grade === "D" ? "Best of these" : "Best pick")}
          </span>
        ) : (
          <span className="offer-hint">{tx(GRADE_HINT[grade])}</span>
        )}
        {onRemove && (
          <button type="button" className="icon-btn icon-btn-sm" onClick={onRemove} aria-label={tx("Remove from offered")} title={tx("Remove")}>
            <Icon name="close" size={14} />
          </button>
        )}
      </div>
      <div className="offer-id">
        {icon}
        <div className="offer-title">
          <h3 className="offer-name">{name}</h3>
          <span className="offer-sub">{sub}</span>
        </div>
        <span className="offer-grade" title={tf("Score {n} of 100", { n: points })}>
          <span className="grade-big">{grade}</span>
          <span className="tnum">{points}</span>
        </span>
      </div>
      {children}
    </article>
  );
}

function OfferCard({ s, best, ctx }: { s: AugmentScore; best: boolean; ctx: SynCtx }) {
  const { reasons } = withSynergies(s, ctx);
  return (
    <OfferFrame
      name={s.augment.name}
      grade={s.grade}
      score={s.score}
      best={best}
      sub={tx(RARITY_LABEL[s.augment.rarity])}
      icon={<AugmentIcon name={s.augment.name} rarity={s.augment.rarity} size={best ? 56 : 48} />}
      onRemove={() => actions.toggleOffered(s.augment.name)}
    >
      <p className="offer-why">{te(reasons[0] ?? tx("No strong synergy signals for your champion"))}</p>
      <p className="offer-desc" title={s.augment.desc}>
        {shortDesc(s.augment.desc)}
      </p>
      {reasons.length > 1 && best && (
        <ul className="offer-reasons">
          {reasons.slice(1).map((r) => (
            <li key={r}>{te(r)}</li>
          ))}
        </ul>
      )}
      <WinLine s={s} />
      <button type="button" className={`btn ${best ? "btn-primary" : ""}`} onClick={() => actions.takeAugment(s.augment.name)}>
        {tx("Take")}
      </button>
    </OfferFrame>
  );
}

function StatOfferCard({ s, best }: { s: StatCardScore; best: boolean }) {
  const values = s.card.stats.map((id) => (s.card.values?.[id] !== undefined ? `+${s.card.values[id]} ${tx(statName(id))}` : tx(statName(id))));
  return (
    <OfferFrame name={s.card.name} grade={s.grade} score={s.score} best={best} sub={values.join(" · ")} className="stat-offer">
      {s.reason && <p className="offer-why">{te(s.reason)}</p>}
    </OfferFrame>
  );
}

function OfferSection({ title, onClear, className = "", lead, children }: { title: string; onClear: () => void; className?: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <section className={`section ${className}`} aria-label={tx(title)}>
      <header className="section-head">
        <h2 className="section-title">{tx(title)}</h2>
        {lead}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>
          {tx("Clear")}
        </button>
      </header>
      {children}
    </section>
  );
}

function StatOfferPanel({ d }: { d: Derived }) {
  const ranked = d.statOfferRanked;
  if (!ranked.length) return null;
  const take = tf("Take {name}", { name: ranked[0].card.name });
  return (
    <OfferSection
      title="Stat pick"
      onClear={actions.clearStatOffer}
      className="stat-pick-card"
      lead={
        <span className="offer-lead stat-pick-best" role="status">
          {d.baseChampion ? `${take} ${tf("for {name}", { name: d.baseChampion.name })}` : take}
        </span>
      }
    >
      <div className="offers">
        {ranked.map((s, i) => (
          <StatOfferCard key={s.card.name} s={s} best={i === 0 && ranked.length > 1} />
        ))}
      </div>
    </OfferSection>
  );
}

function AugmentOfferPanel({ d, ctx }: { d: Derived; ctx: SynCtx }) {
  const offered = d.offeredRanked;
  if (!offered.length) return null;
  const reroll = rerollAdvice(offered);
  const style = d.variants.length > 1 && d.variant ? ` · ${d.variant.label}` : "";
  return (
    <OfferSection
      title="Offered now"
      onClear={actions.clearOffered}
      lead={d.baseChampion && <span className="offer-lead">{tf("Ranked for {name}", { name: d.baseChampion.name }) + style}</span>}
    >
      {reroll?.reroll && (
        <div className="note" role="note">
          <Icon name="swap" size={16} />
          <p className="note-text no-margin">
            <strong>{tx("Consider a reroll")}</strong> {te(reroll.reason)}
          </p>
        </div>
      )}
      <div className="offers">
        {offered.map((s, i) => (
          <OfferCard key={s.augment.name} s={s} best={i === 0 && offered.length > 1} ctx={ctx} />
        ))}
      </div>
    </OfferSection>
  );
}

function StatPriority({ ranked, championName }: { ranked: StatScore[]; championName: string }) {
  return (
    <Card title="Stat picks" foldId="stat-picks" extra={<span className="dim aug-note-line">{tf("Best stats for {name}", { name: championName })}</span>}>
      <ol className="stat-priority">
        {ranked.slice(0, 5).map((s) => (
          <li key={s.id}>
            <GradeMark grade={s.grade} />
            <strong>{tx(statName(s.id))}</strong>
            <span>{te(s.reason)}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function targetNote({ score, pairsWith }: AugmentTarget): string {
  if (pairsWith.length) return tf("Pairs with {names}", { names: pairsWith.join(", ") });
  if (score.winRate) return `${pct(score.winRate.rate)} ${tx(score.winRate.metric === "top4" ? "top 4" : "win||stats line")}`;
  return te(score.reasons[0]) ?? "";
}

const LookForNext = memo(function LookForNext({ ranked, ctx, championName }: { ranked: AugmentScore[]; ctx: SynCtx; championName: string }) {
  const targets = useMemo(() => augmentTargets(ranked, ctx, 3), [ranked, ctx]);
  if (!RARITY_ORDER.some((r) => targets[r].length)) return null;
  return (
    <Card title="Look for next" className="lfn-card" extra={<span className="dim aug-note-line">{tf("The best ones left for {name}", { name: championName })}</span>}>
      <div className="lfn-grid">
        {RARITY_ORDER.filter((r) => targets[r].length).map((r) => (
          <div key={r} className="lfn-col">
            <h4>{tx(RARITY_LABEL[r])}</h4>
            {targets[r].map((t) => (
              <Tip key={t.score.augment.name} block content={<AugTip s={t.score} ctx={ctx} />}>
                <div className="lfn-item gt-focus" tabIndex={0}>
                  <AugmentIcon name={t.score.augment.name} rarity={r} size={36} />
                  <span className="aug-text">
                    <span className="lfn-name">{t.score.augment.name}</span>
                    <span className="aug-sub">{targetNote(t)}</span>
                  </span>
                  <GradeMark grade={t.score.grade} />
                </div>
              </Tip>
            ))}
          </div>
        ))}
      </div>
    </Card>
  );
});

function CombosCard({ ctx, championName }: { ctx: SynCtx; championName: string }) {
  const items = useApp((s) => s.data?.items);
  const mine = useApp((s) => s.myAugments);
  const offered = useApp((s) => s.offered);
  const list = combosFor(ctx, 5);
  if (!list.length) return null;
  return (
    <Card
      title={tf("Combos for {name}", { name: championName })}
      pad={false}
      className="combos-card"
      extra={
        <span className="dim aug-note-line" title={tx("HexMayhem “God-Tier Combos”: augment + core build, ranked by sample-adjusted win rate")}>
          HexMayhem · {tx("god-tier combos")}
        </span>
      }
    >
      <ul className="rows">
        {list.map((c, i) => {
          const onOffer = c.augments.some((a) => offered.includes(a));
          return (
            <li key={`${c.augments.join("+")}:${i}`} className="row combo-row">
              <div className="row-main">
                <div className="combo-augs">
                  {c.augments.map((a) => (
                    <Tip
                      key={a}
                      content={
                        <AugmentTooltip name={a}>
                          <div className="tt-foot dim">{tx(offered.includes(a) ? "Click to remove from “Offered now”" : "Click to add to “Offered now” and compare")}</div>
                        </AugmentTooltip>
                      }
                    >
                      <button type="button" className="combo-aug" onClick={() => actions.toggleOffered(a)}>
                        <AugmentIcon name={a} size={28} />
                        {a}
                        {mine.includes(a) && <Icon name="check" size={14} strokeWidth={3} className="ok" />}
                      </button>
                    </Tip>
                  ))}
                  {c.hidden && (
                    <span className="badge" title={tx("Few people play this combo, strong but under the radar")}>
                      {tx("Hidden gem")}
                    </span>
                  )}
                  {onOffer && <span className="badge badge-gold">{tx("On offer")}</span>}
                </div>
                <span className="row-note">
                  {[
                    buildLabel(c.build) && tf("{name} build", { name: buildLabel(c.build) ?? "" }),
                    c.games !== undefined && `${fmtN(c.games)} ${tx("games")}`,
                    c.lift !== undefined && tf("{lift}% vs. {name} average", { lift: `${c.lift >= 0 ? "+" : ""}${c.lift.toFixed(1)}`, name: championName }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              {c.items?.length ? (
                <div className="combo-items" aria-label={tx("Core build")}>
                  {c.items.map((id, k) => (
                    <ItemIcon key={`${id}:${k}`} item={items?.get(id)} name={`Item ${id}`} size={32} />
                  ))}
                </div>
              ) : null}
              {c.winRate !== undefined && (
                <span className="combo-wr tnum" title={tx("Win rate with this augment + core build")}>
                  {pct(c.winRate)} <small>{tx("win")}</small>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ScanStatus() {
  const scan = useApp((s) => s.scan);
  if (scan.status === "scanning")
    return (
      <span className="scan-status">
        <Spinner size={14} /> {tx("Scanning screen…")}
      </span>
    );
  if (scan.status === "error")
    return (
      <span className="scan-status scan-error">
        <Icon name="warning" size={16} /> {tx(scan.error ?? "")}
      </span>
    );
  if (scan.status !== "done") return null;
  const n = scan.matches?.length ?? 0;
  return (
    <span className="scan-status scan-ok">
      <Icon name="check" size={16} />
      {scan.stats ? tf("Found {n} stat options", { n: scan.stats }) : scan.ms !== undefined ? tf("Found {n} augments in {ms} ms", { n, ms: scan.ms }) : tf("Found {n} augments", { n })}
    </span>
  );
}

function ScanBar() {
  const scanning = useApp((s) => s.scan.status === "scanning");
  const hotkey = useApp((s) => s.settings.hotkeyScan);
  const auto = useApp((s) => s.settings.autoDetectAugments);
  return (
    <div className="aug-scan">
      <p className="no-margin">
        {tx(auto ? "Cards offered in game show up here by themselves." : "Automatic detection is off.")} {tx("Press")} <Kbd>{hotkey}</Kbd> {tx("to scan manually.")}
      </p>
      <span role="status">
        <ScanStatus />
      </span>
      <button type="button" className="btn btn-sm" onClick={() => void actions.scan()} disabled={scanning}>
        <Icon name="scan" size={16} />
        {tx("Scan screen")}
      </button>
    </div>
  );
}

function MyAugments({ d }: { d: Derived }) {
  const mine = useApp((s) => s.myAugments);
  const byName = useMemo(() => new Map(d.allRanked.map((s) => [s.augment.name, s])), [d.allRanked]);
  const playing = d.mode === "live" || d.mode === "demo";
  if (!mine.length && !playing) return null;
  return (
    <Card title="Your augments this game" extra={<span className="dim aug-note-line">{tf("{n} taken", { n: mine.length })}</span>}>
      {mine.length === 0 ? (
        <p className="dim no-margin">{tx("None yet. Press “Take” on an offered augment. Owned augments influence the next recommendations.")}</p>
      ) : (
        <ul className="my-augs">
          {mine.map((name) => (
            <li key={name} className="my-aug">
              <AugmentIcon name={name} rarity={byName.get(name)?.augment.rarity} size={28} />
              <AugmentTip name={name}>
                <span className="gt-focus" tabIndex={0}>
                  {name}
                </span>
              </AugmentTip>
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => actions.removeAugment(name)} aria-label={tf("Remove {name}", { name })}>
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

type RarityFilter = "all" | AugmentRarity;
const TIER_PREVIEW: Record<Grade, number> = { S: 24, A: 16, B: 12, C: 8, D: 8 };

function AugmentCell({ s, ctx, mine, offered, open, onToggle }: { s: AugmentScore; ctx: SynCtx; mine: boolean; offered: boolean; open: boolean; onToggle: (open: boolean) => void }) {
  const name = s.augment.name;
  const combo = !!ctx.combos?.length && synergiesFor(s.augment, ctx).length > 0;
  const mark = mine ? "Picked" : offered ? "Comparing" : undefined;
  return (
    <span className="aug-chip-wrap">
      <Tip block content={open ? null : <AugTip s={s} ctx={ctx} />}>
        <button type="button" className={`aug-chip ${mark ? "is-marked" : ""}`} onClick={() => onToggle(!open)} aria-expanded={open} aria-haspopup="menu">
          <AugmentIcon name={name} rarity={s.augment.rarity} size={32} />
          <span className="aug-text">
            <span className="aug-name">{name}</span>
            <span className="aug-sub tnum">
              {s.winRate ? pct(s.winRate.rate) : tx("No win-rate data")}
              {combo && ` · ${tx("Known combo")}`}
            </span>
          </span>
          {mark && (
            <span className={mine ? "badge badge-good" : "badge"} role="img" aria-label={tx(mark)} title={tx(mark)}>
              <Icon name={mine ? "check" : "swap"} size={12} />
            </span>
          )}
        </button>
      </Tip>
      {open && (
        <span className="pop aug-chip-menu" role="menu" aria-label={name}>
          <button
            type="button"
            role="menuitem"
            className="btn btn-ghost btn-sm"
            autoFocus
            onClick={() => {
              if (mine) actions.removeAugment(name);
              else actions.takeAugment(name);
              onToggle(false);
            }}
          >
            <Icon name={mine ? "close" : "check"} size={16} />
            {tx(mine ? "Remove from my augments" : "I picked this")}
          </button>
          <button
            type="button"
            role="menuitem"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              actions.toggleOffered(name);
              onToggle(false);
            }}
          >
            <Icon name="swap" size={16} />
            {tx(offered ? "Remove from comparison" : "Compare with the offer")}
          </button>
        </span>
      )}
    </span>
  );
}

const TierList = memo(function TierList({ ranked, ctx, note }: { ranked: AugmentScore[]; ctx: SynCtx; note: string }) {
  const offered = useApp((s) => s.offered);
  const mine = useApp((s) => s.myAugments);
  const [rarity, setRarity] = useState<RarityFilter>("all");
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<Grade[]>([]);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  useEffect(() => {
    if (!menuFor) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof PointerEvent && (e.target as HTMLElement | null)?.closest(".aug-chip-wrap")) return;
      if (e instanceof KeyboardEvent) e.preventDefault();
      setMenuFor(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [menuFor]);
  const rows = useMemo(() => {
    const n = norm(q);
    const list = ranked.filter((s) => (rarity === "all" || s.augment.rarity === rarity) && (!n || norm(s.augment.name).includes(n) || norm(s.augment.desc).includes(n)));
    return GRADES.map((g) => ({ g, items: list.filter((s) => s.grade === g) })).filter((r) => r.items.length);
  }, [ranked, rarity, q]);

  return (
    <Card
      title="Tier list"
      className="tier-card"
      extra={
        <>
          <Segmented<RarityFilter>
            size="sm"
            label={tx("Rarity")}
            value={rarity}
            onChange={setRarity}
            options={[
              { value: "all", label: "All" },
              { value: "prismatic", label: "Prismatic" },
              { value: "gold", label: "Gold" },
              { value: "silver", label: "Silver" },
            ]}
          />
          <label className="search search-sm">
            <Icon name="search" size={16} />
            <input value={q} placeholder={tx("Search augments…")} aria-label={tx("Search augments")} onChange={(e) => setQ(e.target.value)} />
          </label>
        </>
      }
    >
      <p className="dim aug-note-line tier-help">
        {note} {tx("Click an augment to mark it as picked, or to compare it with what's offered.")}
      </p>
      {rows.length === 0 ? (
        <Empty
          title="No augments match"
          icon="search"
          action={
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setQ("");
                setRarity("all");
              }}
            >
              {tx("Clear filters")}
            </button>
          }
        >
          Try another name or rarity.
        </Empty>
      ) : (
        rows.map(({ g, items }) => {
          const open = !!q || expanded.includes(g);
          const max = TIER_PREVIEW[g];
          const folds = !q && items.length > max * 1.25;
          return (
            <div key={g} className="tier-row">
              <div className="tier-label">
                <GradeMark grade={g} />
                <span>{tx(GRADE_HINT[g])}</span>
                {folds && (
                  <button type="button" className="tier-more" aria-expanded={open} onClick={() => setExpanded((e) => (open ? e.filter((x) => x !== g) : [...e, g]))}>
                    {open ? tx("Show less") : tf("All {n}", { n: items.length })}
                  </button>
                )}
              </div>
              <div className="tier-chips">
                {(open || !folds ? items : items.slice(0, max)).map((s) => (
                  <AugmentCell
                    key={s.augment.name}
                    s={s}
                    ctx={ctx}
                    mine={mine.includes(s.augment.name)}
                    offered={offered.includes(s.augment.name)}
                    open={menuFor === s.augment.name}
                    onToggle={(on) => setMenuFor(on ? s.augment.name : null)}
                  />
                ))}
              </div>
            </div>
          );
        })
      )}
    </Card>
  );
});

function useRatingNote(d: Derived): string {
  const webOn = useApp((s) => s.settings.webStats);
  const c = d.baseChampion;
  const entry = useApp((s) => (c ? s.web.champions[webKey(d.gameMode, c.id, d.position)] : undefined));
  if (!c) return tx("Pick a champion to see every augment rated for it.");
  const own = d.allRanked.filter((s) => s.winRate?.source === "champion").length;
  const games = d.championStats?.games;
  if (own > 0)
    return `${tf(d.gameMode === "arena" ? "The % is the top-4 rate on {name}" : "The % is the win rate on {name}", { name: c.name })}${games ? ` (${fmtN(games)} ${tx("games")})` : ""}.`;
  if (webOn && entry === "loading") return tf("Loading {name} stats…", { name: c.name });
  if (webOn && entry === "error") return tf("No numbers for {name} right now. Rated by champion fit and by all champions' stats.", { name: c.name });
  return tx(d.statsProvider === "personal" ? "Rated by champion fit and your own games." : "Rated by how well each one fits the champion.");
}

function ChampionButton({ d }: { d: Derived }) {
  const [picking, setPicking] = useState(false);
  const champions = useApp((s) => s.data)?.champions ?? [];
  const c = d.baseChampion;
  const locked = d.mode === "live" || d.mode === "champselect";
  return (
    <>
      <button
        type="button"
        className="btn aug-champ"
        disabled={locked}
        title={tx(locked ? "Following your champion automatically" : "Rank augments for another champion")}
        onClick={() => setPicking(true)}
      >
        {c && <GameIcon src={c.icon} name={c.name} size={24} round />}
        {c ? c.name : tx("Pick a champion")}
        {!locked && <Icon name="chevronDown" size={14} />}
      </button>
      {picking && (
        <ChampionPicker
          title={tx("Rank augments for…")}
          champions={champions}
          onPick={(p) => {
            actions.setExploreChampion(p.id);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

function AugmentsHeader({ d }: { d: Derived }) {
  const updatedAt = useApp((s) => (s.settings.webStats ? s.web.fetchedAt : undefined));
  const name = (d.champion ?? d.baseChampion)?.name;
  const has = hasAugments(d.gameMode);
  const style = d.variants.length > 1 && d.variant ? ` (${d.variant.label})` : "";
  return (
    <PageHeader
      title="Augments"
      sub={
        !has
          ? undefined
          : name
            ? tf("Which ones to take on {name} in {mode}.", { name: name + style, mode: tx(GAME_MODE_LABEL[d.gameMode]) })
            : "Pick a champion to see every augment rated for it."
      }
      updatedAt={has ? updatedAt : undefined}
    >
      <ChampionButton d={d} />
      <ModeSelect mode={d.gameMode} />
    </PageHeader>
  );
}

export function AugmentsView({ d, embedded = false }: { d: Derived; embedded?: boolean }) {
  const ctx = useSynergyContext(d);
  const note = useRatingNote(d);
  const loading = useApp((s) => (d.baseChampion && s.settings.webStats ? s.web.champions[webKey(d.gameMode, d.baseChampion.id, d.position)] === "loading" : false));
  const champion = d.baseChampion;
  const has = hasAugments(d.gameMode);
  return (
    <div className="view">
      {!embedded && <AugmentsHeader d={d} />}
      {has && <ScanBar />}
      <StatOfferPanel d={d} />
      <AugmentOfferPanel d={d} ctx={ctx} />
      {!has ? (
        !d.offeredRanked.length &&
        !d.statOfferRanked.length && (
          <div className="panel">
            <Empty
              title={tf("No augments in {mode}", { mode: tx(GAME_MODE_LABEL[d.gameMode]) })}
              icon="augments"
              action={
                <>
                  <button type="button" className="btn btn-primary" onClick={() => actions.setMode("mayhem")}>
                    {tx("Switch to ARAM: Mayhem")}
                  </button>
                  <button type="button" className="btn" onClick={() => actions.setMode("arena")}>
                    {tx("Switch to Arena")}
                  </button>
                </>
              }
            >
              {tx("Only ARAM: Mayhem and Arena have augments. Switch the mode to see them rated for your champion.")}
            </Empty>
          </div>
        )
      ) : (
        <>
          <MyAugments d={d} />
          {champion && !loading && <LookForNext ranked={d.allRanked} ctx={ctx} championName={champion.name} />}
          {loading && d.statsProvider !== "riot" ? (
            <SkeletonCard title="Tier list" rows={5} label={tf("Rating augments for {name}…", { name: champion?.name ?? tx("your champion") })} />
          ) : (
            <TierList ranked={d.allRanked} ctx={ctx} note={note} />
          )}
          {ctx.combos?.length && champion && d.gameMode === "mayhem" ? <CombosCard ctx={ctx} championName={champion.name} /> : null}
          {champion && <StatPriority ranked={d.statPriority} championName={champion.name} />}
          {!embedded && (
            <footer className="aug-foot">
              {d.gameMode === "arena" && <ArenaPlacement stats={d.championStats} />}
              <DataSourceBar d={d} />
            </footer>
          )}
        </>
      )}
    </div>
  );
}

export function LiveOffers({ d }: { d: Derived }) {
  const scan = useApp((s) => s.scan);
  const ctx = useSynergyContext(d);
  const offered = d.offeredRanked.length;
  const busy = scan.status === "scanning";
  const failed = scan.status === "error" && !!scan.error;
  if (!offered && !d.statOfferRanked.length && !busy && !failed) return null;
  return (
    <div className="live-offers" role="region" aria-label={tx("Offered now")}>
      {(busy || failed) && (
        <div className="live-offers-scan" role="status">
          <ScanStatus />
          {failed && !offered && (
            <button type="button" className="icon-btn icon-btn-sm" onClick={actions.clearOffered} aria-label={tx("Hide")} title={tx("Hide")}>
              <Icon name="close" size={14} />
            </button>
          )}
        </div>
      )}
      <StatOfferPanel d={d} />
      <AugmentOfferPanel d={d} ctx={ctx} />
    </div>
  );
}
