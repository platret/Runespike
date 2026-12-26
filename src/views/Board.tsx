import { useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { initBoard, useBoard } from "../app/boardStore";
import { broadcast, isTauri, setMatchWindow, startDrag, startResize, type ResizeDirection } from "../bridge";
import type { PickReason } from "../engine/counterPicks";
import type { ObjectiveId } from "../engine/objectives";
import { POSITION_LABEL, type TierPosition } from "../engine/sources/tierlists";
import { t, tf, useLanguage } from "../i18n";
import { te } from "../i18nText";
import { BuildCards } from "../ui/BuildCards";
import { BuyNext } from "../ui/BuyNext";
import { AbilityChip, CounterCard } from "../ui/CounterCard";
import { clock, gold } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { LogoMark } from "../ui/LogoMark";
import { Tip } from "../ui/Tip";
import { PICK_BUILD_EVENT, type BoardBuilds, type BoardChampion, type BoardDamage, type BoardItem, type BoardLane, type BoardPick, type BoardPlayer, type BoardProfile, type BoardView } from "./boardView";
import "./board.css";

export { initBoard };

const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;
const games = (n: number) => n.toLocaleString("en-US");
const tone = (x: number) => (x >= 0.51 ? "is-good" : x <= 0.49 ? "is-bad" : "");
const signed = (n: number, text: string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${text}`;
const roleName = (r: TierPosition) => t(POSITION_LABEL[r]);

const OBJECTIVE: Record<ObjectiveId, string> = { dragon: "Dragon", elder: "Elder Dragon", grubs: "Voidgrubs", herald: "Rift Herald", baron: "Baron" };

function reasonText(r: PickReason): string {
  if (r.k === "burst") return t("Bursts their squishy team");
  const names = r.names.join(", ");
  if (r.k === "shred") return tf("Shreds {names}", { names });
  if (r.k === "safe") return tf("Can get away from {names}", { names });
  if (r.k === "exposed") return tf("Easy target for {names}", { names });
  return tf("Struggles into {names}", { names });
}

function Face({ c, size, className = "" }: { c?: BoardChampion; size: number; className?: string }) {
  if (!c) return <span className={`bd-empty ${className}`} style={{ width: size, height: size }} />;
  return <GameIcon src={c.icon} name={c.name} size={size} className={className} />;
}

function DamageBar({ d }: { d?: BoardDamage }) {
  if (!d) return null;
  const ad = Math.round((d.ad / (d.ad + d.ap || 1)) * 100);
  return (
    <span className="bd-damage" role="img" aria-label={tf("{ad}% physical, {ap}% magic damage", { ad, ap: 100 - ad })}>
      <span className="bd-damage-text">AD {ad}%</span>
      <span className="bd-damage-bar">
        <i className="is-ad" style={{ flexGrow: ad }} />
        <i className="is-ap" style={{ flexGrow: 100 - ad }} />
      </span>
      <span className="bd-damage-text">AP {100 - ad}%</span>
    </span>
  );
}

function Bans({ list }: { list: BoardChampion[] }) {
  if (!list.length) return null;
  return (
    <span className="bd-bans">
      <span className="bd-dim">{t("Bans")}</span>
      {list.map((c) => (
        <Tip key={c.id} content={c.name}>
          <Face c={c} size={24} className="bd-ban" />
        </Tip>
      ))}
    </span>
  );
}

function RankLine({ p }: { p: BoardProfile }) {
  const rank = p.tier ? p.rank.replace(p.tier, t(p.tier)) : p.rank && t(p.rank);
  return (
    <span className="bd-sub tnum">
      {rank && <b>{rank}</b>}
      {p.level !== undefined && <span>{tf("Level {n}", { n: p.level })}</span>}
      {p.winRate !== undefined && (
        <span>
          <span className={tone(p.winRate / 100)}>{p.winRate}%</span> {tf("of {n} games", { n: p.games })}
        </span>
      )}
    </span>
  );
}

function Tags({ p }: { p: BoardProfile }) {
  if (!p.tags.length) return null;
  return (
    <span className="bd-chips">
      {p.tags.map((x) => (
        <Tip key={x.label} content={te(x.detail)}>
          <span className={`badge bd-chip is-${x.tone}`}>{te(x.label)}</span>
        </Tip>
      ))}
    </span>
  );
}

function Form({ form }: { form: boolean[] }) {
  if (!form.length) return null;
  const wins = form.filter(Boolean).length;
  return (
    <span className="bd-form" role="img" aria-label={tf("{w} wins in the last {n} games", { w: wins, n: form.length })}>
      {form.map((w, i) => (
        <i key={i} className={w ? "is-win" : ""} />
      ))}
    </span>
  );
}

function PlayerRow({ p, enemy }: { p: BoardPlayer; enemy: boolean }) {
  const profile = typeof p.profile === "object" ? p.profile : undefined;
  const title = p.champion?.name ?? t(enemy ? "Not picked yet" : "Picking");
  return (
    <li className={`bd-player ${p.isMe ? "is-me" : ""} ${p.locked ? "" : "is-open"}`}>
      <span className="bd-face">
        <Face c={p.champion} size={44} />
        {p.live && <span className="bd-level tnum">{p.live.level}</span>}
      </span>
      <span className="bd-who">
        <span className="bd-name">
          <strong>{title}</strong>
          {p.isMe ? <span className="bd-you">{t("You")}</span> : p.name && <span className="bd-dim">{p.name}</span>}
        </span>
        {profile ? (
          <RankLine p={profile} />
        ) : (
          <span className="bd-sub">{p.profile === "loading" ? t("Looking up player…") : p.role ? roleName(p.role) : ""}</span>
        )}
        {profile?.champion && p.champion && (
          <span className="bd-sub tnum">
            {tf("{n} games on {champion}", { n: profile.champion.games, champion: p.champion.name })}
            <span className={tone(profile.champion.winRate / 100)}>{profile.champion.winRate}%</span>
          </span>
        )}
        {profile && <Tags p={profile} />}
        {!profile && p.notes.length > 0 && (
          <span className="bd-chips">
            {p.notes.map((n) => (
              <span key={n} className="badge bd-chip">
                {t(n)}
              </span>
            ))}
          </span>
        )}
      </span>
      <span className="bd-side">
        {p.live ? (
          <>
            <span className="bd-kda tnum">
              {p.live.killShare !== undefined && <span className="bd-dim">{tf("in {n}% of kills", { n: Math.round(p.live.killShare * 100) })}</span>}
              <b>
                {p.live.kills} / {p.live.deaths} / {p.live.assists}
              </b>
            </span>
            <span className="bd-dim tnum">
              {[p.live.cs !== undefined && tf("{n} CS", { n: p.live.cs }), p.live.csPerMin !== undefined && tf("{n} a minute", { n: p.live.csPerMin }), tf("{n} gold", { n: gold(p.live.gold) })].filter(Boolean).join(" · ")}
            </span>
            <span className="bd-items">
              {p.live.items.map((i, n) => (
                <GameIcon key={`${i.id}-${n}`} src={i.icon} name={i.name} size={20} />
              ))}
            </span>
          </>
        ) : profile ? (
          <Form form={profile.form} />
        ) : (
          p.grade && <span className="badge">{tf("{grade} tier", { grade: p.grade })}</span>
        )}
      </span>
    </li>
  );
}

function Team({ title, players, bans, damage, enemy = false }: { title: string; players: BoardPlayer[]; bans: BoardChampion[]; damage?: BoardDamage; enemy?: boolean }) {
  return (
    <section className={`bd-team ${enemy ? "is-enemy" : "is-ally"}`} aria-label={title}>
      <header className="bd-head">
        <h2>{title}</h2>
        <DamageBar d={damage} />
      </header>
      {players.length ? (
        <ul>
          {players.map((p) => (
            <PlayerRow key={p.key} p={p} enemy={enemy} />
          ))}
        </ul>
      ) : (
        <p className="bd-note">{t(enemy ? "League shows their picks later in this mode." : "Waiting for your team.")}</p>
      )}
      <Bans list={bans} />
    </section>
  );
}

function PickRow({ p, n, laner }: { p: BoardPick; n?: number; laner?: BoardChampion }) {
  return (
    <li className="bd-pick">
      <span className="bd-num tnum">{n}</span>
      <Face c={p.champion} size={36} />
      <span className="bd-who">
        <span className="bd-name">
          <strong>{p.champion.name}</strong>
          {p.favorite && <Icon name="star" size={13} className="bd-star" />}
        </span>
        <span className="bd-reasons">
          {p.reasons.map((r) => (
            <span key={r.k} className={r.good ? "is-good" : "is-bad"}>
              {r.good ? "+" : "−"} {reasonText(r)}
            </span>
          ))}
        </span>
      </span>
      {laner && (
        <span className="bd-stat tnum">
          {p.lane ? (
            <>
              <b className={tone(p.lane.winRate)}>{pct1(p.lane.winRate)}</b>
              <span className="bd-dim">{tf("{n} games", { n: games(p.lane.games) })}</span>
            </>
          ) : (
            <span className="bd-dim">{t("Too few games")}</span>
          )}
        </span>
      )}
      <span className="bd-stat tnum">
        <b className={tone(p.winRate)}>{pct1(p.winRate)}</b>
        <span className="bd-dim">{tf("{grade} tier", { grade: p.grade })}</span>
      </span>
    </li>
  );
}

function KitRow({ title, items, children }: { title: string; items?: BoardItem[]; children?: ReactNode }) {
  if (!items?.length && !children) return null;
  return (
    <div className="bd-kit-row">
      <dt>{t(title)}</dt>
      <dd>
        {items?.map((it, i) => (
          <Tip key={`${it.id}-${i}`} content={it.name}>
            <GameIcon src={it.icon} name={it.name} size={28} />
          </Tip>
        ))}
        {children}
      </dd>
    </div>
  );
}

function Builds({ builds }: { builds?: BoardBuilds }) {
  if (!builds) return null;
  const k = builds.kit;
  return (
    <section className="bd-builds" aria-label={tf("{champion} builds", { champion: builds.champion.name })}>
      <BuildCards builds={builds} onPick={(i) => void broadcast(PICK_BUILD_EVENT, i)} />
      {k && (
        <dl className="bd-kit">
          <KitRow title="Runes" items={k.runes} />
          <KitRow title="Spells" items={k.spells} />
          <KitRow title="Start with" items={k.starter} />
          <KitRow title="Boots" items={k.boots && [k.boots]} />
          <KitRow title="After the core" items={k.later} />
          <KitRow title="Max first">{k.skills.length > 0 && <b>{k.skills.join(" › ")}</b>}</KitRow>
        </dl>
      )}
    </section>
  );
}

function Counters({ v: { counters, laner } }: { v: BoardView }) {
  const [picked, setPicked] = useState("");
  const faces = useRef<HTMLDivElement>(null);
  const card = counters.find((c) => c.enemy.id === picked) ?? counters[0];
  if (!card) return null;
  const title = tf("How to counter {name}", { name: card.enemy.name });
  const rest = counters.filter((c) => c !== card);
  const pick = (id: string) => {
    setPicked(id);
    faces.current?.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus();
  };
  return (
    <section className="bd-counter" aria-label={title}>
      <header className="bd-head">
        <div className="bd-name">
          <h2>{title}</h2>
          {card.enemy.id === laner?.id && <span className="badge">{t("Lane opponent")}</span>}
        </div>
        {rest.length > 0 && (
          <div ref={faces} className="bd-foes" role="group" aria-label={t("Enemy team")}>
            {counters.map(({ enemy }) => (
              <Tip key={enemy.id} content={enemy.name}>
                <button type="button" data-id={enemy.id} aria-pressed={enemy.id === card.enemy.id} aria-label={enemy.name} onClick={() => setPicked(enemy.id)}>
                  <Face c={enemy} size={28} />
                </button>
              </Tip>
            ))}
          </div>
        )}
      </header>
      <CounterCard card={card} />
      {rest.length > 0 && (
        <>
          <h3>{t("What to avoid from the rest of their team")}</h3>
          <ul className="bd-rest">
            {rest.map(({ enemy, dodge: [first] }) => (
              <li key={enemy.id}>
                <button type="button" onClick={() => pick(enemy.id)}>
                  <Face c={enemy} size={28} />
                  <strong>{enemy.name}</strong>
                  {first && <AbilityChip a={first.ability} size={24} />}
                  <span>{first?.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Picks({ v }: { v: BoardView }) {
  const { picks, laner, role, lane, enemies } = v;
  if (picks.status === "off" || !role) {
    return (
      <section className="bd-center">
        <p className="bd-note">{t(v.mode === "sr" ? "Pick suggestions show once League gives you a role and live stats are on." : "Pick suggestions are for Summoner's Rift.")}</p>
      </section>
    );
  }
  const name = roleName(role);
  const known = enemies.some((e) => e.champion);
  const sub = laner
    ? tf("Against {laner} and the rest of their team", { laner: laner.name })
    : known
      ? tf("Their {role} isn't picked yet, so this looks at the rest of their team", { role: name })
      : t("Nobody on their team is picked yet, so this is by overall win rate");
  return (
    <section className="bd-center" aria-label={tf("Best {role} picks", { role: name })}>
      <header className="bd-head">
        <div>
          <h2>{tf("Best {role} picks", { role: name })}</h2>
          <p className="bd-dim">{sub}</p>
        </div>
      </header>
      {lane && laner && (
        <p className="bd-lane">
          <Face c={lane.me} size={28} />
          <span>{tf("{me} wins {pct} against {laner}", { me: lane.me.name, pct: pct1(lane.winRate), laner: laner.name })}</span>
          <span className="bd-dim tnum">{tf("{n} games", { n: games(lane.games) })}</span>
        </p>
      )}
      {v.banFor && v.banIdeas.length > 0 && (
        <div className="bd-banidea">
          <span>{tf("Worth banning if you play {champion}", { champion: v.banFor.name })}</span>
          {v.banIdeas.map((b) => (
            <span key={b.champion.id} className="bd-banpick">
              <Face c={b.champion} size={28} />
              <span>{b.champion.name}</span>
              <b className={`tnum ${tone(b.winRate)}`}>{pct1(b.winRate)}</b>
            </span>
          ))}
        </div>
      )}
      {picks.status !== "ready" ? (
        <p className="bd-note">{t(picks.status === "error" ? "OP.GG didn't answer, so there are no pick suggestions right now." : "Loading win rates…")}</p>
      ) : (
        <>
          <div className="bd-cols">
            <span />
            {laner && (
              <span>
                {picks.laneStatus === "loading" ? t("Loading…") : picks.laneStatus === "error" ? t("No matchup data") : tf("vs {laner}", { laner: laner.name })}
              </span>
            )}
            <span>{t("Overall")}</span>
          </div>
          <ol>
            {picks.best.map((p, i) => (
              <PickRow key={p.champion.id} p={p} n={i + 1} laner={laner} />
            ))}
          </ol>
          {picks.yours.length > 0 && (
            <>
              <h3>{t("Your starred champions")}</h3>
              <ol>
                {picks.yours.map((p) => (
                  <PickRow key={p.champion.id} p={p} laner={laner} />
                ))}
              </ol>
            </>
          )}
        </>
      )}
    </section>
  );
}

function GoldGraph({ history }: { history: BoardView["goldHistory"] }) {
  const [at, setAt] = useState<number | null>(null);
  const { path, area, max, end } = useMemo(() => {
    const top = Math.max(1000, ...history.map((h) => Math.abs(h.diff)));
    const last = history[history.length - 1]?.t ?? 1;
    const pts = history.map((h) => `${((h.t / last) * 100).toFixed(2)},${(50 - (h.diff / top) * 46).toFixed(2)}`);
    return { path: `M${pts.join("L")}`, area: `M${((history[0]?.t ?? 0) / last) * 100},50L${pts.join("L")}L100,50Z`, max: top, end: last };
  }, [history]);
  if (history.length < 3) return <p className="bd-note">{t("The gold graph starts a minute into the game.")}</p>;
  const shown = history[at ?? history.length - 1]!;
  const move = (e: MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const target = ((e.clientX - box.left) / box.width) * end;
    setAt(history.reduce((best, h, i) => (Math.abs(h.t - target) < Math.abs(history[best]!.t - target) ? i : best), 0));
  };
  return (
    <figure className="bd-graph">
      <figcaption>
        <span>{t("Item gold lead")}</span>
        <span className="tnum">
          {clock(shown.t)} · <b>{signed(shown.diff, gold(Math.abs(shown.diff)))}</b>
        </span>
      </figcaption>
      <div className="bd-plot" onMouseMove={move} onMouseLeave={() => setAt(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={tf("Item gold lead over time, now {gold}", { gold: signed(shown.diff, gold(Math.abs(shown.diff))) })}>
          <defs>
            <clipPath id="bd-ahead">
              <rect x="0" y="0" width="100" height="50" />
            </clipPath>
            <clipPath id="bd-behind">
              <rect x="0" y="50" width="100" height="50" />
            </clipPath>
          </defs>
          {(["ahead", "behind"] as const).map((side) => (
            <g key={side} clipPath={`url(#bd-${side})`} className={`is-${side}`}>
              <path d={area} className="bd-area" />
              <path d={path} className="bd-line" />
            </g>
          ))}
          <line x1="0" x2="100" y1="50" y2="50" className="bd-zero" />
          {at !== null && <line x1={(shown.t / end) * 100} x2={(shown.t / end) * 100} y1="0" y2="100" className="bd-cross" />}
        </svg>
        <span className="bd-axis is-top tnum">
          {t("You")} +{gold(max)}
        </span>
        <span className="bd-axis is-bottom tnum">
          {t("Them")} +{gold(max)}
        </span>
      </div>
    </figure>
  );
}

