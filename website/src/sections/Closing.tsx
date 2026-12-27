import { scene } from "../lib/climb";
import { DOWNLOAD, NEXIS, RELEASES, REPO } from "../links";

const APPS = [
  ["Backstage", "https://alexplatret.com/apps/backstage"],
  ["Tabbit", "https://tabbit.alexplatret.com"],
  ["All apps", "https://alexplatret.com/apps"],
] as const;

export function Closing() {
  return (
    <div className="night">
      <section className="never">
        <div className="wrap">
          <h2>
            It never reads the game’s memory, never injects anything <span>and never presses a key in game for you.</span>
          </h2>
          <div className="straight">
            <p>
              The item advice is worked out on your PC, from the game data Riot shares there. For augment cards, the shop and the scoreboard gold it reads part of your screen; that picture is never saved or sent. There is no Runespike server, no account, no ads and no telemetry.
            </p>
            <p>
              Builds and win rates come from OP.GG’s public pages, and looking players up sends the names in your game to op.gg. Both are on at first, and one switch under Settings, Data turns them off. OP.GG’s terms don’t allow automated downloads.
            </p>
            <p>
              Riot hasn’t reviewed the app and can change its rules for overlays at any time. <a href={`${REPO}#privacy`}>Everything it touches, line by line</a>
            </p>
          </div>
        </div>
      </section>

      <section className="download" id="download">
        <picture className="night-scene" aria-hidden="true">
          <source media="not all and (min-aspect-ratio: 4/5)" srcSet={scene("night-tall.webp")} />
          <img src={scene("night.webp")} alt="" width="1920" height="1080" loading="lazy" />
        </picture>
        <div className="get">
          <h2>Play your next game with it.</h2>
          <a className="button" href={DOWNLOAD}>
            Download for Windows
          </a>
          <p className="fine">
            Version {__APP_VERSION__} for Windows 10 and 11. <a href={RELEASES}>Older versions</a>
          </p>
        </div>
        <ol className="steps">
          <li>
            <b>Unpack the zip</b> Put the folder somewhere you can keep it, such as Documents.
          </li>
          <li>
            <b>Start Runespike.exe</b> The app isn’t code-signed, so Windows may stop it: choose More info, then Run anyway.
          </li>
          <li>
            <b>Set League to Borderless</b> It’s under Settings, Video, Window Mode. Overlays can’t draw over fullscreen.
          </li>
        </ol>
      </section>

      <footer>
        <div className="wrap">
          <div className="credits">
            <p>
              Runespike is made by <a href="https://alexplatret.com">Alex Platret</a> and based on <a href={NEXIS}>NexisOverlay</a> by the Nexis Overlay contributors. Both apps are under the <a href={`${REPO}/blob/main/LICENSE`}>MIT license</a>.
            </p>
            <p>
              Statistics from <a href="https://op.gg">OP.GG</a> and <a href="https://hexmayhem.com">HexMayhem</a>, game data from Riot’s Data Dragon and <a href="https://communitydragon.org">CommunityDragon</a>, voice generated with <a href="https://huggingface.co/hexgrad/Kokoro-82M">Kokoro</a>.
            </p>
          </div>
          <nav aria-label="More">
            <a href={REPO}>Source on GitHub</a>
            <a href={`${REPO}/issues`}>Report a problem</a>
            {APPS.map(([name, url]) => (
              <a key={name} href={url}>
                {name}
              </a>
            ))}
          </nav>
          <p className="riot">
            Runespike isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc. Runespike was created under Riot Games’ “Legal Jibber Jabber” policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
          </p>
        </div>
      </footer>
    </div>
  );
}
