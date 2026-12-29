import { useSay } from "@/lib/words";
import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { FormDialog, PageStack } from "@/components/data-kit";
import { FormField } from "@/components/form-field";
import { LoadError, LoadingBlock, PageMessage, PageTitle, PortalButton, SectionCard, StatusPill } from "@/components/portal/portal-kit";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { apiDelete, apiDownload, apiUpload } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import type { SessionCtx } from "@/pages/session/session-ctx";

type Doc = { id: number; title: string; docType: string; mimeType: string | null; createdAt: string };
const TYPES: Record<string, string> = {
  BIRTH_CERTIFICATE: "Birth certificate",
  ID_PROOF: "ID proof",
  MARK_SHEET: "Mark sheet",
  TRANSFER_CERTIFICATE: "Transfer certificate",
  MEDICAL: "Medical paper",
  PHOTO: "Photo",
  OTHER: "Other paper",
};

/** One child's papers. The office adds and deletes; the family opens them. */
export function StudentDocuments({ studentId, canEdit, title = "Documents" }: { studentId: number; canEdit: boolean; title?: string }) {
  const w = useSay();
  const { data, error, retry } = useApi<Doc[]>(`/documents?studentId=${studentId}`);
  const [adding, setAdding] = useState(false);
  const [docType, setDocType] = useState("BIRTH_CERTIFICATE");
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Doc | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!file) return setProblem("Choose a file");
    if (file.size > 5 * 1024 * 1024) return setProblem("The file is larger than 5 MB");
    const form = new FormData();
    form.set("studentId", String(studentId));
    form.set("title", name.trim() || TYPES[docType]!);
    form.set("docType", docType);
    form.set("file", file);
    setSaving(true);
    setProblem(null);
    try {
      await apiUpload("/documents", form);
      toast.add({ title: "Document added", type: "success" });
      setAdding(false);
      setName("");
      setFile(null);
      retry();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not add the file. Try again.");
    } finally {
      setSaving(false);
    }
  }
  async function run(work: () => Promise<unknown>, done?: string) {
    try {
      await work();
      if (done) toast.add({ title: done, type: "success" });
    } catch (err) {
      toast.add({ title: err instanceof Error ? err.message : "That did not work. Try again.", type: "error" });
    }
  }

  if (error) return <LoadError what={w("the documents")} onRetry={retry} />;
  if (!data) return <LoadingBlock className="h-40" />;
  return (
    <>
      <SectionCard title={title} note={data.length ? w(data.length === 1 ? "{{n}} paper" : "{{n}} papers, newest first", { n: data.length }) : canEdit ? "No papers yet. Add the birth certificate first." : w("The school has not added any papers yet.")}>
        {data.length ? (
          <ul className="divide-y border-t">
            {data.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm font-medium break-words">{d.title}</p>
                  <p className="text-[13px] text-muted-foreground">{w("Added {{date}}", { date: formatDate(d.createdAt) })}</p>
                </div>
                <StatusPill tone="neutral">{w(TYPES[d.docType] ?? "Other paper")}</StatusPill>
                <div className="flex gap-2">
                  <PortalButton aria-label={w("Download {{title}}", { title: d.title })} onClick={() => void run(() => apiDownload(`/documents/${d.id}/file`, d.title))}>{w("Download")}</PortalButton>
                  {canEdit ? <PortalButton aria-label={`Delete ${d.title}`} onClick={() => setRemoving(d)}>Delete</PortalButton> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : null}
        {canEdit ? <div className="border-t px-5 py-4"><PortalButton onClick={() => setAdding(true)}>Add document</PortalButton></div> : null}
      </SectionCard>
      <FormDialog open={adding} onOpenChange={(open) => { setAdding(open); setProblem(null); }} title="Add document" description="The school office, the student and their parents can open it." onSubmit={add} submitLabel={saving ? "Adding…" : "Add document"} saving={saving} error={problem}>
        <FormField label="What is it?">
          <NativeSelect className="w-full" value={docType} onChange={(e) => setDocType(e.target.value)}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label="Name (optional)"><Input maxLength={120} placeholder={TYPES[docType]} value={name} onChange={(e) => setName(e.target.value)} /></FormField>
        <FormField label="File (PDF, JPG or PNG, up to 5 MB)"><Input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></FormField>
      </FormDialog>
      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {removing?.title}?</AlertDialogTitle>
            <AlertDialogDescription>The file is deleted for good. It cannot be brought back.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <PortalButton onClick={() => setRemoving(null)}>Keep it</PortalButton>
            <PortalButton main onClick={() => void run(async () => { await apiDelete(`/documents/${removing!.id}`); setRemoving(null); retry(); }, "Document deleted")}>Delete</PortalButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Student and parent portal: each child's papers. */
export function MyDocumentsPage() {
  const w = useSay();
  const { portal } = useOutletContext<SessionCtx>();
  const children = portal?.children ?? [];
  return (
    <PageStack>
      <PageTitle title={w("Documents")} summary={w("Papers the school keeps for you. Ask the school office to add or change one.")} />
      {children.length ? (
        children.map((c) => <StudentDocuments key={c.studentId} studentId={c.studentId} canEdit={false} title={children.length > 1 ? c.name : w("Papers")} />)
      ) : (
        <PageMessage title={w("No student is linked to this login")} text={w("Ask the school office to link your child to your account.")} />
      )}
    </PageStack>
  );
}
