import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Edit2, Trash2, Users } from "lucide-react";
import { Button, Input, Field, Select, Dialog, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Badge, EmptyState, Spinner, useToast } from "@/components/ui";
import api from "@/lib/api";
import type { BusinessPartner } from "@/lib/api";
import { useForm } from "react-hook-form";
import { useSearchParams } from "react-router-dom";

const BP_TYPES = ["CUSTOMER", "SUPPLIER", "INSURANCE", "BOTH"] as const;

function BpForm({ bp, onClose }: { bp?: BusinessPartner; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { register, handleSubmit, setValue, watch, formState: { errors, isSubmitting } } = useForm<Omit<BusinessPartner, "id" | "isActive">>({
    defaultValues: bp ?? { type: "CUSTOMER", creditLimit: 0, balance: 0, markup: 0, useMarkup: false },
  });
  const selectedType = watch("type");

  // Auto-generate code for new partners
  useEffect(() => {
    if (bp) return;
    api.get("/business-partners/next-code", { params: { type: selectedType } })
      .then(r => setValue("code", r.data.code))
      .catch(() => {});
  }, [selectedType, bp]);

  const mutation = useMutation({
    mutationFn: (data: any) => bp ? api.put(`/business-partners/${bp.id}`, data) : api.post("/business-partners", data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["bps"] }); toast(bp ? "Partner updated" : "Partner created"); onClose(); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  function onSubmit(d: any) {
    // Strip fields that come from defaultValues but aren't form inputs
    const { id: _id, isActive: _ia, balance: _bal, createdAt: _ca, updatedAt: _ua, ...rest } = d;
    mutation.mutate({
      ...rest,
      creditLimit: isNaN(rest.creditLimit) ? 0 : rest.creditLimit,
      markup: isNaN(rest.markup) ? 0 : (rest.markup ?? 0),
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Code" required error={errors.code?.message}>
          <Input {...register("code", { required: "Required" })} placeholder="Auto-generated" />
        </Field>
        <Field label="Type" required>
          <Select {...register("type", { required: true })}>
            {BP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Name" required error={errors.name?.message}>
        <Input {...register("name", { required: "Required" })} placeholder="Jane Pharmacy Ltd" />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Phone"><Input {...register("phone")} placeholder="0700 000 000" /></Field>
        <Field label="Phone 2"><Input {...register("phone2")} placeholder="0711 000 000" /></Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Email"><Input {...register("email")} type="email" /></Field>
        <Field label="County"><Input {...register("county")} placeholder="Nairobi" /></Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="KRA PIN"><Input {...register("kraPin")} placeholder="A123456789Z" /></Field>
        <Field label="NHIF / SHA No."><Input {...register("nhifNo")} placeholder="NHIF No." /></Field>
      </div>
      <Field label="Address"><Input {...register("address")} /></Field>
      <Field label="Credit Limit (KES)"><Input {...register("creditLimit", { valueAsNumber: true })} type="number" min="0" /></Field>
      {(selectedType === "CUSTOMER" || selectedType === "BOTH") && (
        <div className="border border-blue-100 rounded-lg p-3 bg-blue-50 space-y-2">
          <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Pricing / Markup</p>
          <div className="flex items-center gap-3">
            <input type="checkbox" id="useMarkup" {...register("useMarkup")} className="h-4 w-4 rounded border-gray-300" />
            <label htmlFor="useMarkup" className="text-sm text-gray-700">Enforce minimum selling price (use markup)</label>
          </div>
          <Field label="Markup % (from cost price)">
            <Input {...register("markup", { valueAsNumber: true })} type="number" min="0" step="0.01" placeholder="e.g. 20 = minimum 20% above cost" />
          </Field>
        </div>
      )}
      <Field label="Notes"><Input {...register("notes")} /></Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={isSubmitting}>{bp ? "Save Changes" : "Create Partner"}</Button>
      </div>
    </form>
  );
}

export default function BusinessPartners() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessPartner | undefined>();
  const [search, setSearch] = useState("");
  const [searchParams] = useSearchParams();
  const typeFilter = searchParams.get("type") ?? "";
  const [typeLocal, setTypeLocal] = useState(typeFilter);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["bps", search, typeLocal],
    queryFn: () => api.get("/business-partners", { params: { search, type: typeLocal || undefined } }).then(r => r.data as { data: BusinessPartner[]; total: number }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.delete(`/business-partners/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["bps"] }); toast("Partner deactivated"); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const typeColors: Record<string, "default" | "success" | "warning" | "secondary"> = {
    CUSTOMER: "default", SUPPLIER: "success", INSURANCE: "warning", BOTH: "secondary",
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input className="w-64" placeholder="Search name, code, phone…" value={search} onChange={e => setSearch(e.target.value)} />
        <Select className="w-40" value={typeLocal} onChange={e => setTypeLocal(e.target.value)}>
          <option value="">All Types</option>
          {BP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </Select>
        <div className="ml-auto flex gap-2">
          <span className="text-sm text-muted-foreground self-center">{data?.total ?? 0} records</span>
          <Button size="sm" onClick={() => { setEditing(undefined); setOpen(true); }}><Plus className="h-4 w-4" />Add Partner</Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <div className="rounded-xl border bg-white overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Type</TableHead>
                <TableHead>Phone</TableHead><TableHead>County</TableHead>
                <TableHead>Credit Limit</TableHead><TableHead>Balance</TableHead>
                <TableHead className="w-20" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data?.data?.length && (
                <TableRow><TableCell colSpan={8}><EmptyState title="No partners found" icon={Users} /></TableCell></TableRow>
              )}
              {data?.data?.map(bp => (
                <TableRow key={bp.id}>
                  <TableCell className="font-mono text-xs">{bp.code}</TableCell>
                  <TableCell className="font-medium">{bp.name}</TableCell>
                  <TableCell><Badge variant={typeColors[bp.type]}>{bp.type}</Badge></TableCell>
                  <TableCell>{bp.phone ?? "—"}</TableCell>
                  <TableCell>{bp.county ?? "—"}</TableCell>
                  <TableCell>{bp.creditLimit > 0 ? `KES ${bp.creditLimit.toLocaleString()}` : "—"}</TableCell>
                  <TableCell className={bp.balance < 0 ? "text-red-600 font-medium" : ""}>
                    {bp.balance !== 0 ? `KES ${bp.balance.toLocaleString()}` : "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" onClick={() => { setEditing(bp); setOpen(true); }}><Edit2 className="h-3.5 w-3.5" /></Button>
                      <Button size="icon" variant="ghost" onClick={() => { if (confirm("Deactivate?")) deleteMut.mutate(bp.id); }}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onClose={() => setOpen(false)} title={editing ? "Edit Partner" : "New Business Partner"} className="w-full max-w-2xl">
        <BpForm bp={editing} onClose={() => setOpen(false)} />
      </Dialog>
    </div>
  );
}
