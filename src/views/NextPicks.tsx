import type { ReactNode } from "react";
import { actions, useApp, type Derived } from "../app/store";
import type { BuyStep, ItemPick, PickItem } from "../engine/pickTypes";
import type { StaticData } from "../engine/types";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { Empty } from "../ui/controls";
import { gold, pct } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { ItemIcon } from "../ui/ItemIcon";
import { gamesText } from "../ui/OptionRow";
import "./next-picks.css";

const MAX_REASONS = 3;

export function Price({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`np-price tnum ${className}`}>
      <Icon name="coin" size={14} aria-hidden="true" />
      {gold(value)}
    </span>
  );
}

function Order({ label, item, price }: { label: string; item?: PickItem; price?: number }) {
  return (
    <span className="np-order">
      {item && <GameIcon src={item.icon} name="" size={20} />}
      <span>{label}</span>
      {price !== undefined && <Price value={price} />}
    </span>
  );
}

function BuyLine({ pick, held }: { pick: ItemPick; held: number }) {
  if (pick.affordable) return <Order label={t("Buy it now")} price={pick.remaining} />;
  if (pick.buyNow) return <Order label={tf("Buy {item}", { item: pick.buyNow.name })} item={pick.buyNow} price={pick.buyNow.cost} />;
  return <Order label={tf("Save {gold} more gold", { gold: gold(pick.remaining - held) })} />;
}

function Reasons({ list }: { list: string[] }) {
  return (
    <ul className="np-reasons">
      {list.slice(0, MAX_REASONS).map((r) => (
        <li key={r}>{te(r)}</li>
      ))}
    </ul>
  );
}

function Worth({ pick, lead }: { pick: ItemPick; lead: boolean }) {
  const score = tf("Fits this game {n} out of 100", { n: pick.score });
  if (pick.winRate === undefined)
    return (
      <span className="np-score tnum" title={score}>
        {lead ? tf("Score {n}", { n: pick.score }) : pick.score}
      </span>
    );
  return (
    <span className="np-score tnum" title={score}>
      <b>{pct(pick.winRate, 1)}</b> {lead && t("win rate")}
      {lead && pick.games !== undefined && ` · ${tf("{n} games", { n: gamesText(pick.games) })}`}
    </span>
  );
}

function Pick({ pick, data, held, lead = false }: { pick: ItemPick; data: StaticData; held: number; lead?: boolean }) {
  const reasons = pick.reasons.length ? pick.reasons : [pick.reason];
  return (
    <li className={lead ? "np-pick np-lead" : "np-pick"}>
      <ItemIcon item={data.items.get(pick.id)} name={pick.name} size={lead ? 64 : 44} note={<Reasons list={reasons} />} />
      <div className="np-body">
        <div className="np-top">
          <h3 className="np-name">{pick.name}</h3>
          {pick.better && <span className="badge badge-gold">{t("Better now")}</span>}
          <Worth pick={pick} lead={lead} />
        </div>
        <div className="np-buy">
          <BuyLine pick={pick} held={held} />
          {!pick.affordable && pick.buyNow && <span className="np-rest tnum">{tf("{gold} to finish", { gold: gold(pick.remaining) })}</span>}
        </div>
        {lead ? <Reasons list={reasons} /> : <p className="np-why">{te(reasons[0])}</p>}
      </div>
    </li>
  );
}

function StepLine({ step }: { step: BuyStep }) {
  if (step.now) return <b className="np-now">{t("Buy now")}</b>;
  if (step.missing) return <>{tf("{gold} more gold", { gold: gold(step.missing) })}</>;
  return null;
}

function Steps({ list, data }: { list: BuyStep[]; data: StaticData }) {
  return (
    <ol className="np-steps" aria-label={t("Step by step")}>
      {list.map((s, i) => (
        <li key={i} className={s.now ? "is-now" : undefined}>
          <ItemIcon item={data.items.get(s.id)} name={s.name} size={36} />
          <span className="np-step">
            <strong>{s.name}</strong>
            <span className="tnum">
              <Price value={s.price} />
              <StepLine step={s} />
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Shell({ title, held, children }: { title: string; held?: number; children: ReactNode }) {
  return (
    <section className="section" aria-labelledby="np-title">
      <header className="section-head">
        <h2 className="section-title" id="np-title">
          {t(title)}
        </h2>
        {held !== undefined && (
          <span className="np-held tnum">
            {tf("You have {gold} gold", { gold: gold(held) })}
          </span>
        )}
      </header>
      {children}
    </section>
  );
}

export function NextPicks({ d }: { d: Derived }) {
  const data = useApp((s) => s.data);
  const { picks, game } = d;
  if (!picks || !data || !game) return null;
  const held = Math.floor(game.gold);

  if (picks.status === "unknown-me")
    return (
      <Shell title="Buy next">
        <div className="panel">
          <Empty
            icon="user"
            title="We can't tell which champion is yours yet"
            action={
              <button type="button" className="btn btn-sm" onClick={() => actions.setTab("build")}>
                {t("Open champions")}
              </button>
            }
          >
            Your picks show here as soon as League says who you are. Until then you can look up any build under Champions.
          </Empty>
        </div>
      </Shell>
    );

  if (picks.status === "full")
    return (
      <Shell title="Buy next" held={held}>
        <p className="panel lg-note">
          <strong>{t("Your build is complete.")}</strong> {t("Spend spare gold on elixirs and Control Wards.")}
          {!!d.plan?.swaps.length && ` ${t("Late-game swaps are under Build and runes.")}`}
        </p>
      </Shell>
    );

  if (!picks.top.length) return null;
  return (
    <Shell title="Buy next" held={held}>
      <div className="panel card-flush np">
        {!!picks.steps?.length && <Steps list={picks.steps} data={data} />}
        <ol className="np-picks" data-count={picks.top.length}>
          {picks.top.map((p, i) => (
            <Pick key={p.id} pick={p} data={data} held={held} lead={i === 0} />
          ))}
        </ol>
        {picks.more.length > 0 && (
          <div className="np-more">
            <span className="np-more-label" id="np-more">
              {t("Also good")}
            </span>
            <ul aria-labelledby="np-more">
              {picks.more.map((p) => (
                <li key={p.id}>
                  <ItemIcon item={data.items.get(p.id)} name={p.name} size={28} note={<Reasons list={p.reasons} />} />
                  <span>{p.name}</span>
                  {p.winRate !== undefined && <b className="tnum">{pct(p.winRate, 1)}</b>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Shell>
  );
}
