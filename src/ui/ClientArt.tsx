import { useState, type ReactNode } from "react";

const ROOT = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default";

export function ClientArt({ path, size, className, label, fallback }: { path?: string; size: number; className: string; label?: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState<string>();
  if (!path || failed === path) return fallback;
  return <img className={className} src={`${ROOT}/${path}`} alt={label ?? ""} title={label} width={size} height={size} draggable={false} onError={() => setFailed(path)} />;
}
