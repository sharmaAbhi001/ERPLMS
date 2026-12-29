import { cn } from "@/lib/utils";

const TONE_STROKE: Record<string, string> = {
  success: "stroke-success",
  info: "stroke-chart-1",
  warning: "stroke-warning",
  danger: "stroke-destructive",
  muted: "stroke-muted-foreground",
};

const SIZES = {
  sm: { box: 56, stroke: 5, value: "text-sm", caption: "text-[9px]" },
  md: { box: 76, stroke: 6, value: "text-lg", caption: "text-[10px]" },
  lg: { box: 104, stroke: 8, value: "text-2xl", caption: "text-[11px]" },
} as const;

/**
 * Percentage dial for a term / exam / marksheet.
 *
 * Deliberately an inline SVG rather than a chart library: it renders at any size on a
 * phone, needs no layout measurement, and inherits theme colours through `stroke-*`.
 */
export function ScoreRing({
  percentage,
  tone = "info",
  size = "md",
  caption,
  label,
  className,
}: {
  percentage: number;
  tone?: "success" | "info" | "warning" | "danger" | "muted";
  size?: keyof typeof SIZES;
  caption?: string;
  label?: string;
  className?: string;
}) {
  const dims = SIZES[size];
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (dims.box - dims.stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = dims.box / 2;

  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: dims.box, height: dims.box }}
      role="img"
      aria-label={label ?? `${clamped}%`}
    >
      <svg
        width={dims.box}
        height={dims.box}
        viewBox={`0 0 ${dims.box} ${dims.box}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={dims.stroke}
          className="stroke-border"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={dims.stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clamped / 100) * circumference}
          className={cn(
            TONE_STROKE[tone],
            "transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none",
          )}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className={cn("font-semibold tabular-nums tracking-tight", dims.value)}>
          {Math.round(clamped)}
          <span className="text-[0.6em] font-medium text-muted-foreground">%</span>
        </span>
        {caption ? (
          <span
            className={cn(
              "mt-0.5 max-w-full truncate px-1 font-medium text-muted-foreground uppercase",
              dims.caption,
            )}
          >
            {caption}
          </span>
        ) : null}
      </div>
    </div>
  );
}
