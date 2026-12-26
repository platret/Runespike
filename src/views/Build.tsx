import { useMemo, useState } from "react";
import { actions, useApp, useChampionSpells, type Derived } from "../app/store";
import type { BuildPlan, ItemRec } from "../engine/build";
import type { BuildChoice } from "../engine/options";
import { findChampion } from "../engine/staticData";
import { threatLevel } from "../engine/threat";
import type { Champion, PlayerState } from "../engine/types";
import { whenToBuy } from "../engine/whenToBuy";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { BootsOptions, CoreOptions, StarterOptions } from "../ui/BuildOptions";
import { ChampionPicker } from "../ui/ChampionPicker";
import { ChampionSearch } from "../ui/ChampionSearch";
import { GameIcon } from "../ui/GameIcon";
import { ItemTooltip } from "../ui/ItemIcon";
import { gamesText, rateWord } from "../ui/OptionRow";
import { RunesSpells } from "../ui/RunesSpells";
import { Tip } from "../ui/Tip";
import { useStatsState } from "../ui/championControls";
import { Empty, LEVEL_LABEL, Section, Skeleton } from "../ui/controls";
import { pct } from "../ui/format";
import { Icon } from "../ui/icons";
import { BuildStrip } from "./BuildStrip";
import { DuoCard } from "./DuoCard";
import { MatchupsCard } from "./Matchups";
import { ShopCard } from "./ShopCard";
import { SkillOrder } from "./SkillOrder";
import "./build.css";

export function chooser(d: Derived): ((patch: Partial<BuildChoice>) => void) | undefined {
  const key = d.choiceKey;
  return key ? (patch) => void actions.setBuildChoice(key, patch) : undefined;
}

function EnemyTeam({ d }: { d: Derived }) {
  const data = useApp((s) => s.data)!;
  const ids = useApp((s) => s.explore.enemies);
  const [browse, setBrowse] = useState(false);
  const me = d.baseChampion;
  const enemies = ids.map((id) => findChampion(data, id)).filter((c): c is Champion => !!c);
  const add = (c: Champion) => actions.setExploreEnemies([...ids, c.id].slice(0, 5));
  const taken = [...ids, ...(me ? [me.id] : [])];
  return (
    <div className="vs">
      {enemies.map((c) => (
        <button key={c.id} type="button" className="vs-enemy" aria-label={tf("Remove {name}", { name: c.name })} title={tf("Remove {name}", { name: c.name })} onClick={() => actions.setExploreEnemies(ids.filter((id) => id !== c.id))}>
          <GameIcon src={c.icon} name={c.name} size={32} round />
          <Icon name="close" size={14} strokeWidth={3} />
        </button>
      ))}
      {enemies.length < 5 && (
        <>
          <ChampionSearch className="vs-search" champions={data.champions} exclude={taken} onPick={add} placeholder="Add an enemy…" label={tx("Add an enemy champion")} />
          <button type="button" className="icon-btn" aria-label={tx("Browse every champion")} title={tx("Browse every champion")} onClick={() => setBrowse(true)}>
            <Icon name="grid" size={16} />
          </button>
        </>
      )}
      {browse && (
        <ChampionPicker
          title={tx("Choose an enemy")}
          champions={data.champions}
          exclude={taken}
          onPick={(c) => {
            add(c);
            setBrowse(false);
          }}
          onClose={() => setBrowse(false)}
        />
      )}
    </div>
  );
}

function Portraits({ players }: { players: Array<Pick<PlayerState, "championName" | "champion" | "isMe">> }) {
  return (
    <span className="vs-team">
      {players.map((p, i) => (
        <span key={`${p.championName}-${i}`} title={p.isMe ? `${p.championName} (${tx("you")})` : p.championName}>
          <GameIcon src={p.champion?.icon} name={p.championName} size={32} round className={p.isMe ? "vs-me" : ""} />
        </span>
      ))}
    </span>
  );
}

