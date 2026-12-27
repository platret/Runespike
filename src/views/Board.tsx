import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { initBoard, showPage, useBoard, useBoardPage } from "../app/boardStore";
import { broadcast, isTauri, on, setMatchWindow, startDrag, startResize, type ResizeDirection } from "../bridge";
import type { PickReason } from "../engine/counterPicks";
import type { DownBuilding } from "../engine/objectives";
import { signedPct } from "../engine/pickOptions";
import { t, tf, useLanguage } from "../i18n";
import { BuildCards } from "../ui/BuildCards";
import { BuyNext } from "../ui/BuyNext";
import { AbilityChip, CounterCard } from "../ui/CounterCard";
import { Kbd } from "../ui/controls";
import { clock, gold } from "../ui/format";
import { goalText, goalValue } from "../ui/goalText";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { LogoMark } from "../ui/LogoMark";
import { ObjectiveIcon } from "../ui/ObjectiveIcon";
import { RoleTag } from "../ui/RoleIcon";
import { SwapAdvice } from "../ui/SwapAdvice";
import { Tip } from "../ui/Tip";
import { BoardBotLane } from "./BoardBotLane";
import { BoardCompare } from "./BoardCompare";
import { Face, OBJECTIVE, games, pct1, roleName, signed, tone } from "./boardParts";
import { Team } from "./BoardTeam";
import { IMPORT_BUILD_EVENT, IMPORTED_EVENT, PICK_BUILD_EVENT, type BoardBuilds, type BoardChampion, type BoardGoal, type BoardItem, type BoardLane, type BoardPage, type BoardPick, type BoardSwap, type BoardView } from "./boardView";
import "./board.css";

export { initBoard };

const LIVE_STATS_OFF = "Live stats are off, so there are no win rates to compare.";
const NO_RATES = "The stats site didn't answer, so there are no win rates right now.";
const LANE: Record<NonNullable<DownBuilding["lane"]>, string> = { top: "Top", mid: "Mid", bot: "Bot" };

function reasonText(r: PickReason): string {
  if (r.k === "burst") return t("Bursts their squishy team");
  const names = r.names.join(", ");
  if (r.k === "shred") return tf("Shreds {names}", { names });
  if (r.k === "safe") return tf("Can get away from {names}", { names });
  if (r.k === "exposed") return tf("Easy target for {names}", { names });
  return tf("Struggles into {names}", { names });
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

function SwapRow({ s }: { s: BoardSwap }) {
  const from = s.source === "bench" ? "On the bench" : s.source === "team" ? "On your team" : "";
  return (
    <li className={`bd-pick bd-swap ${s.source === "you" ? "is-mine" : ""}`}>
      <Face c={s.champion} size={36} />
      <span className="bd-who">
        <span className="bd-name">
          <strong>{s.champion.name}</strong>
          {s.source === "you" && <span className="badge badge-gold">{t(s.verdict)}</span>}
        </span>
        {s.source !== "you" && (
          <span className="bd-reasons">
            {from && <span className="bd-dim">{t(from)}</span>}
            {(s.source === "card" || s.tone === "up" || s.tone === "even") && <span className={s.tone === "up" ? "is-good" : "bd-dim"}>{t(s.verdict)}</span>}
          </span>
        )}
      </span>
      <span className="bd-stat tnum">{s.delta !== undefined && <b className={s.tone === "up" ? "is-good" : s.tone === "down" ? "is-bad" : ""}>{signedPct(s.delta)}</b>}</span>
      <span className="bd-stat tnum">
        {s.winRate !== undefined && <b className={tone(s.winRate)}>{pct1(s.winRate)}</b>}
        {s.grade && <span className="bd-dim">{tf("{grade} tier", { grade: s.grade })}</span>}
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

type Import = "" | "busy" | "ok" | "bad";
const IMPORT_LABEL: Record<Import, string> = { "": "Import runes and items", busy: "Importing…", ok: "Imported to League", bad: "Couldn't import to League" };

function ImportButton() {
  const [state, setState] = useState<Import>("");
  useEffect(() => {
    const off = on<boolean>(IMPORTED_EVENT, (ok) => setState(ok ? "ok" : "bad"));
    return () => void off.then((stop) => stop());
  }, []);
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(""), 4000);
    return () => clearTimeout(timer);
  }, [state]);
  const start = () => {
    setState("busy");
    void broadcast(IMPORT_BUILD_EVENT, null);
  };
  return (
    <button type="button" className="btn btn-primary btn-sm bd-import" disabled={state === "busy"} aria-live="polite" onClick={start}>
      {t(IMPORT_LABEL[state])}
    </button>
  );
}

