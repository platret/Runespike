import { scene } from "../lib/scene";
import { REPO } from "../links";

export function Trust() {
  return (
    <section className="trust">
      <img className="sheet" src={scene("sheet.webp")} width="1720" height="1080" alt="" loading="lazy" />
      <h2>It never reads the game’s memory, never injects anything and never presses a key in game for you.</h2>
      <div className="plain">
        <p>No account, no ads, no telemetry.</p>
        <p>
          It works from the game data Riot shares on your PC. For augment cards, the shop and scoreboard gold it reads part of your screen, and never saves or sends that picture.
        </p>
        <p>
          Builds and player lookups come from OP.GG, which gets the Riot IDs in your game. That’s on at first, and one switch turns it off. Riot hasn’t reviewed the app. <a href={`${REPO}#privacy`}>Everything it touches</a>
        </p>
      </div>
    </section>
  );
}
