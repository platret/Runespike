import type { ReactNode } from "react";
import { boardBuilds } from "../app/boardBuilds";
import { actions, useApp, webKey, type Derived } from "../app/store";
import { choiceIndex, chosenRunePage, runeKey, runeOptions, spellKey, spellOptions, type RuneOption, type SpellOption } from "../engine/options";
import { POSITION_LABEL, findTierRow } from "../engine/sources/tierlists";
import type { Champion, StaticData } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { ArenaPlacement, rateName } from "../ui/arenaText";
import { BuildCards } from "../ui/BuildCards";
import { Empty, Skeleton } from "../ui/controls";
import { RuneTooltip, SHARDS, ShardTooltip, SummonerTooltip, shardIcon } from "../ui/GameTips";
import { GameIcon } from "../ui/GameIcon";
import { ImportToLeagueButton } from "../ui/ImportToLeague";
import { ItemIcon } from "../ui/ItemIcon";
import { Tip } from "../ui/Tip";
import { fmtPct } from "./TierList";
import { useStatsPending, type Draft } from "./ChampSelectHelper";
import "./champ-select.css";

const ART = "https://ddragon.leagueoflegends.com/cdn/img/champion/tiles";

function RuneLine({ data, id, lead }: { data: StaticData; id: number; lead?: boolean }) {
  const rune = data.runes.get(id);
  const name = rune?.name ?? `#${id}`;
  return (
    <Tip content={<RuneTooltip rune={rune} id={id} />}>
      <span className={`draft-rune ${lead ? "is-lead" : ""}`} tabIndex={0}>
        <GameIcon src={rune?.icon} name={name} size={lead ? 40 : 24} round />
        {name}
      </span>
    </Tip>
  );
}

function RunePages({ data, pages, page, onPick }: { data: StaticData; pages: RuneOption[]; page: RuneOption; onPick: (key?: string) => void }) {
  if (pages.length < 2) return null;
  return (
    <span className="draft-pages" role="radiogroup" aria-label={tx("Rune pages")}>
      {pages.map((p, i) => {
        const on = runeKey(p) === runeKey(page);
        const label = [data.runes.get(p.perks[0])?.name, data.runes.get(p.sub)?.name].filter(Boolean).join(" + ");
        return (
          <button
            key={runeKey(p)}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            title={p.pickRate === undefined ? label : `${label}\n${tf("Picked in {pct} of games", { pct: fmtPct(p.pickRate) })}`}
            className={`draft-page ${on ? "is-on" : ""}`}
            onClick={() => onPick(i === 0 ? undefined : runeKey(p))}
          >
            <GameIcon src={data.runes.get(p.perks[0])?.icon} name={label} size={24} round />
          </button>
        );
      })}
    </span>
  );
}

