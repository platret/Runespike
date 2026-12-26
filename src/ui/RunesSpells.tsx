import { choiceIndex, resolveRuneChoice, runeKey, runeOptions, spellKey, spellOptions, type BuildChoice } from "../engine/options";
import type { ChampionStats, Rune, StaticData } from "../engine/types";
import { t as tx, tf } from "../i18n";
import { GameIcon } from "./GameIcon";
import { RuneTooltip, SHARDS, ShardTooltip, SummonerTooltip, shardIcon } from "./GameTips";
import { OptionList, OptionRow, Rates } from "./OptionRow";
import { OptionsHelp } from "./OptionsHelp";
import { Tip } from "./Tip";
import { Section } from "./controls";
import "./runes-spells.css";

function RuneLine({ id, rune, size = 28 }: { id: number; rune?: Rune; size?: number }) {
  return (
    <Tip content={<RuneTooltip rune={rune} id={id} />}>
      <span className={`rs-line ${size > 28 ? "rs-key" : ""}`} tabIndex={0}>
        <GameIcon src={rune?.icon} name={rune?.name ?? String(id)} size={size} round />
        {rune?.name ?? `Rune ${id}`}
      </span>
    </Tip>
  );
}

function RuneSheet({ page, data }: { page: NonNullable<ChampionStats["runes"]>[number]; data: StaticData }) {
  const rune = (id: number) => data.runes.get(id);
  const shards = page.shards ?? [];
  const tree = (id: number, perks: number[], keystone = false) => (
    <div className="rs-col">
      <span className="rs-tree">
        <GameIcon src={rune(id)?.icon} name={rune(id)?.name ?? "Runes"} size={18} round />
        {rune(id)?.name ?? tx("Runes")}
      </span>
      {perks.map((p, i) => (
        <RuneLine key={p} id={p} rune={rune(p)} size={keystone && i === 0 ? 40 : 28} />
      ))}
    </div>
  );
  return (
    <div className="rs-sheet" role="group" aria-label={tx("Selected rune page")}>
      {tree(page.primary, page.perks.slice(0, 4), true)}
      {tree(page.sub, page.perks.slice(4, 6))}
      {shards.length > 0 && (
        <div className="rs-col">
          <span className="rs-tree">{tx("Stat shards")}</span>
          {shards.map((id, i) => (
            <Tip key={`${id}-${i}`} content={<ShardTooltip id={id} />}>
              <span className="rs-line" tabIndex={0}>
                <GameIcon src={shardIcon(id)} name={SHARDS[id]?.name ?? String(id)} size={22} round />
                {SHARDS[id]?.name ?? id}
              </span>
            </Tip>
          ))}
        </div>
      )}
    </div>
  );
}

export function RunesSpells({
  stats,
  data,
  choice,
  onChoose,
  noRunes = false,
}: {
  stats?: ChampionStats;
  data: StaticData;
  choice?: BuildChoice;
  onChoose?: (patch: Partial<BuildChoice>) => void;
  noRunes?: boolean;
}) {
  const pages = noRunes ? [] : runeOptions(stats);
  const pairs = spellOptions(stats);
  const pageIdx = Math.max(0, resolveRuneChoice(pages.map(runeKey), choice?.rune));
  const pairIdx = choiceIndex(pairs.map(spellKey), choice?.spells);
  const page = pages[pageIdx];
  if (!page && !pairs.length) return null;
  const top3 = stats?.mode === "arena";
  const rune = (id: number) => data.runes.get(id);

  return (
    <>
      {page && (
        <Section
          title="Runes"
          extra={
            pages.length > 1 && <OptionsHelp top3={top3} note={tx("Rune pages are listed most played first; the first page is the default.")} />
          }
        >
          <div className="panel card-flush rs">
            {pages.length > 1 ? (
              <ul className="rows opts rs-pages" role="radiogroup" aria-label={tx("Rune pages")}>
                {pages.map((p, i) => {
                  const keystone = rune(p.perks[0]);
                  return (
                    <OptionRow
                      key={runeKey(p)}
                      on={i === pageIdx}
                      onPick={onChoose && (() => onChoose({ rune: i === 0 ? undefined : runeKey(p) }))}
                      label={`${keystone?.name ?? tf("Page {n}", { n: i + 1 })} + ${rune(p.sub)?.name ?? tx("Secondary")}`}
                      title={p.shards?.map((id) => SHARDS[id]?.name ?? id).join(", ")}
                      stat={p}
                      top3={top3}
                      testId={`rune-tab-${i}`}
                    >
                      <span className="rs-page-icons">
                        <GameIcon src={keystone?.icon} name={keystone?.name ?? `Rune ${p.perks[0]}`} size={32} round />
                        <GameIcon src={rune(p.sub)?.icon} name={rune(p.sub)?.name ?? "Secondary"} size={18} round />
                      </span>
                      <span className="rs-page-name">
                        <b>{keystone?.name ?? tf("Page {n}", { n: i + 1 })}</b>
                        <small>{rune(p.sub)?.name ?? tx("Secondary")}</small>
                      </span>
                    </OptionRow>
                  );
                })}
              </ul>
            ) : (
              <div className="rs-single">
                <Rates stat={page} top3={top3} />
              </div>
            )}
            <RuneSheet page={page} data={data} />
          </div>
        </Section>
      )}
      {pairs.length > 0 && (
        <Section title="Summoner spells">
          <div className="rs-spells">
            <OptionList label="Summoner spells">
              {pairs.map((s, i) => {
                const pair = s.ids.map((id) => data.spells.get(id));
                const names = pair.map((sp, k) => sp?.name ?? `#${s.ids[k]}`).join(" + ");
                return (
                  <OptionRow
                    key={s.ids.join("-")}
                    on={i === Math.max(0, pairIdx)}
                    onPick={onChoose && pairs.length > 1 ? () => onChoose({ spells: i === 0 ? undefined : spellKey(s) }) : undefined}
                    label={names}
                    stat={s}
                    top3={top3}
                    testId={`spell-row-${i}`}
                  >
                    <span className="rs-pair">
                      {pair.map((sp, k) => (
                        <Tip key={k} content={<SummonerTooltip spell={sp} id={s.ids[k]} />}>
                          <GameIcon src={sp?.icon} name={sp?.name ?? `Spell ${s.ids[k]}`} size={32} />
                        </Tip>
                      ))}
                    </span>
                    <b>{names}</b>
                  </OptionRow>
                );
              })}
            </OptionList>
          </div>
        </Section>
      )}
    </>
  );
}
