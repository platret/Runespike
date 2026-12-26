import { t } from "../i18n";
import { Skeleton } from "./controls";

export function RowsSkeleton({ rows }: { rows: number }) {
  return (
    <ul className="panel card-flush rows" role="status" aria-label={t("Loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="skel-row skel-match">
          <Skeleton w={40} h={40} round />
          <span className="skel-lines">
            <Skeleton w={`${34 - ((i * 7) % 15)}%`} h={12} />
            <Skeleton w={`${22 + ((i * 5) % 12)}%`} h={10} />
          </span>
          <Skeleton w={132} h={24} />
        </li>
      ))}
    </ul>
  );
}

export function PageSkeleton({ label = t("Loading") }: { label?: string }) {
  return (
    <div className="view skel-page" role="status" aria-label={label}>
      <header className="skel-row">
        <Skeleton w={72} h={72} round />
        <span className="skel-lines">
          <Skeleton w={260} h={24} />
          <Skeleton w={170} h={12} />
        </span>
      </header>
      <div className="skel-tiles">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} h={84} />
        ))}
      </div>
      <RowsSkeleton rows={6} />
    </div>
  );
}
