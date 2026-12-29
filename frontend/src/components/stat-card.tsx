import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * One key number: label, number and a line that explains it. The first card in a row is
 * the page's most important number and stands out in black (yellow in dark mode).
 */
export function StatCard({
  label,
  value,
  hint,
  loading,
  className,
}: {
  label: string;
  value: string | number;
  /** Small line under the value, e.g. "across 4 schools". */
  hint?: string;
  loading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("group/stat flex min-w-0 flex-col rounded-[12px] border bg-card p-5 first:border-lead first:bg-lead", className)}>
      <p className="text-sm font-medium text-muted-foreground group-first/stat:text-lead-text">{label}</p>
      {loading ? (
        <>
          <Skeleton className="mt-3 h-7 w-24" />
          {hint !== undefined ? <Skeleton className="mt-2.5 h-3 w-28" /> : null}
        </>
      ) : (
        <>
          <p className="mt-2 text-[28px] leading-9 font-bold tracking-tight break-words tabular-nums group-first/stat:text-lead-number">{value}</p>
          {hint ? <p className="mt-1 text-[13px] leading-5 text-muted-foreground group-first/stat:text-lead-text">{hint}</p> : null}
        </>
      )}
    </div>
  );
}
