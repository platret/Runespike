import { t as tx, tf } from "../i18n";
import { useApp } from "../app/store";
import type { BuildPlan } from "../engine/build";
import { opggPosition } from "../engine/sources/opgg";
import { scoutTags, type ScoutTag } from "../engine/sources/opggProfile";
import { POSITION_LABEL } from "../engine/sources/tierlists";
import type { DamageType, PlayerState } from "../engine/types";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { ItemIcon } from "../ui/ItemIcon";
import { MoreTags, TagChip } from "./Scout";
import "./live.css";

/** "Mid", "Support"… from a champ-select (middle / utility) or live-game (MIDDLE / UTILITY) position. */
export function roleLabel(position?: string): string | undefined {
  const p = opggPosition(position);
  return p ? tx(POSITION_LABEL[p]) : undefined;
}

export const DAMAGE_WORD: Record<DamageType, string> = { ad: "Physical damage", ap: "Magic damage", mixed: "Mixed damage" };

export const queueOf = (gameMode: string) => (gameMode === "CLASSIC" ? "SOLORANKED" : gameMode);

export function useScoutTags(gameMode: string): (p: PlayerState) => ScoutTag[] {
  const profiles = useApp((s) => s.scout.profiles);
  return (p) => {
    const profile = p.riotId ? profiles[p.riotId] : undefined;
    if (typeof profile !== "object") return [];
    return scoutTags(profile, { id: p.champion?.id ?? p.championName, name: p.champion?.name ?? p.championName }, queueOf(gameMode), { position: p.position });
  };
}

export function Face({ icon, name, level, size = 40 }: { icon?: string; name: string; level?: number; size?: number }) {
  return (
    <span className="lg-face">
      <GameIcon src={icon} name={name} size={size} round />
      {!!level && level > 1 && (
        <span className="lg-level tnum" title={tf("Level {n}", { n: level })}>
          {level}
        </span>
      )}
    </span>
  );
}

export function Kda({ p }: { p: { kills: number; deaths: number; assists: number } }) {
  return (
    <span className="lg-kda tnum" title={tx("Kills, deaths, assists")}>
      {p.kills} / {p.deaths} / {p.assists}
    </span>
  );
}

export function DamageShare({ ad, ap, pure = 0 }: { ad: number; ap: number; pure?: number }) {
  const total = ad + ap + pure || 1;
  const magic = Math.round((ap / total) * 100);
  const trueDamage = Math.round((pure / total) * 100);
  const physical = 100 - magic - trueDamage;
  return (
    <div className="lg-share">
      <span className="ad tnum">AD {physical}%</span>
      <span className="lg-share-bar" aria-hidden="true">
        {physical > 0 && <i className="lg-share-ad" style={{ flexGrow: physical }} />}
        {trueDamage > 0 && <i className="lg-share-true" style={{ flexGrow: trueDamage }} />}
        {magic > 0 && <i className="lg-share-ap" style={{ flexGrow: magic }} />}
      </span>
      {trueDamage > 0 && (
        <span className="lg-share-pure tnum">
          {tx("True||short")} {trueDamage}%
        </span>
      )}
      <span className="ap tnum">AP {magic}%</span>
    </div>
  );
}

export function Tags({ tags, max = 2 }: { tags: ScoutTag[]; max?: number }) {
  if (!tags.length) return null;
  return (
    <span className="lg-tags">
      {tags.slice(0, max).map((t) => (
        <TagChip key={t.label} tag={t} size="sm" />
      ))}
      <MoreTags tags={tags.slice(max)} />
    </span>
  );
}

export function BuildPath({ plan }: { plan?: BuildPlan }) {
  if (!plan?.order.length) return null;
  const nextId = plan.next?.rec.item.id;
  return (
    <section className="section" aria-labelledby="lg-path">
      <header className="section-head">
        <h2 className="section-title" id="lg-path">
          {tx("Your build")}
        </h2>
      </header>
      <ol className="panel lg-path">
        {plan.order.map((r, i) => {
          const next = !r.owned && r.item.id === nextId;
          return (
            <li key={`${r.item.id}-${i}`} data-state={r.owned ? "owned" : next ? "next" : "later"}>
              <ItemIcon item={r.item} rec={r} size={44} className="lg-path-icon">
                {r.owned && (
                  <span className="lg-path-check" role="img" aria-label={tx("Bought")}>
                    <Icon name="check" size={12} strokeWidth={3} />
                  </span>
                )}
              </ItemIcon>
              <span className="lg-path-name">{r.item.name}</span>
              {next && <span className="lg-path-next">{tx("Next")}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
