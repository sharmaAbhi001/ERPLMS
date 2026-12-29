import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";
import { GraduationCap } from "lucide-react";
import { AttendanceRegister } from "@/components/attendance-register";
import { ThemeToggle } from "@/components/theme-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import type { SignInBrand } from "@/lib/org-branding";
import { cn } from "@/lib/utils";

/** Names the other language in its own words, so it can be found by someone who cannot read this one. */
function LanguageChoice() {
  const { i18n } = useTranslation();
  const other = i18n.language.startsWith("hi") ? { code: "en", name: "English" } : { code: "hi", name: "हिन्दी" };
  return (
    <Button variant="ghost" className="h-11" lang={other.code} onClick={() => void i18n.changeLanguage(other.code)}>
      {other.name}
    </Button>
  );
}

/** Signed-out pages: the attendance register beside (or, on phones, above) a form. */
export function AuthLayout({
  brand,
  animate = false,
  children,
}: {
  brand: SignInBrand;
  /** Mark today's column in on load. Only the sign-in page does this. */
  animate?: boolean;
  children: ReactNode;
}) {
  const { name, accent, loading } = brand;
  const logo = brand.logoUrl ? (
    <img src={brand.logoUrl} alt="" className="size-7 object-contain" />
  ) : (
    <GraduationCap className="size-5" strokeWidth={2} />
  );

  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* Register page inside its cover (desktop) */}
      <aside
        className="relative hidden overflow-hidden bg-panel lg:block"
        style={accent ? { backgroundColor: `color-mix(in srgb, ${accent} 55%, var(--panel))` } : undefined}
      >
        <AttendanceRegister
          animate={animate}
          className="absolute top-8 right-0 bottom-0 left-8 rounded-tl-md"
          heading={
            <div className="flex items-start justify-between gap-6">
              <div className="min-w-0 flex-1">
                <p className="register-print text-sm">School</p>
                {loading ? (
                  <Skeleton className="mt-2 h-10 w-72" />
                ) : (
                  <p
                    className={cn(
                      "font-hand line-clamp-3 border-b border-current/40 pt-1 leading-tight text-balance",
                      name.length > 28 ? "text-3xl" : "text-4xl xl:text-5xl xl:leading-tight",
                    )}
                  >
                    {name}
                  </p>
                )}
              </div>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-panel text-panel-foreground">
                {logo}
              </span>
            </div>
          }
        />
      </aside>

      {/* Form panel */}
      <main className="relative flex min-w-0 flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:invisible">
            <span className="flex size-9 items-center justify-center rounded-lg bg-frame-logo text-frame-logo-text">
              {logo}
            </span>
            {loading ? (
              <Skeleton className="h-5 w-32" />
            ) : (
              <span className="font-semibold tracking-tight">{name}</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <LanguageChoice />
            <ThemeToggle />
          </div>
        </div>

        <AttendanceRegister compact animate={animate} className="-mx-5 mt-5 sm:-mx-10 lg:hidden" />

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>

        <p className="text-center text-xs text-muted-foreground">© {new Date().getFullYear()} ERPLMS</p>
      </main>
    </div>
  );
}
