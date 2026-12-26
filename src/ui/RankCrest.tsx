import { ClientArt } from "./ClientArt";

const TIERS: Record<string, { color: string; wings: number; crown?: boolean }> = {
  iron: { color: "#8a7f78", wings: 0 },
  bronze: { color: "#b9774f", wings: 1 },
  silver: { color: "#a9bac5", wings: 1 },
  gold: { color: "#e2b75e", wings: 2 },
  platinum: { color: "#4fc4b4", wings: 2 },
  emerald: { color: "#38c978", wings: 2 },
  diamond: { color: "#74a9ff", wings: 3 },
  master: { color: "#c27ff2", wings: 3, crown: true },
  grandmaster: { color: "#f05f5f", wings: 3, crown: true },
  challenger: { color: "#f7dc8a", wings: 3, crown: true },
};
const PADDED = ["platinum", "emerald", "diamond"];
const CROP = "#svgView(viewBox(1,3,18,13))";
const NONE = { color: "#66757e", wings: 0, crown: false };
const WINGS = ["M15 24 5 18l3 7 8 5z", "M14 19 2 10l3 9 9 5z", "M14 14 5 3l0 8 8 7z"];

function DrawnCrest({ tier, size }: { tier: string; size: number }) {
  const { color, wings, crown } = TIERS[tier] ?? NONE;
  const feathers = WINGS.slice(0, wings).map((d, i) => <path key={i} d={d} opacity={0.85 - i * 0.18} />);
  return (
    <svg className="rank-crest" width={size} height={(size * 40) / 48} viewBox="0 0 48 40" fill={color} aria-hidden="true">
      {feathers}
      <g transform="matrix(-1 0 0 1 48 0)">{feathers}</g>
      <path d="M24 7l8.5 12L24 37l-8.5-18z" />
      <path d="M24 7v30l-8.5-18z" fill="#fff" opacity={0.28} />
      <path d="M24 13l4.2 6L24 28l-4.2-9z" fill="#07111a" opacity={0.55} />
      {crown && <path d="M24 0l2.5 4L24 6l-2.5-2z" />}
    </svg>
  );
}

export function RankCrest({ tier, size = 44 }: { tier?: string; size?: number }) {
  const known = tier && tier.toLowerCase() in TIERS ? tier.toLowerCase() : "unranked";
  return <ClientArt className="rank-crest" path={`images/ranked-mini-crests/${known}.svg${PADDED.includes(known) ? CROP : ""}`} size={size} fallback={<DrawnCrest tier={known} size={size} />} />;
}
