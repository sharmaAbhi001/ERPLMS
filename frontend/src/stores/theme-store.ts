import { create } from "zustand";
import { apiPatch, getAccessToken } from "@/lib/api";

export type ThemePreference = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "erplms-theme";

function readStoredTheme(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch {
    // ignore
  }
  return "system";
}

type ThemeState = {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => Promise<void>;
  hydrateFromProfile: (theme: ThemePreference) => void;
};

export const useThemeStore = create<ThemeState>((set) => ({
  theme: readStoredTheme(),
  setTheme: async (theme) => {
    set({ theme });
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
    if (!getAccessToken()) return;
    await apiPatch("/auth/me", { themePreference: theme });
  },
  hydrateFromProfile: (theme) => {
    set({ theme });
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  },
}));
