import { memo, useMemo } from "react";
import { AXIS_HINT, AXIS_LABEL, analyzeComp, compareComps, pickImpact, type CompAxis, type CompNote, type CompProfile } from "../engine/comp";
import type { GameModeKind } from "../engine/mode";
import type { Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { Card } from "../ui/controls";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { Tip } from "../ui/Tip";
import { fitSentence } from "./draftModel";
import "./teamcomp.css";

const SHORT: Record<CompAxis, string> = {
  frontline: "Frontline",
  engage: "Engage",
  peel: "Peel",
  cc: "CC",
  poke: "Poke",
  sustain: "Sustain",
  waveclear: "Waveclear",
  splitpush: "Split",
  late: "Late game",
};

const pct = (v: number) => `${Math.round(v * 100)}%`;

function levelWord(axis: CompAxis, v: number): string {
  if (axis === "late") return v >= 0.85 ? "Scales" : v >= 0.72 ? "Even" : "Falls off";
  return v >= 0.75 ? "High" : v >= 0.45 ? "Medium" : v >= 0.2 ? "Low" : "Minimal";
}

function AxisTip({ axis, p, title }: { axis: CompAxis; p: CompProfile; title?: string }) {
  const src = p.sources[axis] ?? [];
  return (
    <div className="tt">
      <span className="tt-head">
        <strong>{title ?? tx(AXIS_LABEL[axis])}</strong>
        <span>{tx(levelWord(axis, p.scores[axis]))}</span>
      </span>
      <span className="dim">{tx(AXIS_HINT[axis])}</span>
      {axis === "late" && <span className="tnum">{tf("Early {early} · Mid {mid} · Late {late}", { early: pct(p.curve.early), mid: pct(p.curve.mid), late: pct(p.curve.late) })}</span>}
      {src.length > 0 && <span>{tf("From {champions}", { champions: src.join(", ") })}</span>}
    </div>
  );
}

export type DamageShares = CompProfile["damage"];

export function DamageBar({ p, thin = false, label }: { p: { damage: DamageShares; count?: number }; thin?: boolean; label?: string }) {
  const { ad, ap } = p.damage;
  const tr = p.damage.true;
  const text = `${label ? `${label}: ` : ""}${tf("{ad} physical, {ap} magic, {tr} true", { ad: pct(ad), ap: pct(ap), tr: pct(tr) })}`;
  return (
    <div className={`tc-dmg ${thin ? "tc-dmg-thin" : ""}`} role="img" aria-label={text}>
      {(p.count ?? 1) > 0 && ad + ap + tr > 0 ? (
        <>
          {ad > 0 && <span className="tc-dmg-ad" style={{ width: pct(ad) }} />}
          {ap > 0 && <span className="tc-dmg-ap" style={{ width: pct(ap) }} />}
          {tr > 0 && <span className="tc-dmg-true" style={{ width: pct(tr) }} />}
        </>
      ) : null}
    </div>
  );
}

function wholeShares(d: DamageShares): DamageShares {
  const r = { ad: Math.round(d.ad * 100), ap: Math.round(d.ap * 100), true: Math.round(d.true * 100) };
  const sum = r.ad + r.ap + r.true;
  if (sum) r[r.ad >= r.ap ? "ad" : "ap"] += 100 - sum;
  return r;
}

export function DamageLegend({ p }: { p: { damage: DamageShares } }) {
  const share = wholeShares(p.damage);
  return (
    <span className="tc-legend tnum">
      <span className="ad">AD {share.ad}%</span>
      <span className="ap">AP {share.ap}%</span>
      {share.true > 0 && (
        <span>
          {tx("True||short")} {share.true}%
        </span>
      )}
    </span>
  );
}

function AxisMeter({ axis, p, preview }: { axis: CompAxis; p: CompProfile; preview?: CompProfile }) {
  const now = p.scores[axis];
  const next = preview?.scores[axis] ?? now;
  const delta = Math.abs(next - now) >= 0.04 ? next - now : 0;
  return (
    <li>
      <Tip content={<AxisTip axis={axis} p={preview ?? p} />} block>
        <span className="tc-axis-head">
          <span>{tx(AXIS_LABEL[axis])}</span>
          <span className={delta > 0 ? "ok" : delta < 0 ? "bad" : "dim"}>
            {delta > 0 ? "+ " : delta < 0 ? "− " : ""}
            {tx(levelWord(axis, next))}
          </span>
        </span>
      </Tip>
      <span className="tc-track" aria-hidden="true">
        <i style={{ width: pct(Math.min(now, now + delta)) }} />
        {delta !== 0 && <i className={delta > 0 ? "tc-gain" : "tc-loss"} style={{ width: pct(Math.abs(delta)) }} />}
      </span>
    </li>
  );
}

const NOTE_ICON = { warn: "warning", good: "check", info: "info" } as const;

function NoteList({ notes, empty }: { notes: CompNote[]; empty?: string }) {
  if (!notes.length) return empty ? <p className="tc-empty">{tx(empty)}</p> : null;
  return (
    <ul className="tc-notes">
      {notes.map((n) => (
        <li key={n.key} className={`tc-note tc-note-${n.tone}`}>
          <Icon name={NOTE_ICON[n.tone]} size={16} />
          <span>{tx(n.text)}</span>
        </li>
      ))}
    </ul>
  );
}

const headline = (n: CompNote) => tx(n.text).split(". ")[0];

export function TeamDetails({ mode, team, me, candidate, hint }: { mode: GameModeKind; team: Champion[]; me?: Champion; candidate?: Champion; hint?: boolean }) {
  const profile = useMemo(() => analyzeComp(team, mode), [team, mode]);
  const cand = candidate && !team.some((c) => c.id === candidate.id) ? candidate : undefined;
  const next = useMemo(() => {
    if (!cand) return undefined;
    return { impact: pickImpact(team, me, cand, mode), profile: analyzeComp([...team.filter((c) => c.id !== me?.id), cand], mode) };
  }, [team, me, cand, mode]);
  return (
    <div className="tc-details" role="group" aria-label={tx("Team composition")}>
      {(hint || cand) && (
        <p className="tc-lead" aria-live="polite">
          {next && cand ? (
            <>
              <strong>{tf("With {champion}", { champion: cand.name })}:</strong>{" "}
              {[
                fitSentence(next.impact.summary) || tx("Barely changes your comp"),
                next.impact.fixes.length > 0 && `${tx("Fixes:")} ${next.impact.fixes.map(headline).join(", ")}`,
                next.impact.adds.length > 0 && `${tx("New gap:")} ${next.impact.adds.map(headline).join(", ")}`,
              ]
                .filter(Boolean)
                .join(". ")}
            </>
          ) : (
            tx("Point at a champion below to see what it changes.")
          )}
        </p>
      )}
      <ul className="tc-axes">
        {profile.axes.map((a) => (
          <AxisMeter key={a} axis={a} p={profile} preview={next?.profile} />
        ))}
      </ul>
      <NoteList notes={[...profile.warnings, ...profile.strengths]} empty={profile.count < profile.size ? "Comp notes appear as your team locks in." : "Well-rounded comp, no obvious gaps."} />
    </div>
  );
}

function Radar({ axes, ally, enemy }: { axes: CompAxis[]; ally: CompProfile; enemy: CompProfile }) {
  const W = 300;
  const H = 220;
  const cx = W / 2;
  const cy = H / 2 + 2;
  const R = 78;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
  const pt = (i: number, v: number) => [cx + Math.cos(ang(i)) * R * v, cy + Math.sin(ang(i)) * R * v] as const;
  const poly = (p: CompProfile) => axes.map((a, i) => pt(i, Math.max(0.04, p.scores[a])).join(",")).join(" ");
  const summary = axes.map((a) => `${tx(AXIS_LABEL[a])} ${pct(ally.scores[a])} vs ${pct(enemy.scores[a])}`).join("; ");
  return (
    <svg className="tc-radar" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${tx("Team comparison:")} ${summary}`}>
      {[0.25, 0.5, 0.75, 1].map((r) => (
        <polygon key={r} className="tc-radar-ring" points={axes.map((_, i) => pt(i, r).join(",")).join(" ")} />
      ))}
      {axes.map((a, i) => {
        const [x, y] = pt(i, 1);
        const [lx, ly] = pt(i, 1.2);
        const anchor = Math.abs(lx - cx) < 6 ? "middle" : lx > cx ? "start" : "end";
        return (
          <g key={a}>
            <line className="tc-radar-spoke" x1={cx} y1={cy} x2={x} y2={y} />
            <text className="tc-radar-label" x={lx} y={ly} textAnchor={anchor} dominantBaseline="middle">
              {tx(`${SHORT[a]}||short`)}
            </text>
          </g>
        );
      })}
      <polygon className="tc-radar-enemy" points={poly(enemy)} />
      <polygon className="tc-radar-ally" points={poly(ally)} />
      {axes.map((a, i) => {
        const [ex, ey] = pt(i, Math.max(0.04, enemy.scores[a]));
        const [ax, ay] = pt(i, Math.max(0.04, ally.scores[a]));
        return (
          <g key={a}>
            <circle className="tc-dot-enemy" cx={ex} cy={ey} r={2.5} />
            <circle className="tc-dot-ally" cx={ax} cy={ay} r={2.5} />
          </g>
        );
      })}
    </svg>
  );
}

function VersusRow({ axis, ally, enemy }: { axis: CompAxis; ally: CompProfile; enemy: CompProfile }) {
  const a = ally.scores[axis];
  const e = enemy.scores[axis];
  const diff = a - e;
  const lead = Math.abs(diff) < 0.15 ? "Even||versus tag" : diff > 0 ? "You" : "Enemy||versus tag";
  return (
    <div className="tc-vs-row">
      <Tip content={<AxisTip axis={axis} p={ally} title={`${tx(AXIS_LABEL[axis])} · ${tx("your team")}`} />} block>
        <span className="tc-track tc-vs-left" aria-hidden="true">
          <i className="tc-fill-ally" style={{ width: pct(a) }} />
        </span>
      </Tip>
      <span className="tc-vs-label">{tx(`${AXIS_LABEL[axis]}||short`)}</span>
      <Tip content={<AxisTip axis={axis} p={enemy} title={`${tx(AXIS_LABEL[axis])} · ${tx("enemy team")}`} />} block>
        <span className="tc-track" aria-hidden="true">
          <i className="tc-fill-enemy" style={{ width: pct(e) }} />
        </span>
      </Tip>
      <span className="tc-vs-lead">{tx(lead)}</span>
    </div>
  );
}

function TeamIcons({ champs }: { champs: Champion[] }) {
  return (
    <span className="tc-team">
      {champs.map((c, i) => (
        <GameIcon key={`${c.id}-${i}`} src={c.icon} name={c.name} size={24} round />
      ))}
    </span>
  );
}

export const TeamCompVersusCard = memo(function TeamCompVersusCard({ mode, allies, enemies, damage }: { mode: GameModeKind; allies: Champion[]; enemies: Champion[]; damage: { ally: DamageShares; enemy: DamageShares } }) {
  const ally = useMemo(() => analyzeComp(allies, mode), [allies, mode]);
  const enemy = useMemo(() => analyzeComp(enemies, mode), [enemies, mode]);
  const vs = useMemo(() => compareComps(ally, enemy), [ally, enemy]);
  if (allies.length < 2 || enemies.length < 2) return null;
  const axes = ally.axes;
  const own = [...ally.warnings, ...ally.strengths].filter((w) => !vs.some((v) => v.key.slice(3) === w.key));
  return (
    <Card
      title="Team comps"
      className="tc-card"
      extra={
        <span className="tc-keys">
          <span className="tc-key">{tx("Your team")}</span>
          <span className="tc-key tc-key-enemy">{tx("Enemy")}</span>
        </span>
      }
    >
      <div className="tc-vs">
        <Radar axes={axes} ally={ally} enemy={enemy} />
        <div className="tc-vs-rows">
          <div className="tc-vs-teams">
            <TeamIcons champs={allies} />
            <TeamIcons champs={enemies} />
          </div>
          <div className="tc-vs-row tc-vs-dmg">
            <div>
              <DamageBar p={{ damage: damage.ally }} label={tx("Your team")} />
              <DamageLegend p={{ damage: damage.ally }} />
            </div>
            <span className="tc-vs-label">{tx("Damage")}</span>
            <div>
              <DamageBar p={{ damage: damage.enemy }} label={tx("Enemy team")} />
              <DamageLegend p={{ damage: damage.enemy }} />
            </div>
          </div>
          {axes.map((a) => (
            <VersusRow key={a} axis={a} ally={ally} enemy={enemy} />
          ))}
        </div>
      </div>
      <div className="tc-vs-notes">
        <div>
          <h4 className="subhead">{tx("Matchup")}</h4>
          <NoteList notes={vs} empty="Comps are evenly matched on paper." />
        </div>
        <div>
          <h4 className="subhead">{tx("Your comp")}</h4>
          <NoteList notes={own.slice(0, 5)} empty="No obvious gaps." />
        </div>
      </div>
    </Card>
  );
});
