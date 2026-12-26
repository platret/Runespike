import { mainsOf, partiesOf } from "../app/playerFacts";
import { useApp } from "../app/store";
import { isTauri } from "../bridge";
import { opggPosition } from "../engine/sources/opgg";
import { rankLabel, scoutTags, summarizeProfile, type PlayerProfile, type ProfileSummary, type RankEntry, type ScoutTag } from "../engine/sources/opggProfile";
import { POSITION_LABEL } from "../engine/sources/tierlists";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { Skeleton } from "../ui/controls";
import { GameIcon } from "../ui/GameIcon";
import { PickingIcon } from "../ui/PickingIcon";
import { Mains, MasteryLevel, PartyChip } from "../ui/PlayerFacts";
import { RankCrest } from "../ui/RankCrest";
import { RoleTag } from "../ui/RoleIcon";
import { Tip } from "../ui/Tip";
import { lockedChampion } from "./draftModel";
import "./scout.css";

export interface ScoutPlayer {
  riotId: string;
  championId?: string;
  championName: string;
  championIcon?: string;
  team: "ORDER" | "CHAOS";
  isMe: boolean;
  position?: string;
}

export type ProfileState = PlayerProfile | "loading" | "error" | "private";

interface PanelProps {
  players: ScoutPlayer[];
  profiles: Record<string, ProfileState>;
  region?: string;
  status?: string;
  queue?: string;
  title?: string;
}

const QUEUE_SHORT: Record<string, string> = { SOLORANKED: "Solo/Duo", FLEXRANKED: "Flex", RANKED5S: "5v5" };
const SHOWN_TAGS = 2;

const roleOf = (p: ScoutPlayer) => {
  const role = opggPosition(p.position);
  return role && tx(POSITION_LABEL[role]);
};

function maskedName(p: ScoutPlayer): string {
  if (p.isMe) return tx("You");
  return tf("{champion} player", { champion: p.championName || roleOf(p) || "?" });
}

function splitId(riotId: string): { name: string; tag?: string } {
  const i = riotId.lastIndexOf("#");
  return i > 0 ? { name: riotId.slice(0, i), tag: riotId.slice(i + 1) } : { name: riotId };
}

const wrClass = (wr?: number) => (wr === undefined ? "" : wr >= 55 ? "ok" : wr <= 45 ? "bad" : "");
const rankText = (r?: RankEntry) => (r ? rankLabel(r).replace(r.tier, tx(r.tier)) : tx("Unranked"));

export function TagChip({ tag, size = "md", className }: { tag: ScoutTag; size?: "sm" | "md"; className?: string }) {
  return (
    <Tip content={te(tag.detail)} className={className}>
      <span className={`badge sc-tag sc-tag-${size} sc-${tag.tone}`} tabIndex={0}>
        {te(tag.label)}
      </span>
    </Tip>
  );
}

export function MoreTags({ tags }: { tags: ScoutTag[] }) {
  if (!tags.length) return null;
  return (
    <Tip
      content={
        <div className="tt">
          {tags.map((t) => (
            <span key={t.label}>
              <strong>{te(t.label)}.</strong> {te(t.detail)}
            </span>
          ))}
        </div>
      }
    >
      <span className="badge sc-tag" tabIndex={0} aria-label={tf("{n} more", { n: tags.length })}>
        +{tags.length}
      </span>
    </Tip>
  );
}

