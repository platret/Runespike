import { t, tf } from "../i18n";
import { Tip } from "../ui/Tip";
import { Face, roleName } from "./boardParts";
import type { BoardChampion, BoardDamage, BoardPlayer } from "./boardView";
import { PlayerCard } from "./PlayerCard";
import "./board-team.css";

const nameOf = (m: BoardPlayer) => (m.isMe ? t("You") : (m.champion?.name ?? m.name ?? (m.role ? roleName(m.role) : "?")));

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
          <Face c={c} size={22} className="bd-ban" />
        </Tip>
      ))}
    </span>
  );
}

interface TeamProps {
  title: string;
  players: BoardPlayer[];
  bans?: BoardChampion[];
  damage?: BoardDamage;
  enemy?: boolean;
  note?: string;
}

export function Team({ title, players, bans = [], damage, enemy = false, note }: TeamProps) {
  return (
    <section className={`bd-team ${enemy ? "is-enemy" : "is-ally"}`} aria-label={title}>
      <header>
        <h2>{title}</h2>
        {note && <span className="bd-dim">{note}</span>}
        <Bans list={bans} />
        <DamageBar d={damage} />
      </header>
      {players.length ? (
        <ul className="bd-cards">
          {players.map((p) => (
            <PlayerCard key={p.key} p={p} enemy={enemy} mates={players.filter((m) => p.premade?.with.includes(m.key)).map(nameOf)} />
          ))}
        </ul>
      ) : (
        <p className="bd-note">{t(enemy ? "League shows their picks later in this mode." : "Waiting for your team.")}</p>
      )}
    </section>
  );
}
