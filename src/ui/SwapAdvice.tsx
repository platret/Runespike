import type { GameModeKind } from "../engine/mode";
import { signedPct, type PickSource } from "../engine/pickOptions";
import { t, tf } from "../i18n";
import { rateName } from "./arenaText";
import { Icon } from "./icons";
import "./swap-advice.css";

export interface SwapUpgrade {
  name: string;
  source: PickSource;
  delta: number;
}

const HOW: Partial<Record<PickSource, string>> = { team: "Ask {name}'s player to trade", bench: "Grab {name} from the bench" };

export function SwapAdvice({ mode, me, upgrade }: { mode: GameModeKind; me: string; upgrade?: SwapUpgrade }) {
  return (
    <div className="draft-advice">
      <Icon name={upgrade ? "swap" : "check"} size={16} />
      {upgrade ? (
        <p>
          <strong>{tf(HOW[upgrade.source] ?? "Consider {name}", { name: upgrade.name })}.</strong> {tf("{delta} {rate} over {name}.", { delta: signedPct(upgrade.delta), rate: t(rateName(mode)).toLowerCase(), name: me })}
        </p>
      ) : (
        <p>
          <strong>{tf("Keep {name}.", { name: me })}</strong> {t(mode === "sr" ? "It's among the strongest picks for this role." : "Nothing available is clearly better.")}
        </p>
      )}
    </div>
  );
}
