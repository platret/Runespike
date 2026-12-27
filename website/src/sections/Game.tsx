/** Every picture is the running app with its sample game (scripts/capture.ts). */
const MOMENTS = [
  {
    key: "champ-select",
    when: "Champ select",
    text: "Under each enemy pick: the three champions that beat it most, and how your team’s own pick does against it.",
    alt: "Champ select in Runespike: under each enemy pick, the three best champions against them with win rate and number of games",
  },
  {
    key: "locked-in",
    when: "You lock in",
    text: "Your builds, runes, spells and skill order open under your team. It can put the runes and items into your League client for you.",
    alt: "After locking in Vayne: her builds with win rates, and the runes, spells and starting items of the chosen one",
  },
  {
    key: "in-game",
    when: "19:44",
    text: "Press Alt X for your whole match: what to buy, how you compare with your lane opponent, and which lanes are ahead.",
    alt: "The match window at 19:44: a table compares you with Jinx, and bars show which lanes are ahead in gold",
  },
  {
    key: "after",
    when: "After the game",
    text: "One small goal per game, and each of your deaths with a button that opens League’s replay right before it.",
    alt: "The report after a game, with a list of your deaths and a Watch button for each",
  },
];

export function Game() {
  return (
    <section className="game" id="game">
      <div className="wrap">
        <h2>One game, start to finish.</h2>
        <ol className="moments">
          {MOMENTS.map((m, i) => (
            <li key={m.key} style={{ "--i": i } as React.CSSProperties}>
              <div className="moment-text">
                <h3>{m.when}</h3>
                <p>{m.text}</p>
              </div>
              <picture>
                <source media="(max-width: 900px)" srcSet={`/shots/${m.key}-phone.webp`} />
                <img src={`/shots/${m.key}.webp`} alt={m.alt} width="1860" height="1290" loading="lazy" decoding="async" />
              </picture>
            </li>
          ))}
        </ol>
        <p className="made-up">The players and numbers in these pictures are made up. In ranked, League hides your teammates’ names in champ select, so their cards fill in on the loading screen.</p>
      </div>
    </section>
  );
}
