import type { BuildingId, ObjectiveId } from "../engine/objectives";

const DRAGON = "M2.6 3.2C6 4 8.3 5.4 9.6 7.5a7.6 7.6 0 0 1 4.8 0c1.3-2.1 3.6-3.5 7-4.3-1.7 2.2-2.7 4.4-3 6.7l1.5 3-2.6 1.4-1.6 4.9L12 21.4l-3.7-2.2-1.6-4.9-2.6-1.4 1.5-3c-.3-2.3-1.3-4.5-3-6.7zM8 11.4l.7 2.1 2.3.4zm8 0-3 2.5 2.3-.4z";
const PATHS: Record<ObjectiveId | BuildingId, string> = {
  dragon: DRAGON,
  elder: `${DRAGON}M12 1.2l1.7 2.4L12 6 10.3 3.6z`,
  baron: "M12 1.8l2.3 4L19.2 3l-1 5L22.6 10.2l-4 2.7.3 3.9-3.7-.7L12 22.2l-3.2-6.1-3.7.7.3-3.9-4-2.7 4.4-2.2-1-5 4.9 2.8zM8.2 9.3a1.5 1.5 0 1 0 .010 0zm7.6 0a1.5 1.5 0 1 0 .010 0zM12 6.7a1.4 1.4 0 1 0 .010 0z",
  herald: "M12 2.6c5 2 9 5.7 9.6 10.2-2.2 4.5-5.5 7.3-9.6 8.6-4.1-1.3-7.4-4.1-9.6-8.6C3 8.3 7 4.6 12 2.6zm0 5.2a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2zm0 2.6c1 .7 1.4 3.3 0 4.2-1.4-.9-1-3.5 0-4.2z",
  grubs: "M7 9.5c2.7 0 4.4 2.2 4.4 5.3S9.5 20.5 7 20.5s-4.4-2.6-4.4-5.7S4.3 9.5 7 9.5zm10 0c2.7 0 4.4 2.2 4.4 5.3s-1.9 5.7-4.4 5.7-4.4-2.6-4.4-5.7 1.7-5.3 4.4-5.3zM12 2.5c2 0 3.3 1.5 3.3 3.4S14 9.4 12 9.4 8.7 7.8 8.7 5.9 10 2.5 12 2.5z",
  inhibitor: "M12 1.8l5 7.7-5 7.7-5-7.7zM4.5 18.2h15L17.3 22H6.7z",
  nexusTower: "M5.5 2h3v2.2h2V2h3v2.2h2V2h3v6.2l-2.3 2V18h2.3v4h-13v-4h2.3v-7.8l-2.3-2zM10.6 11.4V15h2.8v-3.600a1.400 1.400 0 0 0-2.800 0z",
};

export function ObjectiveIcon({ id, className = "" }: { id: keyof typeof PATHS; className?: string }) {
  return (
    <svg className={`obj-icon is-${id} ${className}`} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
      <path d={PATHS[id]} />
    </svg>
  );
}