function Rank({ profile, s }: { profile: PlayerProfile; s: ProfileSummary }) {
  const known = profile.source !== "lcu";
  const cell = (
    <span className="sc-rank">
      {known && <RankCrest tier={profile.rank?.tier} size={36} />}
      <span className="sc-cell">
        <span>{known ? rankText(profile.rank) : tx("Rank not known")}</span>
        <span className="sc-sub tnum">
          {s.seasonWinRate !== undefined ? (
            <>
              <span className={wrClass(s.seasonWinRate)}>{s.seasonWinRate}%</span> {tf("of {n} games", { n: s.seasonGames })}
            </>
          ) : (
            "–"
          )}
        </span>
      </span>
    </span>
  );
  if (!profile.ranks.length && profile.level === undefined) return cell;
  return (
    <Tip
      content={
        <div className="tt tnum">
          {profile.ranks.map((r) => (
            <span key={r.queue} className="tt-head">
              <span className="dim">{QUEUE_SHORT[r.queue] ?? r.queue}</span>
              <span>
                {rankText(r)}, {tf("{w}W {l}L", { w: r.wins, l: r.losses })}
              </span>
            </span>
          ))}
          {profile.level !== undefined && (
            <span className="tt-head">
              <span className="dim">{tx("Level")}</span>
              <span>{profile.level}</span>
            </span>
          )}
        </div>
      }
    >
      {cell}
    </Tip>
  );
}

