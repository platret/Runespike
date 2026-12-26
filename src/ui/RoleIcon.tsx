import type { ReactNode } from "react";
import { opggPosition } from "../engine/sources/opgg";
import type { TierPosition } from "../engine/sources/tierlists";
import { ClientArt } from "./ClientArt";

const CLIENT_NAME: Record<TierPosition, string> = { top: "top", jungle: "jungle", mid: "middle", adc: "bottom", support: "utility" };

const LANE: Record<Exclude<TierPosition, "jungle" | "support">, string> = {
  top: "M5 19V5h14",
  mid: "M5 19 19 5",
  adc: "M5 19h14V5",
};
const SHAPE = {
  jungle: "M12 21c-1-4-4.5-6-7-7.5C8 13.5 10 14.5 11 16 10.5 11 9 7 6 3.5c4 2 5.5 5 6 8 .5-3 2-6 6-8-3 3.5-4.5 7.5-5 12.5 1-1.5 3-2.5 6-2.5-2.5 1.5-6 3.5-7 7.5z",
  support: "M12 21 8.5 11 2.5 9l4-4L12 8l5.5-3 4 4-6 2zM12 2l2 2.5-2 2-2-2z",
};

function DrawnRole({ role, size, label }: { role?: TierPosition; size: number; label?: string }) {
  const shape = role === "jungle" || role === "support" ? SHAPE[role] : undefined;
  return (
    <svg className="role-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" role={label && "img"} aria-label={label} aria-hidden={!label}>
      {shape ? (
        <path d={shape} fill="currentColor" />
      ) : (
        <>
          <path d="M5 5h14v14H5z" stroke="currentColor" strokeWidth={1.5} opacity={0.35} />
          {role && <path d={LANE[role as keyof typeof LANE]} stroke="currentColor" strokeWidth={3.5} strokeLinejoin="miter" />}
        </>
      )}
    </svg>
  );
}

export function RoleIcon({ role, size = 24, label }: { role?: TierPosition; size?: number; label?: string }) {
  return <ClientArt className="role-icon" path={role && `rcp-fe-lol-static-assets/global/default/svg/position-${CLIENT_NAME[role]}.svg`} size={size} label={label} fallback={<DrawnRole role={role} size={size} label={label} />} />;
}

export function RoleTag({ position, size = 16, label, children }: { position?: string; size?: number; label?: string; children: ReactNode }) {
  const role = opggPosition(position);
  return (
    <span className="role-tag">
      {role && <RoleIcon role={role} size={size} label={label} />}
      {children}
    </span>
  );
}
