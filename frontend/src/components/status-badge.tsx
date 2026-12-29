import type { ReactNode } from "react";
import {
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "warning" | "info" | "danger" | "muted";

const TONE_CLASS: Record<StatusTone, string> = {
  success: "border-transparent bg-success-soft text-success-foreground",
  warning: "border-transparent bg-warning-soft text-warning-foreground",
  info: "border-transparent bg-info-soft text-info-foreground",
  danger: "border-transparent bg-destructive-soft text-destructive",
  muted: "border-transparent bg-muted text-muted-foreground",
};

const TONE_ICON: Record<StatusTone, LucideIcon | null> = {
  success: CircleCheck,
  warning: CircleAlert,
  info: Clock,
  danger: CircleX,
  muted: null,
};

export function statusToneClass(tone: StatusTone) {
  return TONE_CLASS[tone];
}

export function studentStatusTone(status: string): StatusTone {
  switch (status) {
    case "ACTIVE":
      return "success";
    case "PROMOTED":
      return "info";
    case "INACTIVE":
    case "TRANSFERRED":
      return "warning";
    case "EXPELLED":
    case "DECEASED":
      return "danger";
    default:
      return "muted";
  }
}

/** Common status words (billing, accounts, health checks) mapped to one tone. */
export function genericStatusTone(status: string): StatusTone {
  switch (status.toUpperCase()) {
    case "PAID":
    case "ACTIVE":
    case "OK":
    case "PUBLISHED":
    case "PRESENT":
      return "success";
    case "PENDING":
    case "PARTIAL":
    case "PARTIALLY_PAID":
    case "TRIAL":
    case "TARDY":
    case "EARLY_OUT":
      return "warning";
    case "OVERDUE":
    case "FAILED":
    case "ERROR":
    case "SUSPENDED":
    case "ABSENT":
    case "EXPIRED":
      return "danger";
    case "LEAVE":
    case "EXCUSED":
      return "info";
    default:
      return "muted";
  }
}

export function feeStatusTone(status: string): StatusTone {
  if (status === "PAID") return "success";
  if (status === "PARTIALLY_PAID" || status === "PARTIAL") return "warning";
  if (status === "PENDING") return "warning";
  if (status === "OVERDUE") return "danger";
  return "muted";
}

export function StatusBadge({
  tone,
  icon: IconProp,
  children,
  className,
}: {
  tone: StatusTone;
  icon?: LucideIcon | false;
  children: ReactNode;
  className?: string;
}) {
  const Icon = IconProp === false ? null : (IconProp ?? TONE_ICON[tone]);
  return (
    <Badge variant="outline" className={cn("font-normal", TONE_CLASS[tone], className)}>
      {Icon ? <Icon data-icon="inline-start" /> : null}
      {children}
    </Badge>
  );
}
