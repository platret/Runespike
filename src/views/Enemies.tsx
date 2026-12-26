import { useMemo, useState } from "react";
import { actions, useApp, type Derived } from "../app/store";
import { analyzeComp } from "../engine/comp";
import { readEnemies } from "../engine/enemyRead";
import { gamePlan, type GamePlanPoint } from "../engine/gamePlan";
import { teamGold, visibleIntel } from "../engine/intel";
import type { EnemyLine, FedLevel } from "../engine/pickTypes";
import { shortGold } from "../engine/goldText";
import { LANES, type Lane } from "../engine/power";
import type { ScoutTag } from "../engine/sources/opggProfile";
import { findChampion } from "../engine/staticData";
import type { ThreatMeter } from "../engine/threat";
import { threatLevel } from "../engine/threatLevel";
import type { Champion, PlayerState, StaticData } from "../engine/types";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { Empty, LEVEL_LABEL, LEVEL_TONE, Meter } from "../ui/controls";
import { ARCHETYPE_LABEL } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { IntelFeed } from "../ui/IntelFeed";
import { ItemIcon } from "../ui/ItemIcon";
import { PageHeader } from "../ui/PageHeader";
import { RolesCard } from "../ui/RoleEditor";
import { RoleTag } from "../ui/RoleIcon";
import { Tip } from "../ui/Tip";
import { DAMAGE_WORD, DamageShare, Face, Kda, Tags, queueOf, roleLabel, useScoutTags } from "./liveParts";
import { ScoutPanel, type ScoutPlayer } from "./Scout";
import { TeamCompVersusCard } from "./TeamComp";
import { EnemyBuilds, TeamPowerCard } from "./TeamPower";
import "./enemies.css";

const FED_WORD: Record<FedLevel, string | null> = { fed: "Fed", ahead: "Ahead", even: null, behind: "Behind" };
const FED_CLASS: Record<FedLevel, string> = { fed: "badge badge-bad", ahead: "badge en-ahead", even: "", behind: "badge" };
const FEED_SHORT = 5;
const FEED_ALL = 30;

const inGame = (d: Derived) => (d.mode === "live" || d.mode === "demo") && !!d.game;
const championsOf = (players: PlayerState[]) => players.map((p) => p.champion).filter((c): c is Champion => !!c);
const keyOf = (p: PlayerState) => p.champion?.id ?? p.championName;
const laneOrder = (p?: PlayerState) => {
  const i = LANES.indexOf((p?.position ?? "").toUpperCase() as Lane);
  return i < 0 ? LANES.length : i;
};

const keepUnits = (text: string) => text.replace(/(?<!,) (?=\d)|(?<=\d) /g, "\u00a0");
const roleAndDamage = (e: EnemyLine, player?: PlayerState) => [roleLabel(player?.position), t(DAMAGE_WORD[e.damage])].filter(Boolean).join(" · ");

function EnemyRow({ e, player, data }: { e: EnemyLine; player?: PlayerState; data: StaticData }) {
  const word = FED_WORD[e.fedLevel];
  return (
    <tr>
      <th scope="row">
        <span className="en-who">
          <Face icon={e.icon} name={e.name} level={e.level} />
          <span>
            <span className="en-name">
              {e.name}
              {word && <span className={FED_CLASS[e.fedLevel]}>{t(word)}</span>}
            </span>
            <span className="row-note">
              <RoleTag position={player?.position}>{roleAndDamage(e, player)}</RoleTag>
            </span>
          </span>
        </span>
      </th>
      <td>
        <Kda p={e} />
      </td>
      <td>
        <span className="en-items">
          {e.items.slice(0, 6).map((it, i) => (
            <ItemIcon key={`${it.id}-${i}`} item={data.items.get(it.id)} name={it.name} size={28} />
          ))}
          {!e.items.length && <span className="dim">{t("None yet")}</span>}
        </span>
      </td>
      <td className="en-est tnum" title={tf("est. {hp} health", { hp: e.health.toLocaleString("en-US") })}>
        {keepUnits(tf("est. {armor} armor, {mr} MR", { armor: e.armor, mr: e.magicResist }))}
      </td>
    </tr>
  );
}

