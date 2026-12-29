import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import type { PortalChild, PortalContext } from "@/pages/session/session-ctx";

const KEY = "erplms-child";
const saved = () => {
  try {
    return Number(sessionStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
};

/** The child a parent is looking at. It stays chosen from page to page; a student has only themselves. */
export function useChild(portal: PortalContext | undefined): [PortalChild | null, (studentId: number) => void] {
  const children = portal?.children ?? [];
  const [id, setId] = useState(saved);
  const choose = (studentId: number) => {
    setId(studentId);
    try {
      sessionStorage.setItem(KEY, String(studentId));
    } catch {
      // The choice then lasts for this page only.
    }
  };
  return [children.find((c) => c.studentId === id) ?? children[0] ?? null, choose];
}

/** Buttons with each child's name. Nothing is shown when there is only one. */
export function ChildPicker({ list, value, onChange }: { list: PortalChild[]; value: number | null; onChange: (studentId: number) => void }) {
  const { t } = useTranslation();
  if (list.length < 2) return null;
  return (
    <div role="group" aria-label={t("family.chooseChild")} className="flex flex-wrap gap-2">
      {list.map((c) => (
        <button
          key={c.studentId}
          type="button"
          aria-pressed={c.studentId === value}
          onClick={() => onChange(c.studentId)}
          className={cn(
            "h-11 rounded-[8px] border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            c.studentId === value ? "border-primary bg-primary text-primary-foreground" : "border-control-border bg-control text-foreground hover:bg-muted",
          )}
        >
          {c.name.split(" ")[0]}
        </button>
      ))}
    </div>
  );
}