function Builds({ builds, picking = false }: { builds?: BoardBuilds; picking?: boolean }) {
  if (!builds) return null;
  const k = builds.kit;
  return (
    <section className="bd-builds" aria-label={tf("{champion} builds", { champion: builds.champion.name })}>
      <BuildCards builds={builds} onPick={(i) => void broadcast(PICK_BUILD_EVENT, i)} />
      {picking && builds.canImport && <ImportButton />}
      {k && (
        <dl className="bd-kit">
          <KitRow title="Runes" items={k.runes} />
          <KitRow title="Spells" items={k.spells} />
          <KitRow title="Start with" items={k.starter} />
          <KitRow title="Boots" items={k.boots && [k.boots]} />
          <KitRow title={builds.list.length ? "After the core" : "Items"} items={k.later} />
          <KitRow title="Max first">{k.skills.length > 0 && <b>{k.skills.join(" › ")}</b>}</KitRow>
        </dl>
      )}
    </section>
  );
}

function Counters({ v: { counters, laner, mode } }: { v: BoardView }) {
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
          <h3>{t(mode === "arena" ? "What to avoid from the other teams" : "What to avoid from the rest of their team")}</h3>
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

function Swaps({ v: { swaps, picks, mode } }: { v: BoardView }) {
  if (!swaps) return null;
  const { list, me, upgrade } = swaps;
  const title = t(list.some((s) => s.source === "card") ? "Pick a card" : "Keep or swap");
  return (
    <section className="bd-center" aria-label={title}>
      <header className="bd-head">
        <div>
          <h2>{title}</h2>
          <p className="bd-dim">{t("What you can get, best win rate first")}</p>
        </div>
      </header>
      {picks.status !== "ready" ? (
        <p className="bd-note">{t(picks.status === "loading" ? "Loading win rates…" : picks.status === "off" ? LIVE_STATS_OFF : NO_RATES)}</p>
      ) : !list.length ? (
        <p className="bd-note">{t("Rerolls and bench picks show up here.")}</p>
      ) : (
        <>
          {me && (upgrade || list.length > 1) && <SwapAdvice mode={mode} me={me} upgrade={upgrade} />}
          <div className="bd-cols">
            <span />
            <span>{me && tf("vs {laner}", { laner: me })}</span>
            <span>{t("Win rate")}</span>
          </div>
          <ol>
            {list.map((s) => (
              <SwapRow key={s.champion.id} s={s} />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function Picks({ v }: { v: BoardView }) {
  const { picks, laner, role, lane, enemies } = v;
  if (v.swaps) return <Swaps v={v} />;
  const arena = v.mode === "arena";
  if (picks.status === "off" || !(role || arena)) {
    return (
      <section className="bd-center">
        <p className="bd-note">{t(arena ? LIVE_STATS_OFF : "Pick suggestions show once League gives you a role and live stats are on.")}</p>
      </section>
    );
  }
  const name = role ? roleName(role) : "";
  const title = role ? tf("Best {role} picks", { role: name }) : t("Best picks");
  const known = enemies.some((e) => e.champion);
  const against = laner
    ? tf("Against {laner} and the rest of their team", { laner: laner.name })
    : known
      ? tf("Their {role} isn't picked yet, so this looks at the rest of their team", { role: name })
      : t("Nobody on their team is picked yet, so this is by overall win rate");
  const sub = arena ? tf("The strongest champions in {mode} this patch.", { mode: "Arena" }) : against;
  return (
    <section className="bd-center" aria-label={title}>
      <header className="bd-head">
        <div>
          <h2>{title}</h2>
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
            <span>{t(arena ? "Top 3" : "Overall")}</span>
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
            <td>
              <RoleTag position={l.role}>{roleName(l.role)}</RoleTag>
            </td>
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

const buildingName = ({ id, ally, lane }: DownBuilding) =>
  id === "nexusTower" ? t(ally ? "Your Nexus tower" : "Their Nexus tower") : tf(ally ? "Your inhibitor {lane}" : "Their inhibitor {lane}", { lane: lane ? t(LANE[lane]) : "" });

function Timers({ v: { objectives: o, down = [], gameTime } }: { v: BoardView }) {
  if (!o && !down.length) return null;
  return (
    <ul className="bd-timers">
      {o?.timers.map((x) => (
        <li key={x.id} className={x.up ? "is-up" : x.at - gameTime <= 60 ? "is-soon" : ""}>
          <ObjectiveIcon id={x.id} />
          <span>{t(OBJECTIVE[x.id])}</span>
          <b className="tnum">{x.up ? t("Up now") : clock(x.at - gameTime)}</b>
          <span className="bd-dim tnum">{x.up ? (x.leaves ? tf("until {time}", { time: clock(x.leaves) }) : "") : tf("at {time}", { time: clock(x.at) })}</span>
        </li>
      ))}
      {o?.buffs.map((b) => (
        <li key={`buff-${b.id}`} className={b.ally ? "is-ally" : "is-enemy"}>
          <ObjectiveIcon id={b.id} />
          <span>{tf(b.ally ? "Your {buff} buff" : "Their {buff} buff", { buff: t(OBJECTIVE[b.id]) })}</span>
          <b className="tnum">{clock(b.ends - gameTime)}</b>
        </li>
      ))}
      {down.map((b) => (
        <li key={`${b.id}-${b.ally}-${b.lane}-${b.back}`} className={b.ally ? "is-ally" : "is-enemy"}>
          <ObjectiveIcon id={b.id} />
          <span>{buildingName(b)}</span>
          <b className="tnum">{clock(b.back - gameTime)}</b>
        </li>
      ))}
    </ul>
  );
}

function GoalNow({ goal }: { goal: BoardGoal }) {
  return (
    <p className="bd-goal">
      <span className="bd-dim">{t("Your goal")}</span>
      <span>{goalText(goal)}</span>
      {goal.value !== undefined && <b className={`tnum ${goal.met ? "is-good" : "is-warn"}`}>{tf("now {n}", { n: goalValue(goal.kind, goal.value) })}</b>}
    </p>
  );
}

function Status({ v }: { v: BoardView }) {
  const o = v.objectives;
  if (!v.gold && !o && !v.down) return null;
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
      <Timers v={v} />
      {v.goal && <GoalNow goal={v.goal} />}
    </div>
  );
}

function ChampSelect({ v }: { v: BoardView }) {
  const hidden = v.allies.some((p) => !p.isMe && !p.named);
  const locked = v.allies.some((p) => p.isMe && p.locked);
  const build = <Builds builds={v.builds} picking />;
  return (
    <div className="bd-teams">
      <Team title={t("Your team")} players={v.allies} bans={v.bans.ally} damage={v.damage?.ally} note={hidden ? t("League hides names in this queue. Their stats show on the loading screen.") : undefined} />
      {locked && build}
      <Team title={enemyTitle(v)} players={v.enemies} bans={v.bans.enemy} damage={v.damage?.enemy} enemy />
      <div className="bd-now">
        {(!locked || v.swaps) && <Picks key="picks" v={v} />}
        <div className="bd-stack">
          {!locked && build}
          {locked && <LaneRate v={v} />}
          {v.botLane && <BoardBotLane lane={v.botLane} />}
          <Counters key={v.laner?.id ?? "none"} v={v} />
        </div>
      </div>
    </div>
  );
}

function Match({ v }: { v: BoardView }) {
  return (
    <div className="bd-game">
      {v.stage === "game" ? <Status v={v} /> : <LaneRate v={v} />}
      {v.stage === "game" && (
        <div className="bd-now">
          {v.buy && <BuyNext advice={v.buy} title={t("Buy next")} />}
          {(v.compare || v.lanes.length > 0) && (
            <div className="bd-stack">
              {v.compare && <BoardCompare data={v.compare} laner={v.laner} />}
              <Lanes lanes={v.lanes} />
            </div>
          )}
        </div>
      )}
      {v.stage === "game" && v.gold && <GoldGraph history={v.goldHistory} />}
      {v.botLane && <BoardBotLane lane={v.botLane} />}
      <Counters key={v.laner?.id} v={v} />
      <Builds builds={v.builds} />
    </div>
  );
}

function Players({ v }: { v: BoardView }) {
  return (
    <div className="bd-teams">
      <Team title={t("Your team")} players={v.allies} damage={v.damage?.ally} />
      <Team title={enemyTitle(v)} players={v.enemies} damage={v.damage?.enemy} enemy />
    </div>
  );
}

function PageTabs({ hotkeys }: { hotkeys: BoardView["hotkeys"] }) {
  const page = useBoardPage();
  return (
    <div className="bd-tabs" role="tablist" aria-label={t("Match window")}>
      {PAGES.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={page === id} onClick={() => showPage(id)}>
          {t(label)}
          {hotkeys[id] && <Kbd>{hotkeys[id]}</Kbd>}
        </button>
      ))}
    </div>
  );
}

const PAGES: Array<[BoardPage, string]> = [
  ["match", "Your match"],
  ["players", "Players"],
];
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

const enemyTitle = (v: BoardView) => t(v.mode === "arena" ? "Enemies" : "Enemy team");

export default function Board() {
  const v = useBoard();
  useLanguage(v?.language ?? "en");
  const page = useBoardPage();
  const stage = v?.stage ?? "idle";
  return (
    <div className="board" data-stage={stage}>
      <header className="bd-bar" onMouseDown={drag}>
        <LogoMark size={20} />
        <h1>{t(TITLE[stage])}</h1>
        {stage === "game" && <span className="bd-clock tnum">{clock(v!.gameTime)}</span>}
        {v?.role && stage !== "idle" && (
          <span className="badge badge-gold">
            <RoleTag position={v.role} size={14}>
              {tf("You: {role}", { role: roleName(v.role) })}
            </RoleTag>
          </span>
        )}
        {v && (stage === "loading" || stage === "game") && <PageTabs hotkeys={v.hotkeys} />}
        <button type="button" className="icon-btn" onClick={() => void setMatchWindow(false)} aria-label={t("Hide window")} title={t("Hide window")}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <main className="bd-body">
        {!v || stage === "idle" ? (
          <p className="bd-note is-idle">{t("Both teams show here when champ select starts.")}</p>
        ) : stage === "champselect" ? (
          <ChampSelect v={v} />
        ) : (
          <div role="tabpanel" aria-label={t(page === "match" ? "Your match" : "Players")}>{page === "match" ? <Match v={v} /> : <Players v={v} />}</div>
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