function Opponents({ d, embedded }: { d: Derived; embedded: boolean }) {
  const cs = useApp((s) => s.champSelect);
  const game = d.game;
  if (d.mode === "explore") return <EnemyTeam d={d} />;
  if (d.mode === "champselect" && cs && !embedded)
    return (
      <div className="vs">
        <Portraits players={cs.team.map((c) => ({ championName: c.name, champion: c, isMe: c.id === cs.me?.id }))} />
        <button type="button" className="btn btn-sm" onClick={() => actions.setTab("live")}>
          {tx("Open champ select")}
        </button>
      </div>
    );
  if (!game?.enemies.length) return null;
  return (
    <div className="vs">
      <Portraits players={[game.me, ...game.allies]} />
      <span className="dim">{tx("vs")}</span>
      <Portraits players={game.enemies} />
    </div>
  );
}

function SwapRow({ rec, note, planned = false }: { rec: ItemRec; note: string; planned?: boolean }) {
  return (
    <li className="row">
      <Tip content={<ItemTooltip item={rec.item} rec={rec} />}>
        <span className="slot-icon" tabIndex={0}>
          <GameIcon src={rec.item.icon} name={rec.item.name} size={36} />
          {rec.owned && (
            <span className="slot-check">
              <Icon name="check" size={12} strokeWidth={3} />
            </span>
          )}
        </span>
      </Tip>
      <span className="row-main">
        <span className="row-name">{rec.item.name}</span>
        <span className="row-note">{note}</span>
      </span>
      {planned ? (
        <span className="dim sit-tag">{tx("In your build")}</span>
      ) : (
        rec.urgency !== undefined && (
          <span className="sit-tag" title={tx("How much their team calls for it")}>
            {tf("{level} need", { level: tx(LEVEL_LABEL[threatLevel(rec.urgency)]) })}
          </span>
        )
      )}
    </li>
  );
}

export function Situational({ plan, d, embedded }: { plan: BuildPlan; d: Derived; embedded: boolean }) {
  const data = useApp((s) => s.data);
  const known = (d.game?.enemies.length ?? 0) > 0;
  const general = useMemo(() => (known || !data ? [] : whenToBuy(plan, data, d.gameMode)), [known, data, plan, d.gameMode]);
  const planned = new Set(plan.order.map((r) => r.item.id));
  const swaps = [...plan.situational].sort((a, b) => Number(planned.has(a.item.id)) - Number(planned.has(b.item.id)));
  if (!known && !general.length && d.mode !== "explore") return null;
  return (
    <Section title="When to buy something else" foldId="build.counters" extra={<Opponents d={d} embedded={embedded} />} className="sit">
      {d.mode === "champselect" && <p className="sit-hint">{tx("Their team shows once the game loads. These rows then follow it.")}</p>}
      {known && !plan.situational.length ? (
        <p className="panel sit-none">
          <Icon name="check" size={16} />
          {tx("Nothing in their team forces a change. Stay on the core build.")}
        </p>
      ) : (
        <ul className="panel card-flush rows sit-list">
          {known
            ? swaps.map((rec) => <SwapRow key={rec.item.id} rec={rec} note={rec.reasons.map(te).join(". ")} planned={planned.has(rec.item.id)} />)
            : general.map(({ item, when }) => (
                <li key={item.id} className="row">
                  <Tip content={<ItemTooltip item={item} note={tx(when)} />}>
                    <span className="slot-icon" tabIndex={0}>
                      <GameIcon src={item.icon} name={item.name} size={36} />
                    </span>
                  </Tip>
                  <span className="row-main">
                    <span className="row-name">{item.name}</span>
                    <span className="row-note">{tx(when)}</span>
                  </span>
                </li>
              ))}
        </ul>
      )}
    </Section>
  );
}

