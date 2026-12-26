import type { ReactNode } from "react";
import { shortGold } from "../engine/goldText";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { Skeleton } from "../ui/controls";
import { gold } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { Mains, MasteryLevel, PartyChip } from "../ui/PlayerFacts";
import { RankCrest } from "../ui/RankCrest";
import { RoleIcon } from "../ui/RoleIcon";
import { Tip } from "../ui/Tip";
import { Face, games as count, pct1, roleName, tone } from "./boardParts";
import type { BoardAnswer, BoardAnswers, BoardPlayer, BoardProfile, BoardSpan } from "./boardView";
import "./player-card.css";

const TAGS = 5;
const RADIUS = 23;
const ROUND = 2 * Math.PI * RADIUS;
const ringTone = (share: number) => (share > 0.5 ? "is-good" : share >= 0.4 ? "is-warn" : "is-bad");

function Ring({ share, tone: color, children }: { share: number; tone: string; children: ReactNode }) {
  return (
    <span className={`pc-ring ${color}`}>
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r={RADIUS} />
        {share > 0 && <circle className="pc-arc" cx="26" cy="26" r={RADIUS} strokeDasharray={`${share * ROUND} ${ROUND}`} transform="rotate(-90 26 26)" />}
      </svg>
      <span>{children}</span>
    </span>
  );
}

function SpanCell({ span: { games, wins }, label }: { span: BoardSpan; label: string }) {
  const share = games ? wins / games : 0;
  return (
    <div className="pc-cell">
      <Ring share={share} tone={games ? ringTone(share) : "is-none"}>
        <b className="tnum">{games ? `${Math.round(share * 100)}%` : "–"}</b>
        <small>{label}</small>
      </Ring>
      <span className="tnum">{games === 1 ? t("1 game") : tf("{n} games", { n: games })}</span>
      <span className="pc-wins tnum">{wins === 1 ? t("1 win") : tf("{n} wins", { n: wins })}</span>
    </div>
  );
}

function RoleCell({ profile }: { profile: BoardProfile }) {
  return (
    <div className="pc-cell">
      <Ring share={profile.role ? 1 : 0} tone={profile.role ? "is-role" : "is-none"}>
        <RoleIcon role={profile.role} size={24} />
      </Ring>
      <span>{t("Main role")}</span>
      <span className="bd-dim">{profile.role ? roleName(profile.role) : t("Mixed")}</span>
    </div>
  );
}

function ChampionCell({ p, profile }: { p: BoardPlayer; profile?: BoardProfile }) {
  const on = profile?.champion;
  return (
    <div className="pc-champ">
      <span className="pc-pick">
        {p.spells.length > 0 && (
          <span className="pc-spells">
            {p.spells.map((s) => (
              <GameIcon key={s.id} src={s.icon} name={s.name} size={21} />
            ))}
          </span>
        )}
        <span className="pc-face">
          <Face c={p.champion} size={44} />
          {p.live && (
            <i className="tnum" title={tf("Level {n}", { n: p.live.level })}>
              {p.live.level}
            </i>
          )}
        </span>
        {profile?.mastery && p.champion && (
          <span className="pc-mastery">
            <MasteryLevel {...profile.mastery} champion={p.champion.name} />
            <small className="tnum">{shortGold(profile.mastery.points)}</small>
          </span>
        )}
      </span>
      {on?.kda && (
        <b className="tnum">
          <span className="is-good">{on.kda[0]}</span> / <span className="is-bad">{on.kda[1]}</span> / <span className="is-warn">{on.kda[2]}</span>
        </b>
      )}
      <span className="bd-dim tnum">
        {on ? (
          <>
            <span className={tone(on.winRate / 100)}>{on.winRate}%</span> ({on.wins} / {on.games})
          </>
        ) : !p.champion ? (
          t("Picking")
        ) : profile ? (
          t("No recent games")
        ) : (
          p.grade && tf("{grade} tier", { grade: p.grade })
        )}
      </span>
    </div>
  );
}

function RankCell({ profile }: { profile: BoardProfile }) {
  const [rank = "", lp] = profile.rank.split(" · ");
  const name = profile.tier ? rank.replace(profile.tier, t(profile.tier)) : t(rank || "Unranked");
  return (
    <div className="pc-rank">
      <RankCrest tier={profile.tier} size={42} />
      <b>{name}</b>
      <span className="bd-dim tnum">{[lp, profile.ladder !== undefined && `#${count(profile.ladder)}`].filter(Boolean).join(" · ")}</span>
      {profile.winRate !== undefined && (
        <span className="bd-dim tnum">
          <span className={tone(profile.winRate / 100)}>{profile.winRate}%</span> ({profile.wins} / {profile.games})
        </span>
      )}
    </div>
  );
}

function Tags({ p, mates }: { p: BoardPlayer; mates: string[] }) {
  const tags = (typeof p.profile === "object" ? p.profile.tags : []).slice(0, p.premade ? TAGS - 1 : TAGS);
  if (!p.premade && !tags.length) return null;
  return (
    <div className="pc-tags">
      {p.premade && <PartyChip games={p.premade.games} mates={mates} />}
      {tags.map((x) => (
        <Tip key={x.label} content={te(x.detail)}>
          <span className={`pc-tag is-${x.tone}`} tabIndex={0}>
            {te(x.label)}
          </span>
        </Tip>
      ))}
    </div>
  );
}

