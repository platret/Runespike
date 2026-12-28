import { Answer } from "./sections/Answer";
import { Footer } from "./sections/Footer";
import { Moments } from "./sections/Moments";
import { Night } from "./sections/Night";
import { Opening } from "./sections/Opening";
import { Panel } from "./sections/Panel";
import { Trust } from "./sections/Trust";

export default function App() {
  return (
    <>
      <a className="skip" href="#answer">
        Skip to the demo
      </a>
      <main>
        <Opening />
        <Panel />
        <Answer />
        <Moments />
        <Trust />
        <Night />
      </main>
      <Footer />
    </>
  );
}