export function Prismatic({ plan }: { plan: BuildPlan }) {
  if (!plan.prismatic.length) return null;
  return (
    <Section title="Prismatic items" foldId="build.prismatic" extra={<span className="bo-note">{tx("From Prismatic anvils and augments")}</span>}>
      <ul className="panel card-flush rows sit-list">
        {plan.prismatic.map((rec) => (
          <SwapRow key={rec.item.id} rec={rec} note={rec.winRate ? `${pct(rec.winRate.rate, 1)} ${rateWord(true)} · ${gamesText(rec.winRate.games)} ${tx("games")}` : tx("No data yet")} />
        ))}
      </ul>
    </Section>
  );
}

export function Swaps({ plan }: { plan: BuildPlan }) {
  if (!plan.swaps.length) return null;
  return (
    <Section title="Late-game swaps" foldId="build.swaps">
      <ul className="panel card-flush rows">
        {plan.swaps.map(({ sell, buy }) => (
          <li key={sell.id} className="row">
            <Tip content={<ItemTooltip item={sell} note={tx("Sell")} />}>
              <GameIcon src={sell.icon} name={sell.name} size={32} className="swap-sell" />
            </Tip>
            <Icon name="chevron" size={14} className="dim" />
            <Tip content={<ItemTooltip item={buy.item} rec={buy} />}>
              <GameIcon src={buy.item.icon} name={buy.item.name} size={32} />
            </Tip>
            <span className="row-main">
              <span className="row-name">{tf("{sell} for {buy}", { sell: sell.name, buy: buy.item.name })}</span>
              <span className="row-note">{te(buy.reasons[0])}</span>
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function BuildLoading({ name }: { name: string }) {
  return (
    <section className="section" aria-busy="true" aria-label={tf("Loading {name} stats…", { name })}>
      <header className="section-head">
        <h2 className="section-title">{tx("Build")}</h2>
        <span className="bo-note">{tf("Loading {name} stats…", { name })}</span>
      </header>
      <div className="panel build-loading">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i}>
            <Skeleton w={48} h={48} />
            <Skeleton w={72} h={12} />
          </span>
        ))}
      </div>
    </section>
  );
}

export function BuildSections({ d, embedded = false }: { d: Derived; embedded?: boolean }) {
  const data = useApp((s) => s.data);
  const spells = useChampionSpells(d.baseChampion?.id);
  const loading = useStatsState(d) === "loading";
  const plan = d.plan;
  if (!plan) return <Empty title="Pick a champion to see a build">{tx("Choose your champion, or try the sample game.")}</Empty>;
  if (loading && (d.statsProvider === "none" || d.statsProvider === "personal")) return <BuildLoading name={d.baseChampion?.name ?? ""} />;
  const g = d.game;
  const inGame = d.mode === "live" || d.mode === "demo";
  const pastStart = inGame && !!g && !g.loading && (g.gameTime > 90 || g.me.items.some((i) => i.id > 0));
  const choose = chooser(d);
  const top3 = d.gameMode === "arena";
  return (
    <>
      <BuildStrip d={d} plan={plan} hideStart={pastStart} embedded={embedded} />
      {d.mode !== "explore" && <ShopCard d={d} />}
      <Situational plan={plan} d={d} embedded={embedded} />
      <Prismatic plan={plan} />
      {data && <RunesSpells stats={d.championStats} data={data} choice={d.choice} onChoose={choose} noRunes={d.gameMode === "mayhem"} />}
      <SkillOrder d={d} spells={spells} />
      <div className="build-cols">
        <div className="build-col">
          <CoreOptions builds={d.builds} index={d.buildIndex} laner={d.laner?.name} onChoose={choose} top3={top3} />
          <Swaps plan={plan} />
        </div>
        <div className="build-col">
          <BootsOptions plan={plan} onChoose={choose} top3={top3} />
          {!pastStart && <StarterOptions plan={plan} onChoose={choose} top3={top3} />}
        </div>
      </div>
      <DuoCard d={d} />
      {embedded && <MatchupsCard d={d} />}
    </>
  );
}

export function BuildView({ d, embedded = false }: { d: Derived; embedded?: boolean }) {
  return (
    <div className="view view-build">
      <BuildSections d={d} embedded={embedded} />
    </div>
  );
}
