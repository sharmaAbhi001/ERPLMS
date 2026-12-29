import * as React from "react"
import { format, parse } from "date-fns"
import { CalendarIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

const START_MONTH = new Date(new Date().getFullYear() - 100, 0)
const END_MONTH = new Date(new Date().getFullYear() + 20, 11)

function parseISODate(value: string): Date | undefined {
  if (!value) return undefined
  const parsed = parse(value, "yyyy-MM-dd", new Date())
  return Number.isNaN(parsed.getTime()) ? undefined : parsed
}

function toISODate(date: Date): string {
  return format(date, "yyyy-MM-dd")
}

type DatePickerProps = {
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  className?: string
  id?: string
  name?: string
  "aria-invalid"?: boolean | "true" | "false"
  "aria-describedby"?: string
}

function DatePicker({
  value = "",
  onChange,
  placeholder = "dd-mm-yyyy",
  disabled,
  required,
  className,
  id,
  name,
  "aria-invalid": ariaInvalid,
  "aria-describedby": describedBy,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  // The label names the button, so the chosen date is spoken as its description.
  const valueId = React.useId()
  const selected = parseISODate(value)
  const [month, setMonth] = React.useState<Date>(selected ?? new Date())

  React.useEffect(() => {
    const next = parseISODate(value)
    if (next) setMonth(next)
  }, [value])

  return (
    <div className={cn("relative w-full", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          render={
            <Button
              type="button"
              id={id}
              variant="outline"
              data-empty={!selected}
              aria-invalid={ariaInvalid}
              aria-describedby={[valueId, describedBy].filter(Boolean).join(" ")}
              className="w-full justify-start text-left font-normal data-[empty=true]:text-muted-foreground"
            />
          }
        >
          <CalendarIcon data-icon="inline-start" />
          <span id={valueId}>{selected ? format(selected, "dd-MM-yyyy") : placeholder}</span>
        </PopoverTrigger>
        <PopoverContent className="w-auto overflow-hidden p-0" align="start">
          <Calendar
            mode="single"
            selected={selected}
            month={month}
            onMonthChange={setMonth}
            captionLayout="dropdown"
            startMonth={START_MONTH}
            endMonth={END_MONTH}
            onSelect={(date) => {
              if (!date) {
                if (!required) onChange?.("")
                return
              }
              onChange?.(toISODate(date))
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
      <input
        type="text"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        name={name}
        value={value}
        required={required}
        disabled={disabled}
        onChange={() => {}}
      />
    </div>
  )
}

export { DatePicker }
