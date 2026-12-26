export function shortGold(n: number): string {
  const a = Math.abs(Math.round(n));
  return a >= 1000 ? `${(a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : String(a);
}

export function signedGold(n: number): string {
  const r = Math.round(n);
  return r === 0 ? "±0" : `${r > 0 ? "+" : "−"}${shortGold(r)}`;
}
