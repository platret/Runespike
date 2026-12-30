import { shortGold } from "../engine/goldText";
import type { ScoutTag } from "../engine/sources/opggProfile";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { gold } from "./format";
import { GameIcon } from "./GameIcon";
import { Icon } from "./icons";
import { Tip } from "./Tip";
import "./player-facts.css";

const GROUP_NAME = ["", "", "Duo", "Trio", "Group of 4", "Group of 5"];

export interface MainFace {
  champion: { id: string; name: string; icon?: string };
  games?: number;
  winRate?: number;
  points?: number;
}

const masteryText = (points: number, champion: string) => tf("{points} mastery points on {champion}", { points: gold(points), champion });

export function MasteryLevel({ level, points, champion, label = false }: { level: number; points: number; champion: string; label?: boolean }) {
  return (
    <Tip content={masteryText(points, champion)}>
      <span className="pf-mastery tnum" tabIndex={0}>
        <i>{level}</i>
        {label && tf("Mastery {points}", { points: shortGold(points) })}
      </span>
    </Tip>
  );
}

const winTone = (wr?: number) => (wr === undefined ? "" : wr >= 51 ? "is-good" : wr <= 49 ? "is-bad" : "");

export function Mains({ list, current, size = 30 }: { list: MainFace[]; current?: string; size?: number }) {
  if (!list.length) return null;
  return (
    <span className="pf-mains" aria-label={t("Plays most")} role="group">
      {list.map(({ champion: c, games, winRate, points }) => (
        <Tip key={c.id} content={games !== undefined ? tf("{champion}: {n} games, {wr}% won", { champion: c.name, n: games, wr: winRate ?? 0 }) : masteryText(points ?? 0, c.name)}>
          <span className={`pf-main tnum ${c.id === current ? "is-current" : ""}`} tabIndex={0}>
            <GameIcon src={c.icon} name={c.name} size={size} />
            <span className={winTone(winRate)}>{winRate !== undefined ? `${winRate}%` : shortGold(points ?? 0)}</span>
          </span>
        </Tip>
      ))}
    </span>
  );
}

export function PartyChip({ games, mates }: { games: number; mates: string[] }) {
  return (
    <Tip content={tf("Played {n} of their last games together", { n: games })}>
      <span className="badge pf-party" tabIndex={0}>
        <Icon name="link" size={13} />
        {t(GROUP_NAME[mates.length + 1] ?? "Group of 5")} · {mates.join(", ")}
      </span>
    </Tip>
  );
}

export function MoreTags({ tags, className = "badge sc-tag" }: { tags: ScoutTag[]; className?: string }) {
  if (!tags.length) return null;
  return (
    <Tip
      content={
        <div className="tt">
          {tags.map((x) => (
            <span key={x.label}>
              <strong>{te(x.label)}.</strong> {te(x.detail)}
            </span>
          ))}
        </div>
      }
    >
      <span className={className} tabIndex={0} aria-label={tf("{n} more", { n: tags.length })}>
        +{tags.length}
      </span>
    </Tip>
  );
}
