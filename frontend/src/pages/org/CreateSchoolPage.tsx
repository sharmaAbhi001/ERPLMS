import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { FormField } from "@/components/form-field";
import { PageTitle, PortalButton } from "@/components/portal/portal-kit";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { YearFields } from "@/components/year-fields";
import { schoolYearFor, yearRequest } from "@/lib/academic-year";
import { useOrgScope } from "@/lib/org-scope";
import { ApiError, apiPost, parseZodFieldErrors } from "@/lib/api";

const EMPTY = {
  schoolName: "",
  schoolCity: "",
  boardType: "",
  principalName: "",
  schoolPhoneNumber: "",
  schoolEmail: "",
  schoolWebsite: "",
  schoolAddress: "",
  schoolState: "",
  schoolZipCode: "",
  schoolCountry: "India",
  schoolCode: "",
  schoolPrimaryColor: "",
  schoolDescription: "",
  notes: "",
};
type Field = keyof typeof EMPTY;

const MORE: Array<[Field, string, string?]> = [
  ["schoolPhoneNumber", "Phone"],
  ["schoolEmail", "Email", "email"],
  ["schoolAddress", "Street address"],
  ["schoolState", "State"],
  ["schoolZipCode", "PIN code"],
  ["schoolCountry", "Country"],
  ["schoolWebsite", "Website"],
  ["schoolCode", "Short code on receipts"],
];

export function CreateSchoolPage() {
  const navigate = useNavigate();
  const { refresh } = useOrgScope();
  const [form, setForm] = useState(EMPTY);
  const [year, setYear] = useState(() => schoolYearFor(new Date()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [more, setMore] = useState(false);
  const set = (key: Field, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const text = (key: Field, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <FormField key={key} label={label} htmlFor={key} error={errors[key]}>
      <Input id={key} value={form[key]} onChange={(e) => set(key, e.target.value)} {...props} />
    </FormField>
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setErrors({});
    if (year.endDate <= year.startDate) return setError("The last day of the academic year must be after the first day.");
    setSaving(true);
    let id: number;
    try {
      // Empty boxes are left out, so they read as "not added" rather than blank.
      const filled = Object.fromEntries(Object.entries(form).flatMap(([k, v]) => (v.trim() ? [[k, v.trim()]] : [])));
      id = (await apiPost<{ id: number }>("/schools", filled)).id;
    } catch (err) {
      const fields = err instanceof ApiError ? parseZodFieldErrors(err.details) : {};
      setErrors(fields);
      if (MORE.some(([key]) => fields[key])) setMore(true);
      setError(err instanceof Error ? err.message : "Please try again.");
      setSaving(false);
      return;
    }
    try {
      await apiPost("/academics/sessions", yearRequest(id, year, "ACTIVE"));
      toast.add({ title: `${form.schoolName.trim()} added`, description: "Open its workspace to admit students.", type: "success" });
    } catch {
      toast.add({ title: "School added, but not its academic year", description: "Add the academic year on this page.", type: "error" });
    }
    refresh();
    navigate(`/org/schools/${id}`);
  }

  return (
    <form onSubmit={submit} className="grid max-w-3xl gap-5">
      <PageTitle title="Add school" summary="You can change these details later." />
      <div className="grid gap-6 rounded-[12px] border bg-card p-5 sm:p-6 [&_[data-slot=button][aria-haspopup]]:h-11 [&_[data-slot=button][aria-haspopup]]:bg-control [&_[data-slot=input]]:h-11 [&_[data-slot=input]]:bg-control">
        <div className="grid gap-5 sm:grid-cols-2">
          {text("schoolName", "School name", { required: true, placeholder: "Sunrise Public School" })}
          {text("schoolCity", "City", { required: true })}
          {text("boardType", "Board", { list: "boards", placeholder: "Choose or type a board" })}
          <datalist id="boards">
            {["CBSE", "ICSE", "State board", "IB", "Cambridge (IGCSE)", "NIOS"].map((b) => <option key={b} value={b} />)}
          </datalist>
          {text("principalName", "Principal")}
        </div>
        <fieldset className="grid gap-5 border-t pt-6 sm:grid-cols-2">
          <legend className="sr-only">First academic year</legend>
          <YearFields value={year} onChange={setYear} />
        </fieldset>
        <Collapsible open={more} onOpenChange={setMore} className="border-t pt-5">
          <CollapsibleTrigger className="group flex items-center gap-2 rounded-sm text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown className="size-4 transition-transform group-data-[panel-open]:rotate-180" />
            More details (optional)
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="grid gap-5 pt-5 sm:grid-cols-2">
              {MORE.map(([key, label, type]) => text(key, label, { type, ...(key === "schoolCode" ? { placeholder: "Made for you if left empty" } : {}) }))}
              <FormField label="School colour" htmlFor="schoolPrimaryColor">
                <input id="schoolPrimaryColor" type="color" className="h-11 w-20 cursor-pointer rounded-lg border border-input bg-control p-1" value={form.schoolPrimaryColor || "#1a1a1a"} onChange={(e) => set("schoolPrimaryColor", e.target.value)} />
              </FormField>
              <FormField label="About the school" htmlFor="schoolDescription" className="sm:col-span-2">
                <Textarea id="schoolDescription" rows={2} className="bg-control" value={form.schoolDescription} onChange={(e) => set("schoolDescription", e.target.value)} />
              </FormField>
              <FormField label="Private notes for your team" htmlFor="notes" className="sm:col-span-2">
                <Textarea id="notes" rows={2} className="bg-control" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
              </FormField>
            </div>
          </CollapsibleContent>
        </Collapsible>
        {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
        <div className="flex flex-wrap gap-3 border-t pt-5">
          <PortalButton main type="submit" disabled={saving}>{saving ? "Adding school…" : "Add school"}</PortalButton>
          <PortalButton nativeButton={false} render={<Link to="/org/schools" />}>Cancel</PortalButton>
        </div>
      </div>
    </form>
  );
}
