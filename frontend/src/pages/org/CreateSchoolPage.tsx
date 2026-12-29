import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { FieldGrid, FormError, PageStack, SectionCard } from "@/components/data-kit";
import { Spinner } from "@/components/ui/spinner";
import { initials } from "@/lib/format";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { MapPin, Palette, Phone, Plus, School, StickyNote } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function CreateSchoolPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    schoolName: "",
    schoolCode: "",
    schoolDescription: "",
    schoolAddress: "",
    schoolCity: "",
    schoolState: "",
    schoolZipCode: "",
    schoolCountry: "India",
    schoolPhoneNumber: "",
    schoolEmail: "",
    schoolWebsite: "",
    principalName: "",
    boardType: "",
    schoolPrimaryColor: "#0f4c5c",
    notes: "",
  });

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const school = await apiPost<{ id: number }>("/schools", {
        ...form,
        schoolEmail: form.schoolEmail || undefined,
      });
      navigate(`/org/schools/${school.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create school");
    } finally {
      setSubmitting(false);
    }
  }

  const preview = form.schoolName.trim() || "New school";

  return (
    <form onSubmit={onSubmit}>
      <PageStack>
        <PageHeader
          icon={School}
          title="Add school"
          description="Create a new campus under your organization. You can change these details later."
          crumbs={[{ label: "Schools", to: "/org/schools" }, { label: "Add school" }]}
        />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex flex-col gap-6">
            <SectionCard title="Basic details" description="Name and code appear on receipts and report cards." icon={School}>
              <FieldGrid>
                <FormField label="School name">
                  <Input required placeholder="e.g. Sunrise Public School" value={form.schoolName} onChange={(e) => set("schoolName", e.target.value)} />
                </FormField>
                <FormField label="School code">
                  <Input required placeholder="e.g. SPS01" value={form.schoolCode} onChange={(e) => set("schoolCode", e.target.value)} />
                </FormField>
                <FormField label="Principal">
                  <Input value={form.principalName} onChange={(e) => set("principalName", e.target.value)} />
                </FormField>
                <FormField label="Board / type">
                  <Input placeholder="CBSE, ICSE, State board…" value={form.boardType} onChange={(e) => set("boardType", e.target.value)} />
                </FormField>
                <FormField label="Description" className="sm:col-span-2">
                  <Textarea rows={3} value={form.schoolDescription} onChange={(e) => set("schoolDescription", e.target.value)} />
                </FormField>
              </FieldGrid>
            </SectionCard>

            <SectionCard title="Contact" description="Shown to parents in the portal and on receipts." icon={Phone}>
              <FieldGrid>
                <FormField label="Phone">
                  <Input value={form.schoolPhoneNumber} onChange={(e) => set("schoolPhoneNumber", e.target.value)} />
                </FormField>
                <FormField label="Email">
                  <Input type="email" value={form.schoolEmail} onChange={(e) => set("schoolEmail", e.target.value)} />
                </FormField>
                <FormField label="Website" className="sm:col-span-2">
                  <Input placeholder="https://" value={form.schoolWebsite} onChange={(e) => set("schoolWebsite", e.target.value)} />
                </FormField>
              </FieldGrid>
            </SectionCard>

            <SectionCard title="Address" icon={MapPin}>
              <FieldGrid>
                <FormField label="Street address" className="sm:col-span-2">
                  <Input value={form.schoolAddress} onChange={(e) => set("schoolAddress", e.target.value)} />
                </FormField>
                <FormField label="City">
                  <Input value={form.schoolCity} onChange={(e) => set("schoolCity", e.target.value)} />
                </FormField>
                <FormField label="State">
                  <Input value={form.schoolState} onChange={(e) => set("schoolState", e.target.value)} />
                </FormField>
                <FormField label="PIN code">
                  <Input value={form.schoolZipCode} onChange={(e) => set("schoolZipCode", e.target.value)} />
                </FormField>
                <FormField label="Country">
                  <Input value={form.schoolCountry} onChange={(e) => set("schoolCountry", e.target.value)} />
                </FormField>
              </FieldGrid>
            </SectionCard>

            <SectionCard title="Internal notes" description="Only your organization's admins see these." icon={StickyNote}>
              <Textarea rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
            </SectionCard>
          </div>

          <aside className="flex flex-col gap-6 lg:sticky lg:top-20 lg:self-start">
            <SectionCard title="Brand colour" icon={Palette}>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Primary colour"
                  className="size-11 cursor-pointer rounded-lg border border-border bg-transparent p-1"
                  value={form.schoolPrimaryColor}
                  onChange={(e) => set("schoolPrimaryColor", e.target.value)}
                />
                <Input
                  className="font-mono uppercase"
                  value={form.schoolPrimaryColor}
                  onChange={(e) => set("schoolPrimaryColor", e.target.value)}
                />
              </div>
              <div className="mt-4 overflow-hidden rounded-xl border border-border">
                <div className="h-14" style={{ background: form.schoolPrimaryColor }} />
                <div className="flex items-center gap-3 p-3">
                  <span
                    className="-mt-8 flex size-11 items-center justify-center rounded-lg border-2 border-card text-sm font-semibold text-white"
                    style={{ background: form.schoolPrimaryColor }}
                  >
                    {initials(preview)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{preview}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[form.schoolCity, form.boardType].filter(Boolean).join(" · ") || "Preview"}
                    </p>
                  </div>
                </div>
              </div>
            </SectionCard>

            <div className="space-y-3 rounded-xl border border-border bg-card p-5">
              <FormError error={error} />
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
                {submitting ? "Creating…" : "Create school"}
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => navigate("/org/schools")}>
                Cancel
              </Button>
              <p className="text-center text-xs text-muted-foreground">Next you'll set up its first academic year.</p>
            </div>
          </aside>
        </div>
      </PageStack>
    </form>
  );
}
