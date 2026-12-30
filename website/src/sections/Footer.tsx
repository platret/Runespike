import { NEXIS, RELEASES, REPO } from "../links";

export function Footer() {
  return (
    <footer>
      <ol className="steps">
        <li>
          <b>Unpack the zip</b> There’s nothing to install. Keep the folder anywhere you like.
        </li>
        <li>
          <b>Start Runespike.exe</b> It isn’t code-signed, so Windows may stop it. Choose More info, then Run anyway.
        </li>
        <li>
          <b>Set League to Borderless</b> It’s under Settings, Video. Overlays can’t draw over fullscreen.
        </li>
      </ol>
      <div className="small">
        <nav aria-label="More">
          <a href={REPO}>GitHub</a>
          <a href={RELEASES}>All versions</a>
          <a href={`${REPO}/issues`}>Report a problem</a>
          <a href="https://alexplatret.com/apps">More apps</a>
        </nav>
        <p>
          Made by <a href="https://alexplatret.com">Alex Platret</a>, based on <a href={NEXIS}>NexisOverlay</a> by the Nexis Overlay contributors. Both are under the <a href={`${REPO}/blob/main/LICENSE`}>MIT license</a>. Statistics from <a href="https://op.gg">OP.GG</a> and <a href="https://hexmayhem.com">HexMayhem</a>, game data from Data Dragon and <a href="https://communitydragon.org">CommunityDragon</a>. The screens show a <span className="whole">made-up game.</span>
        </p>
        <p>
          Runespike isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc. Runespike was created under Riot Games’ “Legal Jibber Jabber” policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
        </p>
      </div>
    </footer>
  );
}