function Live({ live }: { live: NonNullable<BoardPlayer["live"]> }) {
  return (
    <footer className="pc-live tnum">
      <span>
        <b>
          {live.kills} / {live.deaths} / {live.assists}
        </b>
        {live.killShare !== undefined && <span className="bd-dim">{tf("{pct} KP", { pct: `${Math.round(live.killShare * 100)}%` })}</span>}
        {live.cs !== undefined && <span className="bd-dim">{tf("{n} CS", { n: live.cs })}</span>}
      </span>
      <span className="pc-items">
        {live.items.map((i, n) => (
          <GameIcon key={`${i.id}-${n}`} src={i.icon} name={i.name} size={22} />
        ))}
        <span className="bd-dim">{tf("{n} gold", { n: gold(live.gold) })}</span>
      </span>
    </footer>
  );
}

function AnswerRow({ a, className = "", label }: { a: BoardAnswer; className?: string; label?: string }) {
  return (
    <li className={className}>
      <Face c={a.champion} size={34} />
      <span>
        <b>{a.champion.name}</b>
        <span className="bd-dim tnum">{label ?? tf("{n} games", { n: count(a.games) })}</span>
      </span>
      <b className={`tnum ${tone(a.winRate)}`}>{pct1(a.winRate)}</b>
    </li>
  );
}

function Answers({ answers: { best, ours, status, mine }, foe }: { answers: BoardAnswers; foe: string }) {
  return (
    <div className="pc-answers">
      <h3>{mine ? t("Your best counters") : tf("Best against {name}", { name: foe })}</h3>
      {best.length ? (
        <ol>
          {best.map((a) => (
            <AnswerRow key={a.champion.id} a={a} />
          ))}
        </ol>
      ) : (
        <p className="bd-dim">{t(status === "loading" ? "Loading win rates…" : "No matchup data")}</p>
      )}
      {ours && (
        <ul>
          <AnswerRow a={ours} className="is-ours" label={t(mine ? "Your pick" : "Your team's pick")} />
        </ul>
      )}
    </div>
  );
}

function Body({ p, enemy }: { p: BoardPlayer; enemy: boolean }) {
  if (p.answers && p.champion) return <Answers answers={p.answers} foe={p.champion.name} />;
  if (p.profile === "loading") {
    return (
      <div role="img" aria-label={t("Looking up player…")}>
        <div className="pc-top">
          <ChampionCell p={p} />
          <div className="pc-rank pc-wait">
            <Skeleton w={36} h={32} />
            <Skeleton w={54} h={11} />
            <Skeleton w={72} h={10} />
          </div>
        </div>
        <div className="pc-rings">
          {[0, 1, 2].map((i) => (
            <div key={i} className="pc-cell pc-wait">
              <Skeleton w={48} h={48} round />
              <Skeleton w={44} h={10} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (p.profile === "none") return enemy && !p.live ? null : <ChampionCell p={p} />;
  return (
    <>
      <div className="pc-top">
        <ChampionCell p={p} profile={p.profile} />
        <RankCell profile={p.profile} />
      </div>
      <div className="pc-rings">
        <SpanCell span={p.profile.today} label={t("12 h")} />
        <RoleCell profile={p.profile} />
        <SpanCell span={p.profile.last} label={p.profile.last.month ? t("30 d") : t("Lately")} />
      </div>
    </>
  );
}

export function PlayerCard({ p, mates, enemy }: { p: BoardPlayer; mates: string[]; enemy: boolean }) {
  const profile = typeof p.profile === "object" ? p.profile : undefined;
  const named = !!profile || !!p.name;
  const title = p.name ?? (p.isMe ? t("You") : (p.champion?.name ?? t(enemy ? "Not picked yet" : "Picking")));
  const sub = profile?.level !== undefined ? tf("Level {n}", { n: profile.level }) : p.role ? roleName(p.role) : "";
  return (
    <li className={`pc ${p.isMe ? "is-me" : ""} ${p.answers?.mine ? "is-lane" : ""} ${p.locked ? "" : "is-open"}`} data-group={p.premade?.group}>
      <header>
        {named && profile?.iconUrl ? <GameIcon src={profile.iconUrl} name={title} size={34} /> : <Face c={p.champion} size={34} />}
        <span>
          <strong>{title}</strong>
          <span className="bd-dim tnum">{[sub, p.answers && p.grade && tf("{grade} tier", { grade: p.grade })].filter(Boolean).join(" · ")}</span>
        </span>
        {p.role && <RoleIcon role={p.role} size={18} />}
      </header>
      <Body p={p} enemy={enemy} />
      <Tags p={p} mates={mates} />
      {profile && profile.mains.length > 0 && (
        <footer className="pc-mains">
          <span className="bd-dim">{t("Mains")}</span>
          <Mains list={profile.mains} current={p.champion?.id} size={22} />
        </footer>
      )}
      {p.live && <Live live={p.live} />}
    </li>
  );
}
