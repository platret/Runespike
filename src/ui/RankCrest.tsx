import { ClientArt } from "./ClientArt";

const TIERS: Record<string, { color: string; wings: number; crown?: boolean; zoom: number; shift: number }> = {
  iron: { color: "#8a7f78", wings: 0, zoom: 1.9, shift: -9.5 },
  bronze: { color: "#b9774f", wings: 1, zoom: 1.6, shift: -5 },
  silver: { color: "#a9bac5", wings: 1, zoom: 1.46, shift: -4 },
  gold: { color: "#e2b75e", wings: 2, zoom: 1.44, shift: 1 },
  platinum: { color: "#4fc4b4", wings: 2, zoom: 1.4, shift: 4 },
  emerald: { color: "#38c978", wings: 2, zoom: 1.28, shift: 3.5 },
  diamond: { color: "#74a9ff", wings: 3, zoom: 1.2, shift: -2 },
  master: { color: "#c27ff2", wings: 3, crown: true, zoom: 1.24, shift: 1 },
  grandmaster: { color: "#f05f5f", wings: 3, crown: true, zoom: 1.2, shift: 1.5 },
  challenger: { color: "#f7dc8a", wings: 3, crown: true, zoom: 1.2, shift: 6.5 },
  unranked: { color: "#66757e", wings: 0, zoom: 1.6, shift: 0 },
};
const SHAPE = 40 / 48;
const WINGS = ["M15 24 5 18l3 7 8 5z", "M14 19 2 10l3 9 9 5z", "M14 14 5 3l0 8 8 7z"];

function DrawnCrest({ tier, size }: { tier: string; size: number }) {
  const { color, wings, crown } = TIERS[tier];
  const feathers = WINGS.slice(0, wings).map((d, i) => <path key={i} d={d} opacity={0.85 - i * 0.18} />);
  return (
    <svg className="rank-crest" width={size} height={size * SHAPE} viewBox="0 0 48 40" fill={color} aria-hidden="true">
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
  const { zoom, shift } = TIERS[known];
  return (
    <ClientArt
      className={`rank-crest is-${known}`}
      path={`rcp-fe-lol-shared-components/global/default/images/${known}.png`}
      size={size}
      height={size * SHAPE}
      style={{ transform: `scale(${zoom}) translateY(${shift}%)` }}
      fallback={<DrawnCrest tier={known} size={size} />}
    />
  );
}
