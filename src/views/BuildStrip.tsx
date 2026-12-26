import type { ReactNode } from "react";
import type { Derived } from "../app/store";
import type { BuildPlan, ItemRec } from "../engine/build";
import type { Item, WinStat } from "../engine/types";
import { t as tx } from "../i18n";
import { te } from "../i18nText";
import { AugmentTag, BuildNotes } from "../ui/AugmentNotes";
import { BuildMenu, StyleNote } from "../ui/BuildMenu";
import { SourceWarning } from "../ui/DataSourceBar";
import { GameIcon } from "../ui/GameIcon";
import { ImportToLeagueButton } from "../ui/ImportToLeague";
import { ItemTooltip } from "../ui/ItemIcon";
import { rateWord } from "../ui/OptionRow";
import { Tip } from "../ui/Tip";
import { ArenaPlacement } from "../ui/arenaText";
import { TurnOnStats, useStatsState } from "../ui/championControls";
import { gold, pct, playstyleLabel } from "../ui/format";
import { Icon } from "../ui/icons";
import { winRateOf } from "../engine/options";
import "./buildStrip.css";

function Slot({ rec, next }: { rec: ItemRec; next: boolean }) {
  const hint = rec.owned ? tx("You built this") : rec.augment ? `${tx("Augment")}: ${rec.augment}` : undefined;
  return (
    <li className={`slot ${rec.owned ? "slot-owned" : ""} ${next ? "slot-next" : ""}`} title={hint}>
      <Tip content={<ItemTooltip item={rec.item} rec={rec} />}>
        <span className="slot-icon" tabIndex={0}>
          <GameIcon src={rec.item.icon} name={rec.item.name} size={48} />
          {rec.owned && (
            <span className="slot-check">
              <Icon name="check" size={12} strokeWidth={3} />
            </span>
          )}
          {rec.augment && <AugmentTag augment={rec.augment} label={false} />}
        </span>
      </Tip>
      <span className="slot-name">{rec.item.name}</span>
      {next && <span className="slot-tag">{tx("Buy next")}</span>}
    </li>
  );
}

function Side({ title, items, note }: { title: string; items: Array<{ item: Item; rec?: ItemRec }>; note?: ReactNode }) {
  return (
    <section className="order-side-block" aria-label={tx(title)}>
      <h3>{tx(title)}</h3>
      <div className="order-side-items">
        {items.map(({ item, rec }, i) => (
          <Tip key={`${item.id}-${i}`} content={<ItemTooltip item={item} rec={rec} />}>
            <span className="slot-icon" tabIndex={0}>
              <GameIcon src={item.icon} name={item.name} size={36} />
              {rec?.owned && (
                <span className="slot-check">
                  <Icon name="check" size={12} strokeWidth={3} />
                </span>
              )}
            </span>
          </Tip>
        ))}
        <span className="order-side-text">
          <b>{items.map((x) => x.item.name).join(" + ")}</b>
          {note && <small>{note}</small>}
        </span>
      </div>
    </section>
  );
}

const rate = (s: WinStat | undefined, top4: boolean) => s && `${pct(winRateOf(s), 1)} ${rateWord(top4)}`;

export function BuildStrip({ d, plan, hideStart = false, embedded = false }: { d: Derived; plan: BuildPlan; hideStart?: boolean; embedded?: boolean }) {
  const arena = d.gameMode === "arena";
  const off = useStatsState(d) === "off";
  const nextId = d.mode === "live" || d.mode === "demo" ? plan.next?.rec.item.id : undefined;
  const isNext = (r: ItemRec) => !r.owned && r.item.id === nextId;
  const items = plan.order.filter((r) => r.kind !== "boots");
  const core = items.slice(0, 3);
  const later = items.slice(3);
  const boots = plan.order.find((r) => r.kind === "boots");
  const starterStat = plan.starterIndex >= 0 ? plan.starterOptions[plan.starterIndex]?.stat : undefined;
  const bootsStat = boots && plan.bootsOptions.find((o) => o.item.id === boots.item.id)?.stat;
  const starter = hideStart ? [] : plan.starter;
  const side = starter.length > 0 || !!boots;
  return (
    <section className="section order-card" aria-label={tx("Build")}>
      <header className="section-head order-head">
        <div className="order-title">
          <h2 className="section-title">{tx("Build")}</h2>
          <span className="order-source">{te(plan.sourceLabel)}</span>
          <SourceWarning d={d} />
          {off && <TurnOnStats className="btn btn-ghost btn-sm" />}
        </div>
        <div className="order-actions">
          <BuildMenu d={d} embedded={embedded} />
          <ImportToLeagueButton />
        </div>
      </header>
      <StyleNote d={d} />
      <div className={`panel order-panel ${side ? "" : "order-solo"}`}>
        <div className="order-path">
          <div className="order-heads">
            <h3 style={{ flex: core.length }}>
              {tx("Core items")}
            </h3>
            {later.length > 0 && <h3 style={{ flex: later.length }}>{tx("After the core")}</h3>}
          </div>
          <ol className="order">
            {[...core, ...later].map((rec, i) => (
              <Slot key={`${rec.item.id}-${i}`} rec={rec} next={isNext(rec)} />
            ))}
          </ol>
        </div>
        {side && (
          <div className="order-side">
            {boots && <Side title="Boots" items={[{ item: boots.item, rec: boots }]} note={isNext(boots) ? tx("Buy next") : rate(bootsStat, arena)} />}
            {starter.length > 0 && (
              <Side
                title={arena && plan.starterSource === "stats" ? "First shop" : "Starting items"}
                items={starter.map((item) => ({ item }))}
                note={rate(starterStat, arena) || `${gold(starter.reduce((s, i) => s + i.cost, 0))}g`}
              />
            )}
          </div>
        )}
      </div>
      {embedded && arena && <ArenaPlacement stats={d.championStats} className="order-source" showTop4={false} />}
      <BuildNotes plan={plan} />
      {plan.playstyle !== "balanced" && (
        <p className="order-source">
          {tx(playstyleLabel(plan.playstyle))}. {te(plan.playstyleReason)}
        </p>
      )}
    </section>
  );
}
