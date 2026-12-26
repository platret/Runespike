import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { gold } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { Mains, MasteryLevel, PartyChip } from "../ui/PlayerFacts";
import { Tip } from "../ui/Tip";
import { Face, roleName, tone } from "./boardParts";
import type { BoardChampion, BoardDamage, BoardPlayer, BoardProfile } from "./boardView";
import "./board-team.css";

function DamageBar({ d }: { d?: BoardDamage }) {
  if (!d) return null;
  const ad = Math.round((d.ad / (d.ad + d.ap || 1)) * 100);
  return (
    <span className="bd-damage" role="img" aria-label={tf("{ad}% physical, {ap}% magic damage", { ad, ap: 100 - ad })}>
      <span className="bd-damage-text">AD {ad}%</span>
      <span className="bd-damage-bar">
        <i className="is-ad" style={{ flexGrow: ad }} />
        <i className="is-ap" style={{ flexGrow: 100 - ad }} />
      </span>
      <span className="bd-damage-text">AP {100 - ad}%</span>
    </span>
  );
}

function Bans({ list }: { list: BoardChampion[] }) {
  if (!list.length) return null;
  return (
    <span className="bd-bans">
      <span className="bd-dim">{t("Bans")}</span>
      {list.map((c) => (
        <Tip key={c.id} content={c.name}>
          <Face c={c} size={24} className="bd-ban" />
        </Tip>
      ))}
    </span>
  );
}

function RankLine({ p }: { p: BoardProfile }) {
  const rank = p.tier ? p.rank.replace(p.tier, t(p.tier)) : p.rank && t(p.rank);
  return (
    <span className="bd-sub tnum">
      {rank && <b className="bt-rank">{rank}</b>}
      {p.winRate !== undefined && (
        <Tip content={`${p.winRate}% ${tf("of {n} games", { n: p.games })}`}>
          <span className={tone(p.winRate / 100)} tabIndex={0}>
            {p.winRate}%
          </span>
        </Tip>
      )}
    </span>
  );
}

function OnChampion({ p, champion }: { p: BoardProfile; champion?: BoardChampion }) {
  const inMains = p.mains.some((m) => m.champion.id === champion?.id);
  return (
    <span className="bd-sub tnum">
      {p.level !== undefined && <span>{tf("Level {n}", { n: p.level })}</span>}
      {champion && p.mastery && <MasteryLevel {...p.mastery} champion={champion.name} label />}
      {champion && p.champion && !inMains && (
        <span>
          {tf("{n} games on {champion}", { n: p.champion.games, champion: champion.name })} <span className={tone(p.champion.winRate / 100)}>{p.champion.winRate}%</span>
        </span>
      )}
    </span>
  );
}

function Tags({ p }: { p: BoardProfile }) {
  return p.tags.map((x) => (
    <Tip key={x.label} content={te(x.detail)}>
      <span className={`badge bd-chip is-${x.tone}`} tabIndex={0}>
        {te(x.label)}
      </span>
    </Tip>
  ));
}

const nameOf = (m: BoardPlayer) => (m.isMe ? t("You") : (m.champion?.name ?? m.name ?? (m.role ? roleName(m.role) : "?")));

function Together({ p, team }: { p: BoardPlayer; team: BoardPlayer[] }) {
  if (!p.premade) return null;
  return <PartyChip games={p.premade.games} mates={team.filter((m) => p.premade!.with.includes(m.key)).map(nameOf)} />;
}

function Form({ form }: { form: boolean[] }) {
  if (!form.length) return null;
  const wins = form.filter(Boolean).length;
  return (
    <span className="bd-form" role="img" aria-label={tf("{w} wins in the last {n} games", { w: wins, n: form.length })}>
      {form.map((w, i) => (
        <i key={i} className={w ? "is-win" : ""} />
      ))}
    </span>
  );
}

function Live({ p }: { p: BoardPlayer }) {
  const live = p.live!;
  return (
    <>
      <span className="bd-kda tnum">
        {live.killShare !== undefined && <span className="bd-dim">{tf("in {n}% of kills", { n: Math.round(live.killShare * 100) })}</span>}
        <b>
          {live.kills} / {live.deaths} / {live.assists}
        </b>
      </span>
      <span className="bd-dim tnum">{[live.csPerMin !== undefined && tf("{n} CS a minute", { n: live.csPerMin }), tf("{n} gold", { n: gold(live.gold) })].filter(Boolean).join(" · ")}</span>
      <span className="bd-items">
        {live.items.map((i, n) => (
          <GameIcon key={`${i.id}-${n}`} src={i.icon} name={i.name} size={22} />
        ))}
      </span>
    </>
  );
}

function Player({ p, team, enemy }: { p: BoardPlayer; team: BoardPlayer[]; enemy: boolean }) {
  const profile = typeof p.profile === "object" ? p.profile : undefined;
  const state = p.profile === "loading" ? t("Looking up player…") : p.role ? roleName(p.role) : "";
  return (
    <li className={`bd-player ${p.isMe ? "is-me" : ""} ${p.locked ? "" : "is-open"}`} data-group={p.premade?.group}>
      <span className="bd-face">
        <Face c={p.champion} size={48} />
        {p.live && <span className="bd-level tnum">{p.live.level}</span>}
      </span>
      <span className="bd-who">
        <span className="bd-name">
          <strong>{p.champion?.name ?? t(enemy ? "Not picked yet" : "Picking")}</strong>
          {p.isMe ? <span className="bd-you">{t("You")}</span> : p.name && <span className="bd-dim">{p.name}</span>}
        </span>
        {profile ? <RankLine p={profile} /> : <span className="bd-sub">{state}</span>}
        {profile && <OnChampion p={profile} champion={p.champion} />}
      </span>
      {profile && (
        <span className="bt-history">
          <Mains list={profile.mains} current={p.champion?.id} />
          <Form form={profile.form} />
        </span>
      )}
      <span className="bd-side">{p.live ? <Live p={p} /> : !profile && p.grade && <span className="badge">{tf("{grade} tier", { grade: p.grade })}</span>}</span>
      {(p.premade || (profile ? profile.tags.length : p.notes.length)) ? (
        <span className="bd-chips">
          <Together p={p} team={team} />
          {profile ? (
            <Tags p={profile} />
          ) : (
            p.notes.map((n) => (
              <span key={n} className="badge bd-chip">
                {t(n)}
              </span>
            ))
          )}
        </span>
      ) : null}
    </li>
  );
}

export function Team({ title, players, bans = [], damage, enemy = false }: { title: string; players: BoardPlayer[]; bans?: BoardChampion[]; damage?: BoardDamage; enemy?: boolean }) {
  return (
    <section className={`bd-team ${enemy ? "is-enemy" : "is-ally"}`} aria-label={title}>
      <header className="bd-head">
        <h2>{title}</h2>
        <DamageBar d={damage} />
      </header>
      {players.length ? (
        <ul>
          {players.map((p) => (
            <Player key={p.key} p={p} team={players} enemy={enemy} />
          ))}
        </ul>
      ) : (
        <p className="bd-note">{t(enemy ? "League shows their picks later in this mode." : "Waiting for your team.")}</p>
      )}
      <Bans list={bans} />
    </section>
  );
}
