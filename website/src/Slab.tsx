import { scene } from "./lib/scene";

interface Props {
  name: "panel" | "why" | "counters" | "against" | "deaths";
  width: number;
  height: number;
  alt: string;
  className?: string;
  hidden?: boolean;
}

/** A capture of the app standing on the paper, with the shadow Blender worked out for its size. */
export function Slab({ name, width, height, alt, className = "", hidden }: Props) {
  return (
    <div className={`slab slab-${name} ${className}`} aria-hidden={hidden || undefined}>
      <img className="cast" src={scene(`shadow-${name}.webp`)} alt="" loading="lazy" />
      <img src={`/shots/${name}.webp`} width={width} height={height} alt={alt} loading="lazy" />
    </div>
  );
}
