import type { ReactNode } from "react";
import { useApp, type Derived } from "../app/store";
import type { BuildPlan, ItemRec } from "../engine/build";
import type { GamePhase, ShopAdvice, ShopBuy } from "../engine/phase";
import type { Item } from "../engine/types";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { AugmentTag, QuestProgress } from "../ui/AugmentNotes";
import { gold } from "../ui/format";
import { Icon } from "../ui/icons";
import { ItemIcon } from "../ui/ItemIcon";
import "./shop.css";

type Items = Map<number, Item> | undefined;

const PHASES: GamePhase[] = ["early", "mid", "late"];
const RIFT_PHASES: GamePhase[] = ["early", "laning", "mid", "late"];

function Phase({ shop, rift }: { shop: ShopAdvice; rift: boolean }) {
  const steps = rift ? RIFT_PHASES : PHASES;
  const at = steps.indexOf(shop.phase);
  return (
    <span className="shop-phase">
      {te(shop.phaseLabel)}
      {at >= 0 && (
        <span className="shop-track" aria-hidden="true">
          {steps.map((s, i) => (
            <i key={s} className={i <= at ? "is-on" : ""} />
          ))}
        </span>
      )}
    </span>
  );
}

function Coins({ value }: { value: number }) {
  return (
    <span className="shop-coins tnum">
      <Icon name="coin" size={14} aria-hidden="true" />
      {gold(value)}
    </span>
  );
}

function BuyRow({ b, item, best, augment }: { b: ShopBuy; item?: Item; best: boolean; augment?: string }) {
  return (
    <li className={best ? "shop-buy is-best" : "shop-buy"}>
      <ItemIcon item={item} name={b.name} size={44} note={b.reason} />
      <span className="row-main">
        <span className="shop-name">
          {b.name}
          {augment && <AugmentTag augment={augment} />}
        </span>
        <span className="row-note">{te(b.reason)}</span>
      </span>
      <span className="shop-cost">
        <Coins value={b.cost} />
        {!!item && b.cost < item.cost && <s className="tnum">{gold(item.cost)}</s>}
      </span>
    </li>
  );
}

function Target({ item, rec, name, title, children }: { item?: Item; rec?: ItemRec; name: string; title: string; children: ReactNode }) {
  return (
    <div className="shop-target">
      <ItemIcon item={item} rec={rec} name={name} size={44} />
      <div className="row-main">
        <span className="row-note">{t(title)}</span>
        <span className="shop-name">
          {name}
          {rec?.augment && <AugmentTag augment={rec.augment} />}
        </span>
        {children}
      </div>
    </div>
  );
}

function SaveFor({ save, plan, items }: { save: NonNullable<ShopAdvice["saveFor"]>; plan?: BuildPlan; items: Items }) {
  const item = items?.get(Number(save.itemId));
  const rec = plan?.order.find((r) => String(r.item.id) === save.itemId);
  const cost = item?.cost ?? save.need;
  const have = Math.max(0, cost - save.need);
  const invested = Math.min(have, rec?.invested ?? 0);
  const share = (n: number) => Math.round((n / Math.max(1, cost)) * 100);
  return (
    <Target title={have ? "Save for" : "Then save for"} item={item} rec={rec} name={save.name}>
      <span className="row-note tnum">
        {have ? tf("{gold} more of {total}", { gold: gold(save.need), total: gold(cost) }) : tf("{gold} gold", { gold: gold(cost) })}
        {invested > 0 && ` · ${tf("{gold} in parts", { gold: gold(invested) })}`}
      </span>
      {have > 0 && (
        <span
          className="shop-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={share(have)}
          aria-label={`${save.name}: ${tf("{pct}% of the gold", { pct: share(have) })}`}
        >
          <i className="is-parts" style={{ width: `${share(invested)}%` }} />
          <i style={{ width: `${share(have - invested)}%` }} />
        </span>
      )}
    </Target>
  );
}

