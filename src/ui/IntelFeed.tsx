import { visibleIntel, type IntelEvent, type IntelKind } from "../engine/intel";
import type { StaticData } from "../engine/types";
import { t } from "../i18n";
import { te } from "../i18nText";
import { clock } from "./format";
import { GameIcon } from "./GameIcon";
import { Icon, type IconName } from "./icons";
import { ItemIcon } from "./ItemIcon";
import "./intel-feed.css";

const KIND_ICON: Record<IntelKind, IconName> = {
  "enemy-item": "coin",
  "ally-item": "coin",
  "enemy-level": "spark",
  "enemy-fed": "warning",
  fight: "enemies",
  build: "build",
};

function Glyph({ e, data }: { e: IntelEvent; data: StaticData }) {
  const champion = e.championId ? data.championsById.get(e.championId) : undefined;
  const item = e.itemId ? data.items.get(e.itemId) : undefined;
  return (
    <span className="ifeed-glyph">
      {item ? <ItemIcon item={item} size={32} /> : champion ? <GameIcon src={champion.icon} name={champion.name} size={32} round /> : <Icon name={KIND_ICON[e.kind]} size={16} />}
      {item && champion && e.kind !== "build" && <GameIcon className="ifeed-who" src={champion.icon} name={champion.name} size={18} round />}
    </span>
  );
}

export function IntelFeed({ events, data, max = 30 }: { events: IntelEvent[]; data: StaticData; max?: number }) {
  return (
    <ol className="rows" aria-label={t("Game intel, newest first")}>
      {visibleIntel(events, max).map((e) => (
        <li key={e.id} className="row">
          <time className="ifeed-time tnum">{clock(e.at)}</time>
          <Glyph e={e} data={data} />
          <span className="row-main">
            <span className="ifeed-title">{te(e.title)}</span>
            {e.detail && <span className="row-note">{te(e.detail)}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
