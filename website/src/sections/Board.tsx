import { useRef, useState } from "react";
import spots from "../demo/tag-spots.json";

/** What each tag means, from scoutTags() in src/engine/sources/opggProfile.ts. */
const TAGS: Array<[label: string, meaning: string]> = [
  ["Dies a lot", "Eight or more deaths a game, on average, over their recent games."],
  ["Smurf?", "A 65% win rate or better over at least 20 ranked games, on an account below level 100."],
  ["Duo", "These two were on the same team in at least two recent games, so they probably queued together."],
  ["One-trick", "One champion in at least half of their games, and they’re on it now."],
  ["First time on Lee Sin?", "No game on this champion in what the app could find. They may still have older ones."],
  ["Loss streak", "They lost at least their last three games."],
  ["Kill-hungry", "Eight and a half kills a game or more. Expect fights."],
];

const REST: Array<[name: string, text: string]> = [
  ["Push or freeze", "Weighs both as a percentage and says why. A rule of thumb, because the app can’t see the wave."],
  ["Gold on the scoreboard", "Hold Tab and each lane shows who has more item gold, and how much."],
  ["How to beat your lane", "What to dodge, and which ability to wait for before you go in."],
  ["Bot lane 2v2", "How your duo does against theirs, and who is stronger early and late."],
  ["Timers", "Dragon, Voidgrubs, Herald and Baron, plus inhibitors and Nexus towers."],
  ["Every mode", "Summoner’s Rift, ARAM, ARAM: Mayhem and Arena. Bot lane gets the most care."],
];

export function Board() {
  const [tag, setTag] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const chosen = tag === null ? null : TAGS[tag]!;
  const { width, height } = spots;

  const choose = (i: number) => {
    if (i === tag) return setTag(null);
    setTag(i);
    const box = scroller.current!;
    const first = spots.tags[TAGS[i]![0] as keyof typeof spots.tags][0]!;
    // On phones the board is wider than the screen: bring the first match into view.
    const x = ((first[0]! + first[2]! / 2) / width) * box.scrollWidth - box.clientWidth / 2;
    box.scrollTo({ left: x, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <section className="board" id="players">
      <div className="wrap">
        <div className="board-head">
          <h2>
            All ten players, <span>and what they’re like.</span>
          </h2>
          <p>Rank, mastery, main champions, form and habits for everyone in your game. Press Ctrl X while you play.</p>
        </div>
        <div className="tags" role="group" aria-label="Tags on the board">
          {TAGS.map(([name], i) => (
            <button key={name} type="button" aria-pressed={i === tag} onClick={() => choose(i)}>
              {name}
            </button>
          ))}
        </div>
        <p className="meaning" aria-live="polite">
          {chosen ? (
            <>
              <b>{chosen[0]}</b> {chosen[1]}
            </>
          ) : (
            "Every tag is worked out from their games, rank and level. Pick one to see what earns it."
          )}
        </p>
      </div>
      <div className="board-scroll" ref={scroller} tabIndex={0} role="region" aria-label="Screenshot of the players page">
        <div className="board-shot">
          <img src="/shots/players.webp" width={width} height={height} loading="lazy" decoding="async" alt="The players page in game: a card for each of the ten players with rank, mastery, recent form, tags and live score" />
          {TAGS.map(([name], i) => (
            <svg key={name} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" data-on={i === tag || undefined}>
              <path
                className="shade"
                fillRule="evenodd"
                d={`M0 0H${width}V${height}H0Z${spots.tags[name as keyof typeof spots.tags].map(([x, y, w, h]) => `M${x! - 8} ${y! - 8}h${w! + 16}v${h! + 16}h${-(w! + 16)}Z`).join("")}`}
              />
              {spots.tags[name as keyof typeof spots.tags].map(([x, y, w, h]) => (
                <rect key={`${x} ${y}`} x={x! - 8} y={y! - 8} width={w! + 16} height={h! + 16} rx="6" />
              ))}
            </svg>
          ))}
        </div>
      </div>
      <div className="wrap">
        <dl className="rest">
          {REST.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
