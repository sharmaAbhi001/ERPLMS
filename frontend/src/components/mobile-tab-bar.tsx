import { NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LayoutDashboard, Menu } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import type { ShellNavItem } from "@/components/app-shell";
import { cn } from "@/lib/utils";

function isActive(pathname: string, to: string, end?: boolean) {
  if (end) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * Phone-sized primary navigation.
 *
 * The sidebar is still the full map, but reaching it costs a tap on the hamburger and
 * a scan of every group -- too much for the two or three places a parent actually
 * visits. This pins those to the bottom of the viewport, thumb-height, and leaves
 * "More" as the way into the rest.
 */
export function MobileTabBar({ items }: { items: ShellNavItem[] }) {
  const location = useLocation();
  const { setOpenMobile } = useSidebar();
  const { t } = useTranslation();

  if (!items.length) return null;

  return (
    <nav
      aria-label={t("app.primaryNav", { defaultValue: "Primary" })}
      className="sticky bottom-0 z-30 flex shrink-0 items-stretch border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm supports-backdrop-filter:bg-background/85 md:hidden print:hidden"
    >
      {items.slice(0, 4).map((item) => {
        const Icon = item.icon ?? LayoutDashboard;
        const active = isActive(location.pathname, item.to, item.end);
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={() =>
              cn(
                "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors",
                active ? "text-primary" : "text-muted-foreground active:bg-muted/60",
              )
            }
            onClick={(e) => {
              if (e.detail > 0) e.currentTarget.blur();
            }}
          >
            <span
              className={cn(
                "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                active && "bg-primary/12",
              )}
            >
              <Icon className="size-[18px]" strokeWidth={active ? 2 : 1.75} />
            </span>
            <span className="max-w-full truncate">{item.label}</span>
          </NavLink>
        );
      })}
      <button
        type="button"
        onClick={() => setOpenMobile(true)}
        className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors active:bg-muted/60"
      >
        <span className="flex h-7 w-12 items-center justify-center rounded-full">
          <Menu className="size-[18px]" strokeWidth={1.75} />
        </span>
        <span>{t("app.more", { defaultValue: "More" })}</span>
      </button>
    </nav>
  );
}
