import type { BoardBuilds, BuildCard } from "../views/boardView";
import { t, tf } from "../i18n";
import { pct } from "./format";
import { GameIcon } from "./GameIcon";
import { keyLabel } from "./keyLabel";
import { gamesText } from "./OptionRow";
import "./build-cards.css";

const NAME = { popular: "Most played", best: "Best win rate" } as const;

const nameOf = (c: BuildCard, laner?: string) => (c.vs && laner ? tf("vs {name}", { name: laner }) : c.tag ? t(NAME[c.tag]) : tf("{item} first", { item: c.items[0]?.name ?? "" }));

function matchupNote({ laner, matchup }: BoardBuilds): string {
  if (!laner || matchup === "none" || matchup === "ok") return "";
  if (matchup === "loading") return tf("Loading builds against {name}…", { name: laner });
  return tf(matchup === "few" ? "Too few games against {name} for a build" : "OP.GG didn't answer for {name}", { name: laner });
}

export function BuildCards({ builds: b, onPick }: { builds: BoardBuilds; onPick: (index: number) => void }) {
  const note = matchupNote(b);
  const title = tf(b.list.length ? "{champion} builds" : "{champion} build", { champion: b.champion.name });
  const [prev, next] = b.keys.map(keyLabel);
  return (
    <div className="bc">
      <header className="bc-head">
        <h3>{title}</h3>
        <span className="bc-note">{[b.source, b.patch && tf("Patch {patch}", { patch: b.patch })].filter(Boolean).join(" · ")}</span>
      </header>
      {b.list.length > 0 && (
        <div className="bc-list" role="radiogroup" aria-label={title}>
          {b.list.map((c, i) => (
            <button key={`${c.vs ? "vs" : ""}${c.items.map((it) => it.id).join()}`} type="button" role="radio" aria-checked={i === b.index} className="bc-card" onClick={() => onPick(i)}>
              <span className="bc-name" title={nameOf(c, b.laner)}>
                {nameOf(c, b.laner)}
              </span>
              <span className="bc-items">
                {c.items.map((it) => (
                  <GameIcon key={it.id} src={it.icon} name={it.name} size={32} />
                ))}
              </span>
              <span className="bc-stat tnum">
                <b>{pct(c.winRate, 1)}</b>
                {tf("{n} games", { n: gamesText(c.games) })}
              </span>
            </button>
          ))}
        </div>
      )}
      {(note || (prev && next && b.list.length > 1)) && (
        <p className="bc-note">
          {note}
          {note && prev && next ? " · " : ""}
          {prev && next && b.list.length > 1 && tf("{prev} and {next} switch builds", { prev, next })}
        </p>
      )}
    </div>
  );
}
