import { MARK_VIEW, RUNE, SPIKE, WORD, WORD_VIEW } from "./logoPaths";

export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox={MARK_VIEW} aria-hidden="true" className="logo-mark">
      <path d={RUNE} className="logo-rune" />
      <path d={SPIKE} className="logo-spike" />
    </svg>
  );
}

export function LogoWord({ height = 20 }: { height?: number }) {
  return (
    <svg height={height} viewBox={WORD_VIEW} role="img" aria-label="Runespike" className="logo-word">
      <path d={WORD} fill="currentColor" />
    </svg>
  );
}
