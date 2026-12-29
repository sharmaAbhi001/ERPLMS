import { NavLink, Outlet } from "react-router-dom"
import { domains } from "@/lib/nav"
import { cn } from "@/lib/utils"
import { Separator } from "@/components/ui/separator"

export function AppLayout() {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="flex w-64 shrink-0 flex-col border-r bg-muted/30">
        <div className="px-5 py-6">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            School platform
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">ERPLMS</h1>
        </div>
        <Separator />
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
          {domains.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) =>
                cn(
                  "block rounded-md px-3 py-2 text-sm transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="flex-1 overflow-y-auto p-8">
        <Outlet />
      </main>
    </div>
  )
}
