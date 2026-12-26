import { Fragment, type CSSProperties } from "react";
import type { BuyStep, EnemyLine, FedLevel, ItemPick, PickAdvice, PickItem } from "../engine/pickTypes";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import type { BigFit } from "./layoutMath";
import type { HudBuild } from "./MiniHud";
import { Icon } from "./layerParts";
import "./picks.css";

const FED_WORD: Record<FedLevel, string | null> = { fed: "Fed", ahead: "Ahead", even: null, behind: "Behind" };
const MAX_REASONS = 3;
const MAX_MORE = 3;
const MAX_ITEMS = 6;
const SMALL_STEPS = 4;

const gold = (n: number) => Math.round(n).toLocaleString("en-US");
const share = (n: number) => `${Math.round(n * 100)}%`;

export const picksShown = (p: PickAdvice) => p.status === "full" || (p.status !== "unknown-me" && p.top.length > 0);

export function mostFed(enemies: EnemyLine[], count: number): EnemyLine[] {
  if (enemies.length <= count) return enemies;
  const kept = new Set([...enemies].sort((a, b) => b.fed - a.fed).slice(0, count));
  return enemies.filter((e) => kept.has(e));
}

const BUILD_NAME = { popular: "Most played", best: "Best win rate" } as const;

function BuildLine({ build: b, rate = false }: { build: HudBuild; rate?: boolean }) {
  return (
    <div className="nl-build">
      <span className="nl-build-items">
        {b.items.map((it) => (
          <span key={it.id} className={it.owned ? "is-owned" : ""}>
            <Icon src={it.icon} name={it.name} />
          </span>
        ))}
      </span>
      <span className="nl-build-name">{b.vs ? tf("vs {name}", { name: b.vs }) : b.tag ? t(BUILD_NAME[b.tag]) : tf("{item} first", { item: b.items[0]?.name ?? "" })}</span>
      {b.of > 1 && <span className="nl-build-n">{b.n}/{b.of}</span>}
      {rate && <b>{share(b.winRate)}</b>}
    </div>
  );
}