function Form({ profile, s }: { profile: PlayerProfile; s: ProfileSummary }) {
  const games = profile.recent.filter((g) => g.result !== "REMAKE").slice(0, 10);
  if (!games.length) return <span className="sc-cell sc-form sc-sub">{tx("No recent games")}</span>;
  return (
    <Tip
      className="sc-form-tip"
      content={
        <div className="tt">
          <strong>{tx("Recent games · newest first")}</strong>
          <table className="sc-games">
            <tbody>
              {games.map((g, i) => (
                <tr key={i}>
                  <td className={g.result === "WIN" ? "ok" : "bad"}>{g.result === "WIN" ? "W" : "L"}</td>
                  <td>{g.champion}</td>
                  <td>
                    {g.kills} / {g.deaths} / {g.assists}
                  </td>
                  <td className="dim">{g.queueName ?? QUEUE_SHORT[g.queue] ?? g.queue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      }
    >
      <span className="sc-cell sc-form">
        <span className="sc-dots" role="img" aria-label={`${tx("Recent:")} ${games.map((g) => (g.result === "WIN" ? "W" : "L")).join("")}`}>
          {games.map((g, i) => (
            <i key={i} className={g.result === "WIN" ? "is-win" : ""} />
          ))}
        </span>
        <span className="sc-sub tnum">
          {s.recentRecord && te(s.recentRecord)}
          {s.avg && ` · ${s.avg.kills} / ${s.avg.deaths} / ${s.avg.assists}`}
        </span>
      </span>
    </Tip>
  );
}

function mateName(p: ScoutPlayer, streamer: boolean): string {
  if (p.isMe) return tx("You");
  return p.championName || (streamer ? roleOf(p) : splitId(p.riotId).name) || "?";
}

function championNote(player: ScoutPlayer, s?: ProfileSummary): string {
  const c = player.championName ? s?.champion : undefined;
  const games = !c ? undefined : c.games ? tf("{n} games, {wr}% won", { n: c.games, wr: c.winRate }) : tx("no recent games");
  return [player.championName || tx("Picking…"), games ?? roleOf(player)].filter(Boolean).join(" · ");
}

interface RowProps {
  player: ScoutPlayer;
  state: ProfileState | undefined;
  queue?: string;
  waiting: boolean;
  party?: { group: number; games: number; mates: ScoutPlayer[] };
}

function PlayerRow({ player, state, queue, waiting, party }: RowProps) {
  const data = useApp((s) => s.data);
  const streamer = useApp((s) => s.settings.streamerMode);
  const id = streamer ? { name: maskedName(player) } : splitId(player.riotId);
  const profile = typeof state === "object" ? state : undefined;
  const s = profile && summarizeProfile(profile, lockedChampion(player));
  const tags = profile ? scoutTags(profile, lockedChampion(player), queue, { position: player.position }) : [];
  const mastery = profile?.mastery?.find((m) => m.key === player.championId);
  const missing = state === "private" ? tx("Profile is private") : tx(isTauri ? "No player data" : "No OP.GG data");
  return (
    <li className="row sc-row" data-group={party?.group}>
      {player.championIcon ? <GameIcon src={player.championIcon} name={player.championName || tx("Picking…")} size={36} round /> : <PickingIcon size={36} round />}
      <span className="sc-cell">
        <span className="sc-name" title={streamer ? undefined : player.riotId}>
          <strong>{id.name}</strong>
          {player.isMe && id.name !== tx("You") && <span className="sc-sub"> ({tx("you")})</span>}
          {profile?.level !== undefined && <span className="sc-sub tnum"> {tf("Level {n}", { n: profile.level })}</span>}
        </span>
        <span className="sc-sub">
          <RoleTag position={player.position} label={roleOf(player)}>
            {championNote(player, s)}
          </RoleTag>{" "}
          {mastery && <MasteryLevel level={mastery.level} points={mastery.points} champion={player.championName} />}
        </span>
      </span>
      {profile && s ? (
        <>
          <Rank profile={profile} s={s} />
          <span className="sc-mains">{data && <Mains list={mainsOf(profile, data)} current={player.championId} size={26} />}</span>
          <Form profile={profile} s={s} />
          <span className="sc-tags">
            {party && <PartyChip games={party.games} mates={party.mates.map((m) => mateName(m, streamer))} />}
            {tags.slice(0, SHOWN_TAGS).map((t) => (
              <TagChip key={t.label} tag={t} />
            ))}
            <MoreTags tags={tags.slice(SHOWN_TAGS)} />
          </span>
        </>
      ) : waiting ? null : state === "loading" || state === undefined ? (
        <span className="sc-rest" role="img" aria-label={tx("Loading profile")}>
          <Skeleton w={180} h={10} />
        </span>
      ) : (
        <span className="sc-rest sc-sub">{missing}</span>
      )}
    </li>
  );
}

function teamAvgWr(players: ScoutPlayer[], profiles: Record<string, ProfileState>): number | undefined {
  const wrs = players
    .map((p) => profiles[p.riotId])
    .filter((x): x is PlayerProfile => typeof x === "object")
    .map((p) => p.rank)
    .filter((r): r is RankEntry => !!r && r.wins + r.losses >= 10)
    .map((r) => r.winRate);
  return wrs.length ? Math.round(wrs.reduce((a, b) => a + b, 0) / wrs.length) : undefined;
}

export function ScoutPanel({ players, profiles, region, status, queue, title = "Player scouting" }: PanelProps) {
  const mine = players.find((p) => p.isMe)?.team ?? "ORDER";
  const teams = [
    { title: "Your team", list: players.filter((p) => p.team === mine) },
    { title: "Enemy team", list: players.filter((p) => p.team !== mine) },
  ].filter((t) => t.list.length);
  const loading = players.filter((p) => profiles[p.riotId] === "loading" || profiles[p.riotId] === undefined).length;
  const waiting = !region && loading === players.length;
  const source = tx(isTauri ? "Data: OP.GG + League client" : "Data: OP.GG");
  return (
    <section className="section sc-panel" aria-label={tx(title)}>
      <header className="section-head">
        <h2 className="section-title">{tx(title)}</h2>
        <span className="sc-sub">{status ?? (loading ? tf("Loading {n} of {total} profiles…", { n: loading, total: players.length }) : [source, region?.toUpperCase()].filter(Boolean).join(" · "))}</span>
      </header>
      <div className={`sc-teams ${teams.length > 1 ? "sc-both" : ""}`}>
        {teams.map((team) => {
          const wr = teamAvgWr(team.list, profiles);
          const parties = partiesOf(
            team.list.map((p) => p.riotId),
            profiles,
          );
          return (
            <div key={team.title} className="panel card-flush">
              {teams.length > 1 && (
                <h3 className="sc-team-head">
                  {tx(team.title)}
                  {wr !== undefined && <span className="sc-sub tnum">{tf("{wr}% average win rate", { wr })}</span>}
                </h3>
              )}
              <ul className="rows">
                {team.list.map((p, i) => {
                  const party = parties[i];
                  return <PlayerRow key={p.riotId} player={p} state={profiles[p.riotId]} queue={queue} waiting={waiting} party={party && { ...party, mates: party.mates.map((m) => team.list[m]!) }} />;
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
