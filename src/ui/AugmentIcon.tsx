import { useState } from "react";
import type { AugmentRarity } from "../engine/types";
import "./augment-icon.css";

const CDRAGON = "https://raw.communitydragon.org/latest/game/assets/ux";

export function augmentIconFile(name: string): string {
  return `${name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "")}_large.png`;
}

export function augmentIconUrls(name: string): string[] {
  const file = augmentIconFile(name);
  return [`${CDRAGON}/kiwi/augments/icons/${file}`, `${CDRAGON}/cherry/augments/icons/${file}`];
}

export function AugmentIcon({ name, rarity = "silver", size = 22 }: { name: string; rarity?: AugmentRarity; size?: number }) {
  const urls = augmentIconUrls(name);
  const [i, setI] = useState(0);
  if (i >= urls.length)
    return (
      <span className={`aug-icon aug-icon-${rarity}`} style={{ width: size, height: size }} aria-hidden="true">
        <span className="rar-dot" />
      </span>
    );
  return (
    <img
      className={`aug-icon aug-icon-${rarity}`}
      src={urls[i]}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
      onError={() => setI((n) => n + 1)}
    />
  );
}