export function PicksPanel({ picks, build, compact = false }: { picks: PickAdvice; build?: HudBuild; compact?: boolean }) {
  if (picks.status === "full") return <Complete />;
  if (compact)
    return (
      <div className="nl-picks-icons">
        {picks.top.map((p) => (
          <span key={p.id} className={p.affordable ? "is-ready" : ""}>
            <Icon src={p.icon} name={p.name} />
          </span>
        ))}
      </div>
    );
  return (
    <div className="nl-picks nl-picks-small">
      {build && <BuildLine build={build} />}
      {picks.top.map((p, i) => (
        <Fragment key={p.id}>
          <div className="nl-pick">
            <Icon src={p.icon} name={p.name} />
            <div className="nl-pick-body">
              <div className="nl-pick-title">
                <span className="nl-pick-name">{p.name}</span>
                <Better pick={p} />
                <Rate pick={p} />
                <Price pick={p} />
              </div>
              {i === 0 && <Now pick={p} step={picks.steps?.[0]} />}
            </div>
          </div>
          {i === 0 && picks.steps && <Steps list={picks.steps.slice(0, SMALL_STEPS)} />}
        </Fragment>
      ))}
      {picks.more.length > 0 && (
        <div className="nl-alts">
          <span>{t("Or")}</span>
          {picks.more.slice(0, MAX_MORE).map((p) => (
            <span key={p.id} className="nl-alt">
              <Icon src={p.icon} name={p.name} />
              <Rate pick={p} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Now({ pick, step }: { pick: ItemPick; step?: BuyStep }) {
  if (!pick.affordable && pick.buyNow) return <div className="nl-pick-line"><Component item={pick.buyNow} /></div>;
  if (step?.missing) return <div className="nl-pick-line">{tf("{gold} more for {item}", { gold: gold(step.missing), item: step.name })}</div>;
  return <div className="nl-pick-why">{te(pick.reason)}</div>;
}

const Steps = ({ list }: { list: BuyStep[] }) => (
  <ol className="nl-steps" aria-label={t("Step by step")}>
    {list.map((s, i) => (
      <li key={i} className={s.now ? "is-now" : ""}>
        <Icon src={s.icon} name={s.name} />
        {gold(s.price)}
      </li>
    ))}
  </ol>
);

export function BigPicks({ picks, build, fit, opacity }: { picks: PickAdvice; build?: HudBuild; fit: BigFit; opacity: number }) {
  const { apShare, enemies } = picks.team;
  const style = { [fit.side]: fit.sideGap, [fit.edge]: fit.edgeGap, width: fit.width, fontSize: fit.font, "--hud-a": String(opacity) } as CSSProperties;
  return (
    <div className="nl-big" style={style}>
      {build && <BuildLine build={build} rate />}
      {picks.status === "full" ? <Complete /> : (
        <div className="nl-picks">
          {picks.steps && <Steps list={picks.steps} />}
          {picks.top.map((p) => (
            <BigPick key={p.id} pick={p} />
          ))}
        </div>
      )}
      {picks.more.length > 0 && (
        <div className="nl-big-part nl-more">
          {picks.more.slice(0, MAX_MORE).map((p) => (
            <div key={p.id} className="nl-more-item">
              <Icon src={p.icon} name={p.name} />
              <span>{p.name}</span>
              <Rate pick={p} />
            </div>
          ))}
        </div>
      )}
      {enemies.length > 0 && (
        <div className="nl-big-part nl-foes">
          <div className="nl-share">
            <b className="is-ad">AD {share(1 - apShare)}</b>
            <span className="nl-share-bar">
              <i className="is-ad" style={{ flexGrow: 1 - apShare }} />
              <i className="is-ap" style={{ flexGrow: apShare }} />
            </span>
            <b className="is-ap">AP {share(apShare)}</b>
          </div>
          {fit.enemies > 0 && (
            <div className="nl-foes-head">
              <span>{t("Enemy team")}</span>
              <span>{t("items seen")}</span>
            </div>
          )}
          {mostFed(enemies, fit.enemies).map((e) => (
            <Foe key={e.championId} enemy={e} />
          ))}
        </div>
      )}
    </div>
  );
}

function BigPick({ pick }: { pick: ItemPick }) {
  const reasons = (pick.reasons.length ? pick.reasons : [pick.reason]).slice(0, MAX_REASONS);
  return (
    <div className="nl-pick">
      <Icon src={pick.icon} name={pick.name} />
      <div className="nl-pick-body">
        <Title pick={pick} />
        <div className="nl-pick-line">
          <Price pick={pick} />
          {!pick.affordable && pick.buyNow && <Component item={pick.buyNow} icon />}
        </div>
        <div className="nl-pick-why">
          {reasons.map((r) => (
            <span key={r}>{te(r)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Foe({ enemy: e }: { enemy: EnemyLine }) {
  const word = FED_WORD[e.fedLevel];
  return (
    <div className="nl-foe">
      <span className="nl-foe-face">
        <Icon src={e.icon} name={e.name} />
        <b>{e.level}</b>
      </span>
      <span className="nl-foe-kda">
        {e.kills}/{e.deaths}/{e.assists}
        {word && <b className={`is-${e.fedLevel}`}>{t(word)}</b>}
      </span>
      <span className="nl-foe-est">{tf("est. {armor} armor / {mr} MR", { armor: Math.round(e.armor), mr: Math.round(e.magicResist) })}</span>
      <span className="nl-foe-items">
        {e.items.slice(0, MAX_ITEMS).map((it, i) => (
          <Icon key={`${it.id}-${i}`} src={it.icon} name={it.name} />
        ))}
        {e.items.length === 0 && t("none yet")}
      </span>
    </div>
  );
}

const Title = ({ pick }: { pick: ItemPick }) => (
  <div className="nl-pick-title">
    <span className="nl-pick-name">{pick.name}</span>
    <Better pick={pick} />
    {pick.winRate === undefined ? <span className="nl-pick-score">{Math.round(pick.score)}</span> : <Rate pick={pick} />}
  </div>
);

const Rate = ({ pick }: { pick: ItemPick }) => (pick.winRate === undefined ? null : <span className="nl-pick-rate">{(pick.winRate * 100).toFixed(1)}%</span>);

const Better = ({ pick }: { pick: ItemPick }) => (pick.better ? <span className="nl-better">{t("Better now")}</span> : null);

const Price = ({ pick }: { pick: ItemPick }) => (
  <span className={`nl-price ${pick.affordable ? "is-ready" : ""}`}>
    <i />
    {gold(pick.remaining)}
  </span>
);

const Component = ({ item, icon = false }: { item: PickItem; icon?: boolean }) => (
  <span className="nl-part">
    {icon && <Icon src={item.icon} name={item.name} />}
    <span>{tf("Buy {item}", { item: item.name })}</span>
    <b>· {gold(item.cost)}</b>
  </span>
);

const Complete = () => <div className="nl-picks-done">{t("Build complete")}</div>;
