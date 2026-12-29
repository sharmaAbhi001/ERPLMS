import { create } from "zustand";

export type FeeReportsTab = "overview" | "overdue" | "payments";

type FeeReportsState = {
  tab: FeeReportsTab;
  classId: string;
  from: string;
  to: string;
  q: string;
  page: number;
  pageSize: number;
  setTab: (tab: FeeReportsTab) => void;
  setClassId: (classId: string) => void;
  setFrom: (from: string) => void;
  setTo: (to: string) => void;
  setQ: (q: string) => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
};

export const useFeeReportsStore = create<FeeReportsState>((set) => ({
  tab: "overview",
  classId: "",
  from: "",
  to: "",
  q: "",
  page: 1,
  pageSize: 20,
  setTab: (tab) => set({ tab }),
  setClassId: (classId) => set({ classId, page: 1 }),
  setFrom: (from) => set({ from, page: 1 }),
  setTo: (to) => set({ to, page: 1 }),
  setQ: (q) => set({ q, page: 1 }),
  setPage: (page) => set({ page }),
  setPageSize: (pageSize) => set({ pageSize, page: 1 }),
}));
