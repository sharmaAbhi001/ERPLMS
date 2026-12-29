import { create } from "zustand";

type AnalyticsState = {
  tab: string;
  classId: string;
  setTab: (tab: string) => void;
  setClassId: (classId: string) => void;
};

export const useAnalyticsStore = create<AnalyticsState>((set) => ({
  tab: "overview",
  classId: "",
  setTab: (tab) => set({ tab }),
  setClassId: (classId) => set({ classId }),
}));