export function EnemyTeam({ d }: { d: Derived }) {
  const data = useApp((s) => s.data)!;
  const game = d.game!;
  const tagsOf = useScoutTags(game.gameMode);
  const read = d.picks?.team;
  const team = useMemo(() => read ?? readEnemies(game.enemies, data, d.champion?.damage ?? "mixed").team, [read, game.enemies, data, d.champion]);
  const before = !!game.loading || !inGame(d);
  const rows = team.enemies.map((e) => ({ e, player: game.enemies.find((p) => keyOf(p) === e.championId) }));
  if (before) rows.sort((a, b) => laneOrder(a.player) - laneOrder(b.player));
  return (
    <section className="section" aria-labelledby="en-title">
      <header className="section-head">
        <h2 className="section-title" id="en-title">
          {t(d.gameMode === "arena" ? "Enemies" : "Enemy team")}
        </h2>
      </header>
      {!rows.length ? (
        <p className="panel lg-note">
          <strong>{t("No enemy champions yet.")}</strong> {t("They show here once the scoreboard lists them. Until then your picks follow the usual build.")}
        </p>
      ) : (
        <div className="panel card-flush">
          <div className="en-read">
            <DamageShare ad={1 - team.apShare} ap={team.apShare} />
            {team.notes.length > 0 && <p>{team.notes.map((n) => `${te(n)}.`).join(" ")}</p>}
          </div>
          {before ? (
            <ul className="en-strip">
              {rows.map(({ e, player }, i) => (
                <li key={`${e.championId}-${i}`}>
                  <Face icon={e.icon} name={e.name} size={44} />
                  <span className="en-name">{e.name}</span>
                  <span className="row-note">
                    <RoleTag position={player?.position}>{roleAndDamage(e, player)}</RoleTag>
                  </span>
                  {player && <Tags tags={tagsOf(player)} max={1} />}
                </li>
              ))}
            </ul>
          ) : (
            <table className="table en-table">
              <thead>
                <tr>
                  <th scope="col">{t("Champion")}</th>
                  <th scope="col">{t("KDA")}</th>
                  <th scope="col">{t("Items seen")}</th>
                  <th scope="col" className="en-est">
                    {t("Defenses")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ e, player }, i) => (
                  <EnemyRow key={`${e.championId}-${i}`} e={e} player={player} data={data} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}

export function WhatChanged() {
  const intel = useApp((s) => s.intel);
  const data = useApp((s) => s.data);
  const [all, setAll] = useState(false);
  const count = visibleIntel(intel ?? [], FEED_ALL).length;
  if (!data || !count) return null;
  return (
    <section className="section" aria-labelledby="wc-title">
      <header className="section-head">
        <h2 className="section-title" id="wc-title">
          {t("What changed")}
        </h2>
        {count > FEED_SHORT && (
          <button type="button" className="btn btn-ghost btn-sm" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? t("Show less") : tf("Show all {n}", { n: count })}
          </button>
        )}
      </header>
      <div className="panel card-flush">
        <IntelFeed events={intel} data={data} max={all ? FEED_ALL : FEED_SHORT} />
      </div>
    </section>
  );
}

const planText = (pt: GamePlanPoint) => tf(pt.tpl, Object.fromEntries(Object.entries(pt.vars ?? {}).map(([k, v]) => [k, t(v)])));

export function GamePlan({ d }: { d: Derived }) {
  const game = d.game!;
  const points = useMemo(() => {
    const first = d.picks && d.plan?.order.find((r) => r.kind === "core" && !r.owned);
    return gamePlan({
      champion: d.champion,
      allies: championsOf([game.me, ...game.allies]),
      enemies: championsOf(game.enemies),
      threat: d.threat,
      mode: d.gameMode,
      firstItem: first ? { name: first.item.name, cost: first.item.cost } : undefined,
    });
  }, [game.me, game.allies, game.enemies, d.threat, d.gameMode, d.plan, d.picks, d.champion]);
  if (!points.length) return null;
  return (
    <section className="section" aria-labelledby="gp-title">
      <header className="section-head">
        <h2 className="section-title" id="gp-title">
          {t("Game plan")}
        </h2>
      </header>
      <dl className="panel card-flush gp">
        {points.map((pt) => (
          <div key={pt.kind}>
            <dt>{t(pt.title)}</dt>
            <dd>{planText(pt)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Member({ p, data, tags, value, loading, name }: { p: PlayerState; data: StaticData; tags: ScoutTag[]; value?: number; loading: boolean; name?: string }) {
  const build = p.builtAs && t(p.builtAs === "ad" ? "AD build" : "AP build");
  const note = [
    roleLabel(p.position) ?? name,
    build || (p.champion && t(ARCHETYPE_LABEL[p.champion.archetype])),
    !loading && value ? tf("{gold} in items", { gold: shortGold(value) }) : undefined,
  ];
  return (
    <li className="tm-row" data-me={p.isMe || undefined}>
      <Face icon={p.champion?.icon} name={p.championName} level={p.level} />
      <div className="tm-main">
        <div className="tm-line">
          <span className="tm-name">
            {p.champion?.name ?? p.championName}
            {p.isMe && <span className="badge">{t("You")}</span>}
          </span>
          {!loading && <Kda p={p} />}
        </div>
        <div className="tm-line">
          <span className="row-note" title={build ? t(p.builtAs === "ad" ? "Building AD (going by their items)" : "Building AP (going by their items)") : undefined}>
            <RoleTag position={p.position}>{note.filter(Boolean).join(" · ")}</RoleTag>
          </span>
          {p.items.length > 0 && (
            <span className="tm-items">
              {p.items.slice(0, 6).map((it, i) => (
                <ItemIcon key={i} item={data.items.get(it.id)} name={it.name} size={24} />
              ))}
            </span>
          )}
        </div>
        <Tags tags={tags} />
      </div>
    </li>
  );
}

function teamDamage(players: PlayerState[], mode: Derived["gameMode"], data: StaticData) {
  const pure = analyzeComp(championsOf(players), mode).damage.true;
  const { apShare } = readEnemies(players, data, "mixed").team;
  return { ad: (1 - apShare) * (1 - pure), ap: apShare * (1 - pure), true: pure };
}

function Teams({ d, data }: { d: Derived; data: StaticData }) {
  const [fixing, setFixing] = useState(false);
  const streamer = useApp((s) => s.settings.streamerMode);
  const game = d.game!;
  const tagsOf = useScoutTags(game.gameMode);
  const values = useMemo(() => new Map(teamGold({ me: game.me, allies: game.allies, enemies: game.enemies }, data).perPlayer.map((p) => [p.riotId || p.championName, p.value])), [game.me, game.allies, game.enemies, data]);
  const sides = useMemo(
    () =>
      [
        { id: "ally", title: "Your team", players: [game.me, ...game.allies] },
        { id: "enemy", title: "Enemy team", players: game.enemies },
      ]
        .filter((s) => s.players.length)
        .map((s) => ({ ...s, players: [...s.players].sort((a, b) => laneOrder(a) - laneOrder(b)), damage: teamDamage(s.players, d.gameMode, data) })),
    [game.me, game.allies, game.enemies, d.gameMode, data],
  );
  return (
    <>
      <div className="tm-sides">
        {sides.map((s) => (
          <section key={s.id} className={`section lt-${s.id}`} aria-labelledby={`tm-${s.id}`}>
            <header className="section-head">
              <h2 className="section-title" id={`tm-${s.id}`}>
                {t(s.title)}
              </h2>
              {s.id === "enemy" && d.roleGame && (
                <button type="button" className="btn btn-ghost btn-sm" aria-expanded={fixing} onClick={() => setFixing((v) => !v)}>
                  {t(fixing ? "Done" : "Wrong lanes?")}
                </button>
              )}
            </header>
            <div className="panel card-flush">
              <div className="en-read">
                <DamageShare ad={s.damage.ad} ap={s.damage.ap} pure={s.damage.true} />
              </div>
              <ul className="tm-list">
                {s.players.map((p, i) => (
                  <Member
                    key={`${keyOf(p)}-${i}`}
                    p={p}
                    data={data}
                    tags={tagsOf(p)}
                    value={values.get(p.riotId || p.championName)}
                    loading={!!game.loading}
                    name={!streamer && !p.isMe && p.riotId ? p.riotId.split("#")[0] : undefined}
                  />
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>
      {fixing && <RolesCard d={d} />}
    </>
  );
}

function sourceChampions(data: StaticData, sources: string[]): Champion[] {
  const found = sources.map((s) => findChampion(data, s.replace(/ \(.*\)$/, ""))).filter((c): c is Champion => !!c);
  return [...new Set(found)];
}

function ThreatRow({ m, data }: { m: ThreatMeter; data: StaticData }) {
  const level = threatLevel(m.value);
  const champions = sourceChampions(data, m.sources);
  return (
    <li className="th-row" data-level={level}>
      <span className="th-name">{t(m.label)}</span>
      {champions.length > 0 && (
        <Tip
          content={
            <div className="tt">
              <strong>{t(m.label)}</strong>
              <ul className="tt-list">
                {m.sources.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          }
        >
          <span className="th-faces" tabIndex={0} aria-label={champions.map((c) => c.name).join(", ")}>
            {champions.slice(0, 5).map((c) => (
              <GameIcon key={c.id} src={c.icon} name={c.name} size={24} round />
            ))}
          </span>
        </Tip>
      )}
      <span className="th-meter">
        <Meter value={m.value} tone={LEVEL_TONE[level]} />
      </span>
      <span className="th-level">{t(LEVEL_LABEL[level])}</span>
    </li>
  );
}

function Threats({ d, data }: { d: Derived; data: StaticData }) {
  const { apShare, suppress } = d.threat;
  const meters = [...d.threat.meters].sort((a, b) => b.value - a.value);
  const lean = apShare >= 0.6 ? "Mostly magic damage, so magic resist is efficient" : apShare <= 0.4 ? "Mostly physical damage, so armor is efficient" : "Mixed damage, so balance your resistances";
  return (
    <section className="section" aria-labelledby="th-title">
      <header className="section-head">
        <h2 className="section-title" id="th-title">
          {t("Threats")}
        </h2>
      </header>
      <div className="panel">
        <p className="th-lean">{t(lean)}</p>
        <ul className="th-list">
          {meters.map((m) => (
            <ThreatRow key={m.key} m={m} data={data} />
          ))}
        </ul>
        {suppress.length > 0 && (
          <div className="warn th-warn">
            <Icon name="warning" size={16} />
            <div>
              <strong>{t("Suppression:")}</strong> {suppress.join(", ")}. {t("Only Quicksilver effects remove it.")}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Scouting({ d }: { d: Derived }) {
  const scout = useApp((s) => s.scout);
  const webOn = useApp((s) => s.settings.webStats);
  const game = d.game!;
  const players: ScoutPlayer[] = [game.me, ...game.allies, ...game.enemies].map((p) => ({
    riotId: p.riotId,
    championId: p.champion?.id,
    championName: p.champion?.name ?? p.championName,
    championIcon: p.champion?.icon,
    team: p.team,
    isMe: p.isMe,
    position: p.position,
  }));
  if (!webOn) return null;
  if (!scout.region) return <p className="en-wait">{t("Waiting for the League client to report your region…")}</p>;
  const pending = Object.values(scout.profiles).filter((v) => v === "loading").length;
  const status = pending
    ? tf("Loading OP.GG profiles… {done}/{total}", { done: players.length - pending, total: players.length })
    : undefined;
  return <ScoutPanel players={players} profiles={scout.profiles} region={scout.region} status={status} queue={queueOf(game.gameMode)} />;
}

function TeamComps({ d, data }: { d: Derived; data: StaticData }) {
  const { me, allies, enemies } = d.game!;
  const ours = useMemo(() => championsOf([me, ...allies]), [me, allies]);
  const theirs = useMemo(() => championsOf(enemies), [enemies]);
  const damage = useMemo(() => ({ ally: teamDamage([me, ...allies], d.gameMode, data), enemy: teamDamage(enemies, d.gameMode, data) }), [me, allies, enemies, d.gameMode, data]);
  return d.gameMode === "arena" ? null : <TeamCompVersusCard mode={d.gameMode} allies={ours} enemies={theirs} damage={damage} />;
}

export function PlayersPanel({ d }: { d: Derived }) {
  const data = useApp((s) => s.data)!;
  const game = d.game!;
  const running = !game.loading;
  const facing = game.enemies.length > 0;
  return (
    <>
      <Teams d={d} data={data} />
      {running && facing && d.power && <TeamPowerCard power={d.power} />}
      {running && facing && d.power && <EnemyBuilds d={d} power={d.power} data={data} />}
      {facing && <Threats d={d} data={data} />}
      {facing && <TeamComps d={d} data={data} />}
      {d.mode === "live" && <Scouting d={d} />}
    </>
  );
}

export function EnemiesView({ d }: { d: Derived }) {
  const data = useApp((s) => s.data)!;
  const playing = inGame(d);
  if (playing || d.game?.enemies.length)
    return (
      <div className="view view-live">
        <PageHeader title="Players" sub={playing ? undefined : "The enemies you added on the build page."} />
        {playing ? (
          <PlayersPanel d={d} />
        ) : (
          <>
            <EnemyTeam d={d} />
            <Threats d={d} data={data} />
          </>
        )}
      </div>
    );
  return (
    <div className="view view-live">
      <PageHeader title="Players" />
      <div className="panel">
        <Empty
          title="No enemy team yet"
          icon="enemies"
          action={
            d.mode === "explore" && (
              <>
                <button type="button" className="btn btn-sm" onClick={() => actions.setTab("build")}>
                  {t("Add enemies")}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => actions.setDemo(true)}>
                  {t("Open a sample game")}
                </button>
              </>
            )
          }
        >
          {d.mode === "champselect" ? "Both teams show here when the game loads." : "Start a game to see both teams here, or add enemies on a build page."}
        </Empty>
      </div>
    </div>
  );
}
