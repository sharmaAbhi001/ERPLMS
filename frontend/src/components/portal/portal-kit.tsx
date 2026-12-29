import { useSay } from "@/lib/words";
import { Children, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Building blocks shared by every page of a portal. Colours come from the portal theme. */

export function PageTitle({ title, summary, action }: { title: string; summary?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[26px] leading-8 font-bold tracking-tight text-balance">{title}</h1>
        {summary ? <div className="mt-1 text-sm text-muted-foreground">{summary}</div> : null}
      </div>
      {action}
    </div>
  );
}

export function PortalButton({ main = false, className, ...props }: ComponentProps<typeof Button> & { main?: boolean }) {
  return (
    <Button
      className={cn(
        "h-11 rounded-[8px] px-4",
        !main &&
          "border-control-border bg-control text-foreground shadow-none hover:bg-muted dark:border-control-border dark:bg-control dark:hover:bg-muted",
        className,
      )}
      variant={main ? "default" : "outline"}
      {...props}
    />
  );
}

/** Number cards: at most four in a row. The first one is the page's most important number. */
export function NumberCards({ children }: { children: ReactNode }) {
  const three = Children.count(children) === 3;
  return <section aria-label="Key numbers" className={cn("grid gap-4", three ? "sm:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-4")}>{children}</section>;
}

export function NumberCard({ label, value, note, lead = false }: { label: string; value: string; note: string; lead?: boolean }) {
  return (
    <div className={cn("flex flex-col rounded-[12px] border p-5", lead ? "border-lead bg-lead" : "bg-card")}>
      <p className={cn("text-sm font-medium", lead ? "text-lead-text" : "text-muted-foreground")}>{label}</p>
      <p className={cn("mt-2 text-[28px] leading-9 font-bold tracking-tight tabular-nums", lead && "text-lead-number")}>{value}</p>
      <p className={cn("mt-1 text-[13px] leading-5", lead ? "text-lead-text" : "text-muted-foreground")}>{note}</p>
    </div>
  );
}

export function SectionCard({ title, note, children, className }: { title: string; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col overflow-hidden rounded-[12px] border bg-card", className)}>
      <div className="px-5 pt-5 pb-4">
        <h2 className="text-base leading-6 font-semibold">{title}</h2>
        {note ? <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

const PILL = {
  success: "bg-success-soft text-success-foreground",
  warning: "bg-warning-soft text-warning-foreground",
  danger: "bg-destructive-soft text-destructive",
  neutral: "bg-neutral-soft text-neutral-foreground",
} as const;
export type PillTone = keyof typeof PILL;

export function StatusPill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap", PILL[tone])}>
      {children}
    </span>
  );
}

export function ShareBar({ value }: { value: number }) {
  return (
    <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-chart-2">
      <span className="block h-full rounded-full bg-chart-1" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </span>
  );
}

/** A box that says what is missing, or what failed, and offers the next step. */
export function PageMessage({ title, text, action, alert = false }: { title: string; text: string; action?: ReactNode; alert?: boolean }) {
  return (
    <div role={alert ? "alert" : undefined} className="rounded-[12px] border bg-card px-5 py-12 text-center">
      <p className="text-base font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{text}</p>
      {action ? <div className="mt-5 flex justify-center gap-3">{action}</div> : null}
    </div>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  const w = useSay();
  return (
    <PageMessage
      alert
      title={w("Could not load {{what}}", { what })}
      text={w("Check your internet connection, then try again.")}
      action={<PortalButton main onClick={onRetry}>{w("Try again")}</PortalButton>}
    />
  );
}

export function LoadingBlock({ className }: { className?: string }) {
  return <Skeleton className={cn("rounded-[12px]", className)} />;
}
