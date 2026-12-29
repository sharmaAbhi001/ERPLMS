/**
 * Shared building blocks for list / form pages inside the school workspace.
 *
 * Pattern for a records page:
 *   <PageHeader actions={<Button onClick={open}>Add X</Button>} />
 *   <TableCard toolbar={<SearchInput/>}> ...table... </TableCard>
 *   <FormDialog> ...fields... </FormDialog>
 */
import { useSay } from "@/lib/words";
import type { FormEvent, ReactNode } from "react";
import { CircleAlert, Search, X, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Containers                                                          */
/* ------------------------------------------------------------------ */

/** Card that holds a table: optional title row, toolbar row, then the table flush to the edges. */
export function TableCard({
  title,
  description,
  actions,
  toolbar,
  footer,
  children,
  className,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("gap-0 py-0", className)}>
      {title || actions ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            {title ? <h2 className="text-base font-semibold tracking-tight">{title}</h2> : null}
            {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {toolbar ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">{toolbar}</div>
      ) : null}
      <div className="overflow-x-auto [&_td:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:first-child]:pl-5 [&_th:last-child]:pr-5">
        {children}
      </div>
      {footer ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-xs text-muted-foreground">
          {footer}
        </div>
      ) : null}
    </Card>
  );
}

/** Titled card section for forms and detail blocks. */
export function SectionCard({
  title,
  description,
  icon: Icon,
  actions,
  children,
  className,
  contentClassName,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={cn("gap-0 py-0", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          {Icon ? (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-4.5" strokeWidth={1.75} />
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight">{title}</h2>
            {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className={cn("p-5", contentClassName)}>{children}</div>
    </Card>
  );
}

/** Wrapper that spaces a page's sections evenly. */
export function PageStack({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-6", className)}>{children}</div>;
}

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

export function SearchInput({
  value,
  onChange,
  placeholder = "Search",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 pr-8 pl-9"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/** Small count pill for toolbars ("24 teachers"). */
export function CountLabel({ count, noun, plural }: { count: number; noun: string; plural?: string }) {
  return (
    <span className="text-sm text-muted-foreground tabular-nums">
      {count.toLocaleString("en-IN")} {count === 1 ? noun : (plural ?? `${noun}s`)}
    </span>
  );
}

export function FormError({ error, className }: { error?: string | null; className?: string }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" className={className}>
      <CircleAlert />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}

/** Dialog with a form: header, scrollable body, sticky footer with Cancel + submit. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  onSubmit,
  submitLabel,
  saving,
  error,
  children,
  size = "md",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  submitLabel: string;
  saving?: boolean;
  error?: string | null;
  children: ReactNode;
  size?: "md" | "lg";
}) {
  const w = useSay();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-h-[90svh] gap-0 overflow-hidden p-0", size === "lg" ? "sm:max-w-2xl" : "sm:max-w-lg")}>
        <form onSubmit={(e) => void onSubmit(e)} className="flex max-h-[90svh] flex-col">
          <DialogHeader className="border-b border-border px-6 py-5">
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <FormError error={error} />
            {children}
          </div>
          <DialogFooter className="m-0 border-t border-border bg-muted/40 px-6 py-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {w("Cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Spinner data-icon="inline-start" /> : null}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Two-column field grid used inside forms and dialogs. */
export function FieldGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid gap-4 sm:grid-cols-2", className)}>{children}</div>;
}

/** Small uppercase heading that splits a long form into parts. */
export function FieldGroupLabel({ children }: { children: ReactNode }) {
  return (
    <p className="pt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase first:pt-0">{children}</p>
  );
}

/* ------------------------------------------------------------------ */
/* Cells                                                               */
/* ------------------------------------------------------------------ */

/** Avatar + name + secondary line, for people tables. */
export function PersonCell({ name, sub, className }: { name: string; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
        {initials(name)}
      </span>
      <div className="min-w-0">
        <p className="truncate font-medium">{name}</p>
        {sub ? <p className="truncate text-xs text-muted-foreground">{sub}</p> : null}
      </div>
    </div>
  );
}

/** Monospace code chip, e.g. class or subject code. */
export function CodeChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Empty + loading                                                     */
/* ------------------------------------------------------------------ */

/** Empty state that sits inside a TableCard. */
export function TableEmpty({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </span>
      <div>
        <p className="font-medium">{title}</p>
        {description ? <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Shimmer rows for a table that is loading. First column gets an avatar when `avatar` is set. */
export function TableSkeleton({
  rows = 6,
  cols = 4,
  avatar = false,
}: {
  rows?: number;
  cols?: number;
  avatar?: boolean;
}) {
  return (
    <Table aria-busy="true">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {Array.from({ length: cols }).map((_, i) => (
            <TableHead key={i}>
              <Skeleton className="h-3 w-16" />
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {Array.from({ length: rows }).map((_, r) => (
          <TableRow key={r} className="hover:bg-transparent">
            {Array.from({ length: cols }).map((__, c) => (
              <TableCell key={c} className="py-3.5">
                {c === 0 && avatar ? (
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-9 rounded-full" />
                    <div className="space-y-1.5">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-40" />
                    </div>
                  </div>
                ) : (
                  <Skeleton className={cn("h-3.5", c === 0 ? "w-36" : c % 2 ? "w-24" : "w-16")} />
                )}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Shimmer placeholder for a grid of cards. */
export function CardGridSkeleton({
  count = 6,
  className = "sm:grid-cols-2 xl:grid-cols-3",
  height = "h-36",
}: {
  count?: number;
  className?: string;
  height?: string;
}) {
  return (
    <div className={cn("grid gap-5", className)} aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i}>
          <div className={cn("space-y-4 px-5", height)}>
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
          </div>
        </Card>
      ))}
    </div>
  );
}

/** Row of shimmering stat tiles. */
export function StatRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-start gap-4 rounded-xl border border-border bg-card p-4">
          <Skeleton className="size-10 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}
