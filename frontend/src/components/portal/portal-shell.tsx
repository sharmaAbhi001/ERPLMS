import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Globe, LogOut, Moon, School, Search, Sun, type LucideIcon } from "lucide-react";
import { CommandPalette } from "@/components/command-palette";
import { NotificationInbox } from "@/components/notification-inbox";
import { useTheme } from "@/components/theme-provider";
import { ThemeRadioItems } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export type PortalMenuItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Only this exact address counts as open; otherwise pages below it do too. */
  exact?: boolean;
  /** Other addresses that belong to this item. */
  also?: string[];
};
export type PortalMenuGroup = { label?: string; items: PortalMenuItem[] };

function isOpen(pathname: string, item: PortalMenuItem) {
  const within = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  return (item.exact ? pathname === item.to : within(item.to)) || Boolean(item.also?.some(within));
}

/**
 * The frame around a portal: menu, header and the rounded page area. It knows nothing
 * about a role; each portal passes its own menu, controls and theme name.
 */
export function PortalShell({
  theme,
  brand,
  subtitle,
  menu,
  controls,
  linkTo = (path) => path,
  children,
}: {
  /** Matches a [data-portal] block in src/styles. */
  theme: string;
  brand: string;
  subtitle: string;
  menu: PortalMenuGroup[];
  controls?: ReactNode;
  linkTo?: (path: string) => string;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const [search, setSearch] = useState(false);
  const page = useRef<HTMLElement>(null);
  const strip = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.portal = theme;
    return () => {
      delete document.documentElement.dataset.portal;
    };
  }, [theme]);

  useEffect(() => {
    page.current?.scrollTo(0, 0);
    strip.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const items = menu.flatMap((g) => g.items);
  const menuLink = (item: PortalMenuItem, className: string) => {
    const open = isOpen(pathname, item);
    return (
      <Link
        key={item.to}
        to={linkTo(item.to)}
        aria-current={open ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-[8px] text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-frame-active-text",
          open ? "bg-frame-active text-frame-active-text" : "text-frame-text hover:bg-frame-control",
          className,
        )}
      >
        <item.icon className="size-[18px] shrink-0" strokeWidth={1.75} />
        {item.label}
      </Link>
    );
  };

  const brandBlock = (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-frame-logo text-frame-logo-text">
        <School className="size-5" strokeWidth={2} />
      </span>
      <div className="min-w-0">
        <p className="line-clamp-2 text-sm leading-5 font-semibold text-frame-control-text">{brand}</p>
        <p className="truncate text-xs leading-4 text-frame-label">{subtitle}</p>
      </div>
    </div>
  );

  return (
    <div className="portal-frame flex h-svh overflow-hidden">
      <a href="#page" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-[8px] focus:bg-frame-logo focus:px-4 focus:py-2 focus:text-frame-logo-text">
        Skip to page
      </a>
      <aside className="hidden w-[236px] shrink-0 flex-col lg:flex">
        <div className="flex h-[72px] shrink-0 items-center px-4">{brandBlock}</div>
        <nav aria-label="Main menu" className="flex-1 overflow-y-auto px-3 pt-2 pb-6">
          {menu.map((group, i) => (
            <div key={group.label ?? i} className={i ? "mt-6" : undefined}>
              {group.label ? <p className="px-3 pb-2 text-xs font-medium text-frame-label">{group.label}</p> : null}
              <div className="grid gap-1">{group.items.map((item) => menuLink(item, "h-10 px-3"))}</div>
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 lg:h-[72px] lg:flex-nowrap lg:py-0 lg:pr-4 lg:pl-0">
          <div className="min-w-0 flex-1 lg:hidden">{brandBlock}</div>
          <div className="order-last flex w-full min-w-0 gap-2 lg:order-none lg:w-auto">{controls}</div>
          <div className="flex shrink-0 items-center gap-1 lg:ml-auto">
            <Button variant="ghost" size="icon" className="hidden sm:inline-flex" aria-label="Find a page" onClick={() => setSearch(true)}>
              <Search />
            </Button>
            <NotificationInbox />
            <LanguageButton />
            <DarkModeButton />
            <AccountMenu />
          </div>
        </header>

        <nav ref={strip} aria-label="Main menu" className="flex shrink-0 [scrollbar-width:none] gap-1 overflow-x-auto px-3 pb-3 lg:hidden [&::-webkit-scrollbar]:hidden">
          {items.map((item) => menuLink(item, "h-10 shrink-0 gap-2 px-3"))}
        </nav>

        <main
          id="page"
          ref={page}
          tabIndex={-1}
          className="min-h-0 flex-1 overflow-y-auto rounded-t-[20px] bg-background text-foreground outline-none [--accent-foreground:var(--foreground)] [--accent:var(--muted)] [--ring:var(--primary)] lg:mr-3 lg:mb-3 lg:rounded-[20px]"
        >
          <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-7">{children}</div>
        </main>
      </div>

      <CommandPalette
        open={search}
        onOpenChange={setSearch}
        items={items.map((i) => ({ to: linkTo(i.to), label: i.label, icon: i.icon }))}
      />
    </div>
  );
}

/** A labelled dropdown in the black header. */
export function HeaderSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  className?: string;
}) {
  return (
    <label className={cn("flex h-11 min-w-0 items-center gap-2 rounded-[8px] border border-frame-control-border bg-frame-control pl-3 text-sm text-frame-control-text focus-within:ring-2 focus-within:ring-frame-active-text", className)}>
      <span className="shrink-0 text-frame-label">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-full min-w-0 flex-1 cursor-pointer truncate rounded-[8px] bg-frame-control pr-2 font-medium outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function DarkModeButton() {
  const { resolved, setTheme } = useTheme();
  const { t } = useTranslation();
  const dark = resolved === "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => {
        void setTheme(dark ? "light" : "dark").catch(() => toast.add({ title: t("theme.saveError"), type: "error" }));
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

function LanguageButton() {
  const { i18n, t } = useTranslation();
  const hindi = i18n.language.startsWith("hi");
  return (
    <Button
      variant="ghost"
      size="icon"
      className="hidden sm:inline-flex"
      aria-label={t("app.language")}
      title={hindi ? "English" : "हिन्दी"}
      onClick={() => void i18n.changeLanguage(hindi ? "en" : "hi")}
    >
      <Globe />
    </Button>
  );
}

function AccountMenu() {
  const { user, logout } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const name = user?.profile ? `${user.profile.firstName} ${user.profile.lastName}`.trim() : (user?.emailId ?? "");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />} aria-label={`Account: ${name}`}>
        <span className="flex size-8 items-center justify-center rounded-full border border-frame-control-border bg-frame-control text-xs font-semibold text-frame-control-text">
          {initials(name)}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <p className="truncate text-sm text-foreground">{name}</p>
            <p className="truncate text-xs font-normal">{user?.emailId}</p>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Sun />
            {t("theme.toggle")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-40">
            <ThemeRadioItems />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={async () => {
            await logout();
            navigate("/login");
          }}
        >
          <LogOut />
          {t("app.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
