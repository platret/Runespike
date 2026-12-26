import { GEM, GEM_SMALL, RING, RING_SMALL, WORD, WORD_SPIKE, WORD_VIEW, type Facet } from "./logoPaths";

const facets = (list: readonly Facet[]) => list.map(([d, color], i) => <path key={i} d={d} fill={color} stroke={color} strokeWidth={0.5} strokeLinejoin="round" />);

export function LogoMark({ size = 26 }: { size?: number }) {
  const small = size <= 32;
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden="true" className="logo-mark">
      <g className="logo-ring">{facets(small ? RING_SMALL : RING)}</g>
      <g className="logo-gem">{facets(small ? GEM_SMALL : GEM)}</g>
    </svg>
  );
}

export function LogoWord({ height = 20 }: { height?: number }) {
  return (
    <svg height={height} viewBox={WORD_VIEW} role="img" aria-label="Runespike" className="logo-word">
      <path d={WORD} fill="currentColor" />
      {facets(WORD_SPIKE)}
    </svg>
  );
}
