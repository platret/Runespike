import type { BuildPlan } from "../engine/build";
import type { BuildOption } from "../engine/buildList";
import type { BuildChoice } from "../engine/options";
import type { Item } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { GameIcon } from "./GameIcon";
import { ItemTooltip } from "./ItemIcon";
import { OptionList, OptionRow } from "./OptionRow";
import { OptionsHelp } from "./OptionsHelp";
import { Tip } from "./Tip";
import { Section } from "./controls";
import { gold } from "./format";
import "./build-options.css";

type Choose = (patch: Partial<BuildChoice>) => void;
interface Props {
  plan: BuildPlan;
  onChoose?: Choose;
  top4?: boolean;
}

function ItemTile({ item }: { item: Item }) {
  return (
    <Tip content={<ItemTooltip item={item} />}>
      <GameIcon src={item.icon} name={item.name} size={32} />
    </Tip>
  );
}

function Items({ items, linked = false }: { items: Item[]; linked?: boolean }) {
  return (
    <span className={`bo-items ${linked ? "bo-linked" : ""}`}>
      {items.map((it, i) => (
        <ItemTile key={`${it.id}-${i}`} item={it} />
      ))}
    </span>
  );
}

function BackToAuto({ onClick, title, testId }: { onClick: () => void; title?: string; testId: string }) {
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={onClick} title={title} data-testid={testId}>
      {tx("Back to auto")}
    </button>
  );
}

const PlayedFirst = ({ title }: { title: string }) => (
  <span className="bo-note" title={tx(title)}>
    {tx("Most played first")}
  </span>
);

const pickNote = (picked: boolean | undefined, auto: boolean) => (picked ? ` (${tx("Your pick")})` : auto ? ` (${tx("Auto")})` : "");

export function CoreOptions({ builds: opts, index, laner, onChoose, top4 }: { builds: BuildOption[]; index: number; laner?: string; onChoose?: Choose; top4?: boolean }) {
  if (opts.length < 2) return null;
  return (
    <Section title="Core builds" extra={<OptionsHelp top4={top4} />}>
      <OptionList label="Core builds">
        {opts.map((o, i) => (
          <OptionRow
            key={`${o.vs ?? ""}${o.key}`}
            on={i === index}
            onPick={onChoose && (() => onChoose({ core: i === 0 ? undefined : o.key, vs: o.vs }))}
            label={`${tf("Core build {n}", { n: i + 1 })}: ${o.items.map((it) => it.name).join(", ")}`}
            stat={o.stat}
            top4={top4}
            testId={`core-opt-${i}`}
          >
            <Items items={o.items} linked />
            {o.vs && laner && <span className="bo-note">{tf("vs {name}", { name: laner })}</span>}
            {!o.vs && o.tag && (
              <span
                className="bo-note"
                title={tx(o.tag === "popular" ? "What most players build, the one the stats sites list first" : top4 ? "Highest top-4 rate among builds with at least 3% of games" : "Highest win rate among builds with at least 3% of games")}
              >
                {tx(o.tag === "popular" ? "Most played" : top4 ? "Highest top 4" : "Highest win rate")}
              </span>
            )}
          </OptionRow>
        ))}
      </OptionList>
    </Section>
  );
}

export function StarterOptions({ plan, onChoose, top4, note }: Props & { note?: string }) {
  const opts = plan.starterOptions;
  if (opts.length < 2) return null;
  const auto = plan.starterAutoIndex;
  return (
    <Section
      title={top4 ? "First shop" : "Starting items"}
      foldId="build.starter"
      extra={
        plan.starterPicked && onChoose ? (
          <BackToAuto
            onClick={() => onChoose({ starter: undefined })}
            title={auto >= 0 ? tf("Auto: starting items {n}", { n: auto + 1 }) : tx("Auto: components toward your first item")}
            testId="starter-auto"
          />
        ) : (
          <PlayedFirst title={note ?? "Starting items are listed most played first; the automatic starter is the most played one when it fits your start gold."} />
        )
      }
    >
      <OptionList label="Starting items">
        {opts.map((o, i) => {
          const on = i === plan.starterIndex;
          const picked = on && plan.starterPicked;
          return (
            <OptionRow
              key={o.key}
              on={on}
              onPick={onChoose && (() => onChoose({ starter: picked ? undefined : o.key }))}
              label={`${tx("Starting items")} ${i + 1}: ${o.items.map((it) => it.name).join(", ")}${pickNote(picked, i === auto)}`}
              stat={o.stat}
              top4={top4}
              testId={`starter-opt-${i}`}
            >
              <Items items={o.items} />
              <span className="dim tnum">{gold(o.items.reduce((s, it) => s + it.cost, 0))}g</span>
            </OptionRow>
          );
        })}
      </OptionList>
    </Section>
  );
}

export function BootsOptions({ plan, onChoose, top4 }: Props) {
  const opts = plan.bootsOptions;
  const others = plan.bootsAlternatives.filter((a) => !opts.some((o) => o.item.id === a.item.id) || a.reason.startsWith("Auto"));
  if (!opts.length && !others.length) return null;
  const current = plan.boots?.item.id;
  return (
    <Section
      title="Boots"
      foldId="build.boots"
      extra={
        plan.bootsIndex >= 0 && onChoose ? (
          <BackToAuto onClick={() => onChoose({ boots: undefined })} testId="boots-auto" />
        ) : (
          opts.length > 0 && <PlayedFirst title="Boots are listed most played first; automatic boots adapt to the enemy team." />
        )
      }
    >
      {opts.length > 0 && (
        <OptionList label="Boots">
          {opts.map((o, i) => {
            const on = o.item.id === current;
            const picked = plan.bootsIndex === i;
            return (
              <OptionRow
                key={o.item.id}
                on={on}
                onPick={onChoose && (() => onChoose({ boots: picked ? undefined : o.key }))}
                label={`${o.item.name}${pickNote(picked, on)}`}
                stat={o.stat}
                top4={top4}
                testId={`boots-opt-${i}`}
              >
                <ItemTile item={o.item} />
                <span className="bo-name">{o.item.name}</span>
              </OptionRow>
            );
          })}
        </OptionList>
      )}
      {others.length > 0 && (
        <ul className="bo-others">
          {others.map((a) => (
            <li key={a.item.id} title={te(a.reason)}>
              <GameIcon src={a.item.icon} name={a.item.name} size={24} />
              {a.item.name} <span className="dim">{te(a.reason)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