function NoTarget({ shop, plan, arena, items }: { shop: ShopAdvice; plan?: BuildPlan; arena: boolean; items: Items }) {
  const next = plan?.next;
  if (next?.goldUnknown)
    return (
      <Target title="First target" item={next.rec.item} rec={next.rec} name={next.rec.item.name}>
        <span className="row-note tnum">
          {tf("{gold} gold", { gold: gold(next.costLeft) })}, {t("buy it in your first shop phase")}
        </span>
      </Target>
    );
  if (shop.phase === "pregame") return null;
  const first = shop.buyNow[0] && items?.get(Number(shop.buyNow[0].itemId));
  const ready = !!first?.completed;
  if (!ready && (!plan || next)) return null;
  const spare = plan?.swaps.length ? "Consider the late-game swaps below." : arena ? "Spend each round's gold on stat anvils." : "Hold gold for Elixirs and Control Wards.";
  return (
    <div className="shop-target shop-done">
      <Icon name="check" size={20} />
      <div className="row-main">
        <span className="shop-name">{t(ready ? "Ready to buy" : "Build complete")}</span>
        <span className="row-note">{t(ready ? "You can afford your next item." : spare)}</span>
      </div>
    </div>
  );
}

function nothingToBuy(shop: ShopAdvice, arena: boolean): string {
  if (shop.phase === "pregame") return t(arena ? "Gold arrives every round. The first shop opens after the game starts." : "No starting items for this build yet.");
  if (shop.saveFor) return tf("Nothing useful for {gold} gold. Keep it for {item}.", { gold: gold(shop.gold ?? 0), item: shop.saveFor.name });
  return t("Nothing to buy right now.");
}

export function ShopCard({ d }: { d: Derived }) {
  const { shop, plan } = d;
  const items = useApp((s) => s.data?.items);
  const startGold = useApp((s) => (d.gameMode === "sr" ? 500 : s.settings.startGold));
  const arena = d.gameMode === "arena";
  const pregame = shop.phase === "pregame";
  const total = shop.buyNow.reduce((s, b) => s + b.cost, 0);
  const left = shop.gold === undefined ? 0 : shop.gold - total;
  const held = shop.gold === undefined ? (arena ? undefined : tf("You start with {gold} gold", { gold: gold(startGold) })) : tf("You have {gold} gold", { gold: gold(shop.gold) });
  return (
    <section className="section shop-card" aria-labelledby="shop-title">
      <header className="section-head">
        <h2 className="section-title" id="shop-title">
          {t(pregame ? "Start with" : "Buy now")}
        </h2>
        <div className="shop-head">
          {!pregame && <Phase shop={shop} rift={d.gameMode === "sr"} />}
          {held && <span className="tnum">{held}</span>}
        </div>
      </header>
      <div className="panel">
        <div className="shop-grid">
          {shop.buyNow.length ? (
            <ol className="shop-buys">
              {shop.buyNow.map((b, i) => (
                <BuyRow
                  key={`${b.itemId}-${i}`}
                  b={b}
                  item={items?.get(Number(b.itemId))}
                  best={i === 0}
                  augment={plan?.order.find((r) => String(r.item.id) === b.itemId && !r.owned)?.augment}
                />
              ))}
              {shop.gold !== undefined && shop.buyNow.length > 1 && (
                <li className="shop-total tnum">
                  {tf("{gold} in total", { gold: gold(total) })}
                  {left > 0 && ` · ${tf("{gold} left", { gold: gold(left) })}`}
                </li>
              )}
            </ol>
          ) : (
            <p className="shop-none">{nothingToBuy(shop, arena)}</p>
          )}
          {shop.saveFor ? <SaveFor save={shop.saveFor} plan={plan} items={items} /> : <NoTarget shop={shop} plan={plan} arena={arena} items={items} />}
        </div>
        {shop.tips.length > 0 && (
          <ul className="shop-tips" aria-label={t("Shop tips")}>
            {shop.tips.map((tip) => (
              <li key={tip}>{te(tip)}</li>
            ))}
          </ul>
        )}
        {plan && <QuestProgress plan={plan} />}
      </div>
    </section>
  );
}
