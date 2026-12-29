import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useOutletContext } from "react-router-dom";
import { Building2, Bus, Plus, type LucideIcon } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { FormField } from "@/components/form-field";
import { PAGE_ICONS } from "@/lib/nav-icons";
import {
  CountLabel,
  FormDialog,
  PageStack,
  SearchInput,
  TableCard,
  TableEmpty,
  TableSkeleton,
} from "@/components/data-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import type { SessionCtx } from "./session-ctx";

function useSchool() {
  return useOutletContext<SessionCtx>();
}

/** Load a list once per school and expose a reload function. */
function useList<T>(url: string) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  async function load() {
    setRows(await apiGet<T[]>(url));
  }
  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [url]);
  return { rows, loading, load };
}

type Column<T> = { header: string; className?: string; cell: (row: T) => ReactNode };

/** Shared layout for the simple operations registers: header + searchable table + add dialog. */
function OpsRegister<T extends { id: number }>({
  icon,
  title,
  description,
  noun,
  addLabel,
  emptyIcon,
  emptyText,
  rows,
  loading,
  columns,
  searchText,
  dialogTitle,
  dialogDescription,
  fields,
  onSubmit,
  canSubmit,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  noun: string;
  addLabel: string;
  emptyIcon: LucideIcon;
  emptyText: string;
  rows: T[];
  loading: boolean;
  columns: Column<T>[];
  searchText: (row: T) => string;
  dialogTitle: string;
  dialogDescription?: string;
  fields: ReactNode;
  onSubmit: () => Promise<void>;
  canSubmit: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? rows.filter((r) => searchText(r).toLowerCase().includes(q)) : rows;
  }, [rows, search, searchText]);

  async function handle(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) {
      setError("Fill in the required fields.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit();
      setOpen(false);
      toast.add({ title: `${noun[0].toUpperCase()}${noun.slice(1)} added`, type: "success" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  const addButton = (
    <Button onClick={() => setOpen(true)}>
      <Plus data-icon="inline-start" />
      {addLabel}
    </Button>
  );

  return (
    <PageStack>
      <PageHeader icon={icon} title={title} description={description} actions={addButton} />
      <TableCard
        toolbar={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder={`Search ${noun}s`} />
            <span className="ml-auto">
              <CountLabel count={visible.length} noun={noun} />
            </span>
          </>
        }
      >
        {loading ? (
          <TableSkeleton rows={5} cols={columns.length} />
        ) : !visible.length ? (
          <TableEmpty
            icon={emptyIcon}
            title={search ? `No ${noun}s match your search` : `No ${noun}s yet`}
            description={search ? undefined : emptyText}
            action={search ? undefined : addButton}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {columns.map((c) => (
                  <TableHead key={c.header} className={c.className}>
                    {c.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((row) => (
                <TableRow key={row.id}>
                  {columns.map((c) => (
                    <TableCell key={c.header} className={c.className}>
                      {c.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableCard>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title={dialogTitle}
        description={dialogDescription}
        submitLabel={addLabel}
        saving={saving}
        error={error}
        onSubmit={handle}
      >
        {fields}
      </FormDialog>
    </PageStack>
  );
}

type Vehicle = { id: number; registrationNo: string; capacity: number; driverName?: string };

export function TransportPage() {
  const { schoolId } = useSchool();
  const { rows, loading, load } = useList<Vehicle>(`/ops/transport/vehicles?schoolId=${schoolId}`);
  const [reg, setReg] = useState("");
  return (
    <OpsRegister
      icon={PAGE_ICONS.transport}
      title="Transport"
      description="School buses and vans, their capacity and drivers."
      noun="vehicle"
      addLabel="Add vehicle"
      emptyIcon={Bus}
      emptyText="Add the school's buses to start planning routes."
      rows={rows}
      loading={loading}
      searchText={(v) => `${v.registrationNo} ${v.driverName ?? ""}`}
      columns={[
        {
          header: "Vehicle",
          cell: (v) => (
            <span className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Bus className="size-4" />
              </span>
              <span className="font-medium">{v.registrationNo}</span>
            </span>
          ),
        },
        { header: "Capacity", className: "text-right", cell: (v) => <span className="tabular-nums">{v.capacity} seats</span> },
        { header: "Driver", cell: (v) => v.driverName || <span className="text-muted-foreground">Not assigned</span> },
      ]}
      dialogTitle="Add vehicle"
      dialogDescription="New vehicles are added as a 40-seat bus. You can change the details later."
      canSubmit={!!reg.trim()}
      onSubmit={async () => {
        await apiPost("/ops/transport/vehicles", { schoolId, registrationNo: reg, vehicleType: "BUS", capacity: 40 });
        setReg("");
        await load();
      }}
      fields={
        <FormField label="Registration number">
          <Input placeholder="e.g. RJ14 PA 1234" value={reg} onChange={(e) => setReg(e.target.value)} />
        </FormField>
      }
    />
  );
}

type Building = { id: number; name: string; rooms: unknown[] };

export function HostelPage() {
  const { schoolId } = useSchool();
  const { rows, loading, load } = useList<Building>(`/ops/hostel/buildings?schoolId=${schoolId}`);
  const [name, setName] = useState("");
  return (
    <OpsRegister
      icon={PAGE_ICONS.hostel}
      title="Hostel"
      description="Hostel buildings and their rooms."
      noun="building"
      addLabel="Add building"
      emptyIcon={Building2}
      emptyText="Add a hostel building to start allotting rooms."
      rows={rows}
      loading={loading}
      searchText={(b) => b.name}
      columns={[
        {
          header: "Building",
          cell: (b) => (
            <span className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Building2 className="size-4" />
              </span>
              <span className="font-medium">{b.name}</span>
            </span>
          ),
        },
        { header: "Rooms", className: "text-right", cell: (b) => <span className="tabular-nums">{b.rooms.length}</span> },
      ]}
      dialogTitle="Add building"
      dialogDescription="The building is created with room 101 (4 beds)."
      canSubmit={!!name.trim()}
      onSubmit={async () => {
        await apiPost("/ops/hostel/buildings", { schoolId, name, rooms: [{ roomNumber: "101", capacity: 4 }] });
        setName("");
        await load();
      }}
      fields={
        <FormField label="Building name">
          <Input placeholder="e.g. Boys hostel A" value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
      }
    />
  );
}

// Library, HR and payroll have full pages of their own.
export { LibraryPage } from "./LibraryPages";
export { HrPage, PayrollPage } from "./HrPayrollPages";
