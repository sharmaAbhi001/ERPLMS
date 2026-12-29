import { useEffect, type ReactNode } from "react";
import { ThemeProvider as NextThemesProvider, useTheme as useNextTheme } from "next-themes";
import { useThemeStore, THEME_STORAGE_KEY, type ThemePreference } from "@/stores/theme-store";

export type Theme = ThemePreference;

function ThemeBridge({ children }: { children: ReactNode }) {
  const theme = useThemeStore((s) => s.theme);
  const { setTheme } = useNextTheme();

  useEffect(() => {
    setTheme(theme);
  }, [theme, setTheme]);

  return children;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      storageKey={THEME_STORAGE_KEY}
      enableSystem
      disableTransitionOnChange
    >
      <ThemeBridge>{children}</ThemeBridge>
    </NextThemesProvider>
  );
}

export function useTheme() {
  const { resolvedTheme } = useNextTheme();
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  return {
    theme,
    resolved: (resolvedTheme === "dark" ? "dark" : "light") as "light" | "dark",
    setTheme,
  };
}
