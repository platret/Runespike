import { Slab } from "../Slab";

export function Moments() {
  return (
    <section className="moments">
      <h2>Before, during and after.</h2>
      <div className="line">
        <figure>
          <Slab name="counters" width={705} height={632} alt="Your best counters to Jinx: Kog’Maw, Swain and Veigar." />
          <figcaption>
            <b>Champ select</b> Pick what beats their pick.
          </figcaption>
        </figure>
        <figure>
          <Slab name="against" width={2142} height={834} alt="Against Jinx. Avoid E: the traps root you. Avoid W: the shot stops at the first enemy, so stand behind minions. Wait for E, then go in." />
          <figcaption>
            <b>In game</b> What to avoid, and when to go in.
          </figcaption>
        </figure>
        <figure>
          <Slab name="deaths" width={936} height={456} alt="Your deaths, listed by time, each with a Watch button." />
          <figcaption>
            <b>Afterwards</b> Watch each death again.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
