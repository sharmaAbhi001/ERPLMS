import { addDays, format, getDay, isSameDay, subDays } from "date-fns";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import "@fontsource/kalam/400.css";
import { cn } from "@/lib/utils";

/** Sample pupils for the sign-in illustration; never real records. */
const PUPILS = [
  "Aditi Kulkarni", "अमन वर्मा", "Bhavya Nair", "चेतन यादव", "Devika Rao", "Farhan Qureshi",
  "गौरी पाटिल", "Harpreet Kaur", "ईशा मिश्रा", "Joel D'Souza", "कबीर अंसारी", "Lakshmi Iyer",
  "Manav Gupta", "नेहा जोशी", "Ojas Deshmukh", "प्रिया सिंह", "Rohan Das", "सना शेख",
  "Tenzin Dolma", "Vikram Reddy", "यश चौहान", "Zoya Khan",
];
/** Ruled but unfilled lines, so tall screens never run out of page. */
const BLANK_ROWS = 14;
const PAST_DAYS = 9;
const FUTURE_DAYS = 24;
const ABSENT_TODAY = new Set([1, 6, 13]);

const isSunday = (d: Date) => getDay(d) === 0;

function markFor(row: number, daysAgo: number) {
  if (daysAgo === 0) return ABSENT_TODAY.has(row) ? "A" : "P";
  return (row * 7 + daysAgo * 5) % 19 === 0 ? "A" : "P";
}

/** Narrow panels drop the oldest days so the marked column always stays in view. */
function visibility(daysAgo: number, compact: boolean) {
  if (compact) return daysAgo > 3 ? "hidden sm:flex" : "flex";
  return daysAgo > 5 ? "hidden xl:flex" : "flex";
}

/**
 * A page of a school attendance register. With `animate`, the latest school day is
 * marked in once on load. Decorative: hidden from assistive technology except for `heading`.
 */
export function AttendanceRegister({
  heading,
  compact = false,
  animate = false,
  className,
}: {
  heading?: ReactNode;
  compact?: boolean;
  animate?: boolean;
  className?: string;
}) {
  const { days, current } = useMemo(() => {
    const today = new Date();
    // No school on Sunday, so the last marked day is Saturday.
    const latest = isSunday(today) ? subDays(today, 1) : today;
    return {
      current: latest,
      days: Array.from({ length: PAST_DAYS + 1 + FUTURE_DAYS }, (_, i) => ({
        date: addDays(latest, i - PAST_DAYS),
        daysAgo: PAST_DAYS - i,
      })),
    };
  }, []);

  const rows = compact ? PUPILS.slice(0, 3) : [...PUPILS, ...Array<string>(BLANK_ROWS).fill("")];

  return (
    <div className={cn("register overflow-hidden", compact && "register-compact", className)}>
      {heading ? (
        <div className="px-6 pt-7 pb-6 xl:px-8">
          {heading}
          <dl aria-hidden className="mt-4 flex gap-8 text-sm">
            <div className="flex items-baseline gap-2">
              <dt className="register-print">Class</dt>
              <dd className="font-hand text-lg leading-none">7 B</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt className="register-print">Month</dt>
              <dd className="font-hand text-lg leading-none">{format(current, "MMMM yyyy")}</dd>
            </div>
          </dl>
        </div>
      ) : null}

      <div aria-hidden className="select-none">
        <div className="register-row register-head">
          <span className="register-roll">Roll</span>
          <span className="register-name">Name</span>
          {days.map(({ date, daysAgo }) => (
            <span
              key={daysAgo}
              className={cn(
                "register-day flex-col leading-tight",
                visibility(daysAgo, compact),
                isSunday(date) && "register-sunday",
                isSameDay(date, current) && "register-today font-semibold",
              )}
            >
              <span>{format(date, "EEEEE")}</span>
              <span className="tabular-nums">{format(date, "d")}</span>
            </span>
          ))}
        </div>

        {rows.map((name, row) => (
          <div key={row} className="register-row">
            <span className="register-roll tabular-nums">{row + 1}</span>
            <span className="register-name font-hand">{name}</span>
            {days.map(({ date, daysAgo }) => {
              const marked = name && daysAgo >= 0 && !isSunday(date);
              const mark = marked ? markFor(row, daysAgo) : null;
              return (
                <span
                  key={daysAgo}
                  className={cn(
                    "register-day font-hand",
                    visibility(daysAgo, compact),
                    isSunday(date) && "register-sunday",
                    daysAgo === 0 && "register-today",
                    mark === "A" && "text-destructive",
                  )}
                >
                  {mark ? (
                    <span
                      className={animate && daysAgo === 0 ? "register-mark" : undefined}
                      style={animate && daysAgo === 0 ? ({ "--row": row } as CSSProperties) : undefined}
                    >
                      {mark}
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
