import { useApp } from "../app/store";
import type { Account } from "../engine/account";
import { t } from "../i18n";
import { GameIcon } from "./GameIcon";
import { Icon } from "./icons";

export interface Me {
  name: string;
  tag: string;
  region?: string;
  account: Account | null;
  hidden: boolean;
}

export function useMe(): Me | null {
  const account = useApp((s) => s.account);
  const saved = useApp((s) => s.settings.myRiotId);
  const region = useApp((s) => s.settings.myRegion)?.toUpperCase();
  const hidden = useApp((s) => s.settings.streamerMode);
  const riotId = account?.riotId ?? saved;
  if (!riotId) return null;
  const cut = riotId.lastIndexOf("#");
  return { name: hidden ? t("Name hidden") : riotId.slice(0, cut), tag: hidden ? "" : riotId.slice(cut), region, account, hidden };
}

export function ProfileIcon({ me, size }: { me: Me | null; size: number }) {
  const version = useApp((s) => s.data?.version);
  const icon = me && !me.hidden ? me.account?.icon : undefined;
  if (icon && version) return <GameIcon src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/profileicon/${icon}.png`} name={me!.name} size={size} round className="me-icon" />;
  return (
    <span className="me-icon me-none" style={{ width: size, height: size }} aria-hidden="true">
      <Icon name="user" size={Math.round(size * 0.5)} />
    </span>
  );
}

const CREST = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests";

export function RankCrest({ tier, size }: { tier?: string; size: number }) {
  return <img className="me-crest" src={`${CREST}/${(tier ?? "unranked").toLowerCase()}.svg`} alt="" width={size} height={size} draggable={false} onError={(e) => (e.currentTarget.style.visibility = "hidden")} />;
}
