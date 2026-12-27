import { Mark } from "./Mark";

export default function NotFound() {
  return (
    <main className="lost" data-not-found>
      <Mark className="lost-mark" />
      <h1>This page isn’t on the map.</h1>
      <a className="button" href="/">
        Back to Runespike
      </a>
    </main>
  );
}