function Lanes({ lanes }: { lanes: BoardLane[] }) {
  if (!lanes.length) return null;
  const top = Math.max(1000, ...lanes.map((l) => Math.abs(l.gold)));
  return (
    <table className="bd-lanes">
      <thead>
        <tr>
          <th>{t("Lane")}</th>
          <th>{t("Item gold lead")}</th>
          <th className="tnum">{t("Gold")}</th>
          <th className="tnum">CS</th>
          <th className="tnum">{t("Level")}</th>
        </tr>
      </thead>
      <tbody>
        {lanes.map((l) => (
          <tr key={l.role} className={l.mine ? "is-mine" : ""}>
            <td>{roleName(l.role)}</td>
            <td>
              <span className="bd-diff">
                <i className={l.gold >= 0 ? "is-ahead" : "is-behind"} style={{ width: `${(Math.abs(l.gold) / top) * 50}%` }} />
              </span>
            </td>
            <td className="tnum">{signed(l.gold, gold(Math.abs(l.gold)))}</td>
            <td className="tnum">{l.cs === undefined ? "–" : signed(l.cs, String(Math.abs(l.cs)))}</td>
            <td className="tnum">{signed(l.level, String(Math.abs(l.level)))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LaneRate({ v: { lane, laner } }: { v: BoardView }) {
  if (!lane || !laner) return null;
  return (
    <p className="bd-lane">
      <Face c={lane.me} size={28} />
      <span>{tf("{me} wins {pct} against {laner}", { me: lane.me.name, pct: pct1(lane.winRate), laner: laner.name })}</span>
      <span className="bd-dim tnum">{tf("{n} games", { n: games(lane.games) })}</span>
    </p>
  );
}

function Status({ v }: { v: BoardView }) {
  const o = v.objectives;
  return (
    <div className="bd-status">
      {v.gold && v.kills && (
        <div className="bd-score">
          <span className="bd-dim">{t("Kills")}</span>
          <b className="tnum">
            <span className="is-us">{v.kills.ally}</span> : <span className="is-them">{v.kills.enemy}</span>
          </b>
          <span className="bd-dim">{t("Item gold")}</span>
          <b className="tnum">
            <span className="is-us">{gold(v.gold.ally)}</span> : <span className="is-them">{gold(v.gold.enemy)}</span>
          </b>
          {o && (
            <>
              <span className="bd-dim">{t("Dragons")}</span>
              <b className="tnum">
                <span className="is-us">{o.dragons.ally}</span> : <span className="is-them">{o.dragons.enemy}</span>
              </b>
            </>
          )}
        </div>
      )}
      <LaneRate v={v} />
      {o && (
        <ul className="bd-timers">
          {o.timers.map((x) => (
            <li key={x.id} className={x.up ? "is-up" : x.at - v.gameTime <= 60 ? "is-soon" : ""}>
              <span>{t(OBJECTIVE[x.id])}</span>
              <b className="tnum">{x.up ? t("Up now") : clock(x.at - v.gameTime)}</b>
              <span className="bd-dim tnum">{x.up ? (x.leaves ? tf("until {time}", { time: clock(x.leaves) }) : "") : tf("at {time}", { time: clock(x.at) })}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Game({ v }: { v: BoardView }) {
  const live = v.stage === "game";
  return (
    <div className="bd-game">
      {live && <Status v={v} />}
      {!live && <LaneRate v={v} />}
      <div className="bd-teams">
        <Team title={t("Your team")} players={v.allies} bans={[]} damage={v.damage?.ally} />
        <Team title={t("Enemy team")} players={v.enemies} bans={[]} damage={v.damage?.enemy} enemy />
      </div>
      <div className="bd-now">
        {v.buy && <BuyNext advice={v.buy} title={t("Buy next")} />}
        <Counters key={v.laner?.id} v={v} />
      </div>
      <Builds builds={v.builds} />
      {live && v.gold && (
        <div className="bd-charts">
          <GoldGraph history={v.goldHistory} />
          <Lanes lanes={v.lanes} />
        </div>
      )}
    </div>
  );
}

const TITLE: Record<BoardView["stage"], string> = { idle: "Match window", champselect: "Champ select", loading: "Loading screen", game: "In game" };
const EDGES: Array<[ResizeDirection, string]> = [
  ["North", "n"],
  ["South", "s"],
  ["East", "e"],
  ["West", "w"],
  ["NorthEast", "ne"],
  ["NorthWest", "nw"],
  ["SouthEast", "se"],
  ["SouthWest", "sw"],
];

function drag(e: MouseEvent<HTMLElement>) {
  if (e.button === 0 && !(e.target as HTMLElement).closest("button")) void startDrag();
}

export default function Board() {
  const v = useBoard();
  useLanguage(v?.language ?? "en");
  const stage = v?.stage ?? "idle";
  const locked = !!v?.allies.some((p) => p.isMe && p.locked);
  return (
    <div className="board" data-stage={stage}>
      <header className="bd-bar" onMouseDown={drag}>
        <LogoMark size={20} />
        <h1>{t(TITLE[stage])}</h1>
        {stage === "game" && <span className="bd-clock tnum">{clock(v!.gameTime)}</span>}
        {v?.role && stage !== "idle" && <span className="badge badge-gold">{tf("You: {role}", { role: roleName(v.role) })}</span>}
        <button type="button" className="icon-btn" onClick={() => void setMatchWindow(false)} aria-label={t("Hide window")} title={v?.hotkey ? `${t("Hide window")} (${v.hotkey})` : t("Hide window")}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <main className="bd-body">
        {!v || stage === "idle" ? (
          <p className="bd-note is-idle">{t("Both teams show here when champ select starts.")}</p>
        ) : stage === "champselect" ? (
          <div className="bd-draft">
            <Team title={t("Your team")} players={v.allies} bans={v.bans.ally} damage={v.damage?.ally} />
            <div className="bd-middle">
              <Builds builds={v.builds} />
              {!locked && <Picks key="picks" v={v} />}
              <Counters key={v.laner?.id ?? "none"} v={v} />
              {locked && <Picks key="picks" v={v} />}
            </div>
            <Team title={t("Enemy team")} players={v.enemies} bans={v.bans.enemy} damage={v.damage?.enemy} enemy />
          </div>
        ) : (
          <Game v={v} />
        )}
      </main>
      {isTauri && (
        <div className="resize-grips" aria-hidden="true">
          {EDGES.map(([dir, cls]) => (
            <div key={dir} className={`grip grip-${cls}`} onMouseDown={(e) => e.button === 0 && void startResize(dir)} />
          ))}
        </div>
      )}
    </div>
  );
}
