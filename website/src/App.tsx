import { Board } from "./sections/Board";
import { Closing } from "./sections/Closing";
import { Dock } from "./sections/Dock";
import { Feed } from "./sections/Feed";
import { Game } from "./sections/Game";
import { Hero } from "./sections/Hero";
import { Voice } from "./sections/Voice";

export default function App() {
  return (
    <>
      <a className="skip" href="#feed">
        Skip to the demo
      </a>
      <Dock />
      <main>
        <Hero />
        <Feed />
        <Game />
        <Voice />
        <Board />
        <Closing />
      </main>
    </>
  );
}
