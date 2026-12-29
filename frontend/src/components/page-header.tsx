import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AppBreadcrumb, type AppCrumb } from "@/components/app-breadcrumb";
import { cn } from "@/lib/utils";

/** App page title bar; actions should be shadcn Button (or Link+Button). */
export function PageHeader({
  title,
  description,
  actions,
  icon: Icon,
  crumbs,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  icon?: LucideIcon;
  crumbs?: AppCrumb[];
}) {
  return (
    <div
      className={cn(
        // Parents that space children with `gap-*` handle the spacing themselves.
        // (`space-y-*` is margin-based in Tailwind v4, so the header keeps its own margin there.)
        "mb-6 flex flex-wrap items-center justify-between gap-4",
        "[[class*='gap-']>&]:mb-0",
      )}
    >
      <div className="min-w-0">
        {crumbs?.length ? (
          <div className="mb-2">
            <AppBreadcrumb crumbs={crumbs} />
          </div>
        ) : null}
        <div className="flex min-w-0 items-center gap-3">
          {Icon ? (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Icon className="size-5" strokeWidth={1.75} />
            </span>
          ) : null}
          <div className="min-w-0">
            <h1 className="truncate font-heading text-xl font-semibold tracking-tight md:text-2xl">
              {title}
            </h1>
            {description ? (
              <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Section title inside a page (e.g. "Campuses", "Outstanding fees"). */
export function SectionHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-end justify-between gap-2", className)}>
      <div className="min-w-0">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}
