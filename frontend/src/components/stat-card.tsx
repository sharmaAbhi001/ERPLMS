import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type StatTone = "primary" | "success" | "warning" | "info" | "danger" | "neutral";

const TONE: Record<StatTone, string> = {
  primary: "bg-primary/10 text-primary",
  success: "bg-success-soft text-success-foreground",
  warning: "bg-warning-soft text-warning-foreground",
  info: "bg-info-soft text-info-foreground",
  danger: "bg-destructive-soft text-destructive",
  neutral: "bg-muted text-muted-foreground",
};

export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "primary",
  loading,
  className,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  /** Small line under the value, e.g. "across 4 schools". */
  hint?: string;
  tone?: StatTone;
  loading?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-4 rounded-xl border border-border bg-card p-4 shadow-xs",
        className,
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-lg",
          TONE[tone],
        )}
      >
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
        {loading ? (
          <>
            <Skeleton className="mt-1.5 h-7 w-24" />
            {hint !== undefined ? <Skeleton className="mt-1.5 h-3 w-20" /> : null}
          </>
        ) : (
          <>
            <p className="mt-0.5 truncate text-2xl font-semibold tabular-nums tracking-tight">
              {value}
            </p>
            {hint ? <p className="truncate text-xs text-muted-foreground">{hint}</p> : null}
          </>
        )}
      </div>
    </div>
  );
}
