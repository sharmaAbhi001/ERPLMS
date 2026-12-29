import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ChevronRight,
  Globe,
  LayoutDashboard,
  Lock,
  LogOut,
  MonitorSmartphone,
  School,
  Search,
  Sun,
  type LucideIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Kbd } from "@/components/ui/kbd";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/lib/auth";
import { CommandPalette } from "@/components/command-palette";
import { DevicesDialog } from "@/components/devices-dialog";
import { UnsentBar, useSignOut } from "@/components/unsent";
import { NotificationInbox } from "@/components/notification-inbox";
import { ThemeRadioItems, ThemeToggle } from "@/components/theme-toggle";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { roleName } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { NAV_GROUP_ORDER, type NavGroup } from "@/lib/modules";
import { SkipLink } from "@/components/route-a11y";
import { MobileTabBar } from "@/components/mobile-tab-bar";

export type ShellNavItem = {
  to: string;
  label: string;
  end?: boolean;
  locked?: boolean;
  icon?: LucideIcon;
  group?: NavGroup;
  children?: ShellNavItem[];
};

function pathIsActive(pathname: string, to: string, end?: boolean) {
  if (end) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

function flattenNav(items: ShellNavItem[]): ShellNavItem[] {
  return items.flatMap((item) =>
    item.children?.length ? flattenNav(item.children) : [item],
  );
}

function userInitials(email?: string, first?: string, last?: string) {
  if (first && last) return `${first[0]}${last[0]}`.toUpperCase();
  if (first) return first.slice(0, 2).toUpperCase();
  return (email?.[0] ?? "U").toUpperCase();
}

function groupedNav(items: ShellNavItem[]): { key: string; items: ShellNavItem[] }[] {
  const hasGroups = items.some((item) => item.group);
  if (!hasGroups) return [{ key: "menu", items }];
  const map = new Map<string, ShellNavItem[]>();
  for (const item of items) {
    const key = item.group ?? "menu";
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  const ordered: { key: string; items: ShellNavItem[] }[] = NAV_GROUP_ORDER.filter((key) =>
    map.has(key),
  ).map((key) => ({
    key,
    items: map.get(key)!,
  }));
  if (map.has("menu")) ordered.push({ key: "menu", items: map.get("menu")! });
  return ordered;
}

function navLinkRender(target: ShellNavItem) {
  return (
    <NavLink
      to={target.to}
      end={target.end}
      // Function className avoids RR's default `.active` class (conflicts with shadcn `data-active`).
      className={() => cn(target.locked && "opacity-60")}
      onClick={(e) => {
        // Pointer activation: drop focus so the gold focus ring does not look like a second "selected" item.
        if (e.detail > 0) e.currentTarget.blur();
      }}
    />
  );
}

function ShellNavRow({ item }: { item: ShellNavItem }) {
  const location = useLocation();
  const { state, isMobile } = useSidebar();
  const Icon = item.icon ?? LayoutDashboard;
  const childActive = Boolean(
    item.children?.some((child) => pathIsActive(location.pathname, child.to, child.end)),
  );
  const [open, setOpen] = useState(childActive);
  // shadcn: tooltips only when the icon rail is visible — avoids TooltipTrigger focus chrome while expanded.
  const tip = state === "collapsed" && !isMobile ? item.label : undefined;

  useEffect(() => {
    if (childActive) setOpen(true);
  }, [childActive]);

  if (!item.children?.length || state === "collapsed") {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          isActive={pathIsActive(location.pathname, item.to, item.end) || childActive}
          tooltip={tip}
          render={navLinkRender(item)}
        >
          <Icon />
          <span className="truncate">{item.label}</span>
          {item.locked ? <Lock className="ml-auto size-3.5 opacity-80" /> : null}
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <Collapsible className="group/collapsible" open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger
          render={
            <SidebarMenuButton
              isActive={childActive}
              tooltip={tip}
              className={cn("w-full", item.locked && "opacity-60")}
            />
          }
        >
          <Icon />
          <span className="truncate">{item.label}</span>
          {item.locked ? <Lock className="size-3.5 opacity-80" /> : null}
          <ChevronRight className="ml-auto size-4 transition-transform group-data-[open]/collapsible:rotate-90" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {item.children.map((child) => {
              const ChildIcon = child.icon;
              return (
                <SidebarMenuSubItem key={child.to}>
                  <SidebarMenuSubButton
                    isActive={pathIsActive(location.pathname, child.to, child.end)}
                    render={navLinkRender(child)}
                  >
                    {ChildIcon ? <ChildIcon /> : null}
                    <span className="truncate">{child.label}</span>
                    {child.locked ? <Lock className="ml-auto size-3.5 opacity-80" /> : null}
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </Collapsible>
    </SidebarMenuItem>
  );
}

export function AppShell({
  brand,
  subtitle,
  nav,
  mobileNav,
  extraHeader,
  children,
}: {
  brand: string;
  subtitle?: string;
  nav: ShellNavItem[];
  /** Phone tab bar destinations. Defaults to the first few top-level nav items. */
  mobileNav?: ShellNavItem[];
  extraHeader?: ReactNode;
  children: ReactNode;
}) {
  const { user } = useAuth();
  const { signOut, dialog: signOutDialog } = useSignOut();
  const { i18n, t } = useTranslation();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const groups = useMemo(() => groupedNav(nav), [nav]);
  const tabs = useMemo(
    () => (mobileNav?.length ? mobileNav : flattenNav(nav).filter((item) => !item.locked)),
    [mobileNav, nav],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const initials = userInitials(
    user?.emailId,
    user?.profile?.firstName,
    user?.profile?.lastName,
  );
  const roleLabel = user?.isSuperAdmin
    ? "Super Admin"
    : roleName(user?.roleCodes?.[0]);

  return (
    <SidebarProvider className="h-svh overflow-hidden">
      <SkipLink />
      <Sidebar collapsible="icon" className="border-sidebar-border">
        <SidebarHeader className="px-3 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-frame-logo text-frame-logo-text">
              <School className="size-4" strokeWidth={2} />
            </span>
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="truncate text-sm font-semibold tracking-tight">{brand}</p>
              {subtitle ? (
                <p className="truncate text-xs text-sidebar-foreground/60">{subtitle}</p>
              ) : null}
            </div>
          </div>
        </SidebarHeader>
        <SidebarContent role="navigation" aria-label={t("app.primaryNav")}>
          {groups.map((group) => (
            <SidebarGroup key={group.key}>
              <SidebarGroupLabel>
                {t(`nav.groups.${group.key}`, { defaultValue: t("nav.menu") })}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => (
                    <ShellNavRow key={item.to + item.label} item={item} />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" className="pointer-events-none">
                <Avatar size="sm">
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
                <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-medium">
                    {user?.profile?.firstName
                      ? `${user.profile.firstName} ${user.profile.lastName ?? ""}`.trim()
                      : user?.emailId}
                  </span>
                  <span className="truncate text-xs text-sidebar-foreground/70">{roleLabel}</span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="portal-frame min-h-0 overflow-hidden">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 px-3 md:px-4">
          <SidebarTrigger />
          <Button
            type="button"
            variant="outline"
            onClick={() => setCmdOpen(true)}
            className="hidden h-8 w-full max-w-md justify-start gap-2 border-frame-control-border bg-frame-control px-3 text-frame-label md:flex dark:border-frame-control-border dark:bg-frame-control"
          >
            <Search className="size-4 shrink-0" />
            <span className="flex-1 truncate text-left font-normal">{t("app.search")}</span>
            <Kbd>Ctrl K</Kbd>
          </Button>
          <Tooltip>
            <TooltipTrigger
              render={<Button variant="ghost" size="icon" className="md:hidden" />}
              onClick={() => setCmdOpen(true)}
              aria-label={t("app.search")}
            >
              <Search />
            </TooltipTrigger>
            <TooltipContent>{t("app.search")}</TooltipContent>
          </Tooltip>
          {extraHeader}
          <div className="ml-auto flex items-center gap-0.5">
            <NotificationInbox />
            <ThemeToggle />
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="ghost" size="icon" />}
                aria-label={t("app.language")}
                onClick={() => void i18n.changeLanguage(i18n.language.startsWith("hi") ? "en" : "hi")}
              >
                <Globe />
              </TooltipTrigger>
              <TooltipContent>
                {i18n.language.startsWith("hi") ? "English" : "हिन्दी"}
              </TooltipContent>
            </Tooltip>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />} aria-label={t("app.account")}>
                <Avatar size="sm">
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <p className="truncate text-sm text-foreground">{user?.emailId}</p>
                    <p className="truncate text-xs font-normal">{roleLabel}</p>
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
                <DropdownMenuItem onClick={() => setDevicesOpen(true)}>
                  <MonitorSmartphone />
                  {t("app.devices")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={signOut}
                >
                  <LogOut />
                  {t("app.logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {signOutDialog}
            {devicesOpen ? <DevicesDialog onClose={() => setDevicesOpen(false)} /> : null}
          </div>
        </header>
        <main id="page" tabIndex={0} className="portal-page min-h-0 flex-1 outline-none overflow-auto rounded-t-[20px] px-4 py-5 pb-8 md:mr-3 md:mb-3 md:rounded-[20px] md:px-7 md:py-6">
          <div className="mx-auto w-full max-w-screen-2xl"><UnsentBar />{children}</div>
        </main>
        <MobileTabBar items={tabs} />
      </SidebarInset>
      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} items={flattenNav(nav)} />
    </SidebarProvider>
  );
}