function Runes({ d, data, pages, page }: { d: Derived; data: StaticData; pages: RuneOption[]; page: RuneOption }) {
  const pick = (rune?: string) => d.choiceKey && void actions.setBuildChoice(d.choiceKey, { rune });
  return (
    <div className="draft-block">
      <div className="draft-block-head">
        <h3>{tx("Runes")}</h3>
        <RunePages data={data} pages={pages} page={page} onPick={pick} />
      </div>
      <div className="draft-runes">
        <div>
          <RuneLine data={data} id={page.perks[0]} lead />
          {page.perks.slice(1, 4).map((id) => (
            <RuneLine key={id} data={data} id={id} />
          ))}
        </div>
        <div>
          <span className="draft-tree">{data.runes.get(page.sub)?.name ?? tx("Secondary")}</span>
          {page.perks.slice(4, 6).map((id) => (
            <RuneLine key={id} data={data} id={id} />
          ))}
          {!!page.shards?.length && (
            <span className="draft-shards" aria-label={tx("Stat shards")}>
              {page.shards.map((id, i) => (
                <Tip key={i} content={<ShardTooltip id={id} />}>
                  <span tabIndex={0}>
                    <GameIcon src={shardIcon(id)} name={SHARDS[id]?.name ?? String(id)} size={24} round />
                  </span>
                </Tip>
              ))}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function Spells({ data, pair }: { data: StaticData; pair: SpellOption }) {
  return (
    <div className="draft-block">
      <h3>{tx("Spells")}</h3>
      <div className="draft-icons">
        {pair.ids.map((id) => {
          const spell = data.spells.get(id);
          return (
            <Tip key={id} content={<SummonerTooltip spell={spell} id={id} />}>
              <span className="draft-spell" tabIndex={0}>
                <GameIcon src={spell?.icon} name={spell?.name ?? `#${id}`} size={36} />
                {spell?.name ?? `#${id}`}
              </span>
            </Tip>
          );
        })}
      </div>
    </div>
  );
}

function Items({ d }: { d: Derived }) {
  const plan = d.plan!;
  return (
    <div className="draft-block draft-block-wide">
      <div className="draft-block-head">
        <h3>{tx("Items")}</h3>
        <span className="draft-hint">{te(plan.sourceLabel)}</span>
      </div>
      <ol className="draft-path">
        {plan.order.map((rec, i) => (
          <li key={`${rec.item.id}-${i}`}>
            <ItemIcon item={rec.item} rec={rec} size={44} />
            <span>{rec.item.name}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Loading() {
  return (
    <div className="draft-sheet" role="status" aria-label={tx("Fetching live data")}>
      <div className="draft-block">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} w={i ? "46%" : "64%"} h={i ? 24 : 40} />
        ))}
      </div>
      <div className="draft-block draft-block-end">
        <Skeleton w="46%" h={36} />
        <Skeleton w="100%" h={44} />
      </div>
    </div>
  );
}

export function ChampSelectPick({ d, champ, state, draft, back, children }: { d: Derived; champ: Champion; state: string; draft: Draft; back?: Champion; children?: ReactNode }) {
  const data = useApp((s) => s.data);
  const loading = useApp((s) => s.settings.webStats && s.web.champions[webKey(d.gameMode, champ.id, d.position)] === "loading") && (d.statsProvider === "none" || d.statsProvider === "personal");
  const auto = useApp((s) => s.settings.leagueImport.auto && !s.demoStage && (s.settings.leagueImport.runes || s.settings.leagueImport.itemSets));
  const rows = useApp((s) => s.tierLists[d.gameMode]?.rows);
  const webOn = useApp((s) => s.settings.webStats);
  const pending = useStatsPending(d.gameMode);
  const settings = useApp((s) => s.settings);
  if (!data) return null;
  const builds = boardBuilds(d, data, settings);
  const pages = d.gameMode === "mayhem" ? [] : runeOptions(d.championStats);
  const page = pages.length ? chosenRunePage(d.championStats, d.choice?.rune) : undefined;
  const pairs = spellOptions(d.championStats);
  const pair = pairs[choiceIndex(pairs.map(spellKey), d.choice?.spells)];
  const starter = d.plan?.starter ?? [];
  const { pos, role } = draft;
  const row = findTierRow(rows, champ.id, pos);
  const mainRole = pos && row?.position && row.position !== pos ? tx(POSITION_LABEL[row.position]) : undefined;
  const facts = [role, row && tf("{tier} tier", { tier: row.tier }), row && `${fmtPct(row.winRate)} ${tx(rateName(d.gameMode)).toLowerCase()}`].filter(Boolean);
  return (
    <section className="panel draft-pick" aria-label={tx("Your build")}>
      <header className="draft-pick-head">
        <img src={`${ART}/${champ.id}_0.jpg`} width={88} height={88} alt="" draggable={false} />
        <div className="draft-pick-id">
          <span className="draft-state">{tx(state)}</span>
          <h2>{champ.name}</h2>
          <p>{row ? facts.join(" · ") : [role, !pending && tx("No tier data")].filter(Boolean).join(" · ")}</p>
          {d.gameMode === "arena" && <ArenaPlacement stats={d.championStats} showTop3={false} className="draft-place" />}
          {mainRole && role && <p className="draft-hint">{tf("Rarely played {role}, so these are {main} numbers.", { role, main: mainRole })}</p>}
        </div>
        <div className="draft-pick-actions">
          {back && (
            <button type="button" className="btn" onClick={() => actions.setExploreChampion(back.id)}>
              {tf("Back to {name}", { name: back.name })}
            </button>
          )}
          <ImportToLeagueButton />
          {auto && !back && <span className="draft-hint">{tx("Imports by itself when you lock in")}</span>}
        </div>
      </header>
      {children}
      {!loading && !!builds?.list.length && <BuildCards builds={builds} onPick={actions.pickBuild} />}
      {loading ? (
        <Loading />
      ) : !d.plan ? (
        <Empty compact title="No build yet">
          Pick another champion, or check the data source under Full build.
        </Empty>
      ) : (
        <div className={`draft-sheet ${page ? "" : "no-runes"}`}>
          {page && <Runes d={d} data={data} pages={pages} page={page} />}
          <div className="draft-kit">
            {pair && <Spells data={data} pair={pair} />}
            {starter.length > 0 && (
              <div className="draft-block">
                <h3>{tx("Start with")}</h3>
                <div className="draft-icons">
                  {starter.map((item, i) => (
                    <ItemIcon key={i} item={item} size={36} />
                  ))}
                </div>
              </div>
            )}
            <Items d={d} />
          </div>
        </div>
      )}
      {!loading && !page && d.gameMode !== "mayhem" && d.gameMode !== "arena" && <p className="draft-hint">{tx(webOn ? "No rune page for this champion yet." : "Rune pages come from live stats, which are off.")}</p>}
    </section>
  );
}
