import { useState, type CSSProperties, type ReactNode } from "react";

const ROOT = "https://raw.communitydragon.org/latest/plugins";

interface Props {
  path?: string;
  size: number;
  height?: number;
  className: string;
  label?: string;
  style?: CSSProperties;
  fallback: ReactNode;
}

export function ClientArt({ path, size, height = size, className, label, style, fallback }: Props) {
  const [failed, setFailed] = useState<string>();
  if (!path || failed === path) return fallback;
  return <img className={className} src={`${ROOT}/${path}`} alt={label ?? ""} title={label} width={size} height={height} style={style} draggable={false} onError={() => setFailed(path)} />;
}
