import { StatusBadge } from "@/components/status-badge";
import { gradeTone } from "@/lib/results";
import { cn } from "@/lib/utils";

export function GradeBadge({
  grade,
  className,
}: {
  grade: string;
  className?: string;
}) {
  return (
    <StatusBadge
      tone={gradeTone(grade)}
      icon={false}
      className={cn("px-2 font-semibold tabular-nums", className)}
    >
      {grade}
    </StatusBadge>
  );
}
