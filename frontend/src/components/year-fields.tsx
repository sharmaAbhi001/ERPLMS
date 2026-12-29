import { FormField } from "@/components/form-field";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import type { YearDraft } from "@/lib/academic-year";

/** Name, first day and last day of an academic year. Place inside a two-column grid. */
export function YearFields({ value, onChange }: { value: YearDraft; onChange: (next: YearDraft) => void }) {
  return (
    <>
      <FormField label="Academic year" htmlFor="year-name" className="sm:col-span-2">
        <Input id="year-name" required maxLength={32} placeholder="2026-27" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </FormField>
      <FormField label="First day" htmlFor="year-start">
        <DatePicker id="year-start" required value={value.startDate} onChange={(startDate) => onChange({ ...value, startDate })} />
      </FormField>
      <FormField label="Last day" htmlFor="year-end">
        <DatePicker id="year-end" required value={value.endDate} onChange={(endDate) => onChange({ ...value, endDate })} />
      </FormField>
    </>
  );
}
