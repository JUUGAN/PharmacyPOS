import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Edit2, Trash2, Building2 } from "lucide-react";
import { Button, Input, Field, Dialog, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Badge, EmptyState, Spinner, useToast } from "@/components/ui";
import api from "@/lib/api";
import type { Branch } from "@/lib/api";
import { useForm } from "react-hook-form";

type FormData = Omit<Branch, "id" | "isActive" | "_count" | "isHQ" | "posPaymentsEnabled"> & { isHQ: boolean; posPaymentsEnabled: boolean };

function BranchForm({ branch, onClose }: { branch?: Branch; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({
    defaultValues: branch ? { code: branch.code, name: branch.name, address: branch.address ?? "", phone: branch.phone ?? "", email: branch.email ?? "", county: branch.county ?? "", isHQ: branch.isHQ, posPaymentsEnabled: branch.posPaymentsEnabled ?? true } : { isHQ: false, posPaymentsEnabled: true },
  });

  const mutation = useMutation({
    mutationFn: (data: FormData) => branch ? api.put(`/branches/${branch.id}`, data) : api.post("/branches", data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["branches"] }); toast(branch ? "Branch updated" : "Branch created"); onClose(); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  return (
    <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Code" required error={errors.code?.message}>
          <Input {...register("code", { required: "Required" })} placeholder="HQ" />
        </Field>
        <Field label="Name" required error={errors.name?.message}>
          <Input {...register("name", { required: "Required" })} placeholder="Main Branch" />
        </Field>
      </div>
      <Field label="Address"><Input {...register("address")} placeholder="Street, City" /></Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Phone"><Input {...register("phone")} placeholder="0700 000 000" /></Field>
        <Field label="Email"><Input {...register("email")} type="email" placeholder="branch@pharmacy.co.ke" /></Field>
      </div>
      <Field label="County"><Input {...register("county")} placeholder="Nairobi" /></Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" {...register("isHQ")} className="rounded" />
        This is the headquarters branch
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" {...register("posPaymentsEnabled")} className="rounded" />
        Allow cashiers to collect payment at POS (uncheck to post invoice only — cashier collects separately)
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={isSubmitting}>{branch ? "Save Changes" : "Create Branch"}</Button>
      </div>
    </form>
  );
}

export default function Branches() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | undefined>();
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: branches, isLoading } = useQuery<Branch[]>({
    queryKey: ["branches"],
    queryFn: () => api.get("/branches").then(r => r.data),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.delete(`/branches/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["branches"] }); toast("Branch deactivated"); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const openCreate = () => { setEditing(undefined); setOpen(true); };
  const openEdit = (b: Branch) => { setEditing(b); setOpen(true); };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{branches?.length ?? 0} branches</p>
        <Button onClick={openCreate} size="sm"><Plus className="h-4 w-4" />Add Branch</Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <div className="rounded-xl border bg-white overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead><TableHead>Name</TableHead>
                <TableHead>County</TableHead><TableHead>Phone</TableHead>
                <TableHead>Users</TableHead><TableHead>Warehouses</TableHead>
                <TableHead>Status</TableHead><TableHead className="w-20" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {branches?.length === 0 && (
                <TableRow><TableCell colSpan={8}><EmptyState title="No branches yet" icon={Building2} description="Add your first branch to get started" /></TableCell></TableRow>
              )}
              {branches?.map(b => (
                <TableRow key={b.id}>
                  <TableCell className="font-mono text-xs">{b.code}</TableCell>
                  <TableCell className="font-medium">{b.name}{b.isHQ && <Badge variant="default" className="ml-2 text-xs">HQ</Badge>}</TableCell>
                  <TableCell>{b.county ?? "—"}</TableCell>
                  <TableCell>{b.phone ?? "—"}</TableCell>
                  <TableCell>{b._count?.users ?? 0}</TableCell>
                  <TableCell>{b._count?.warehouses ?? 0}</TableCell>
                  <TableCell><Badge variant={b.isActive ? "success" : "secondary"}>{b.isActive ? "Active" : "Inactive"}</Badge></TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" onClick={() => openEdit(b)}><Edit2 className="h-3.5 w-3.5" /></Button>
                      <Button size="icon" variant="ghost" onClick={() => { if (confirm("Deactivate this branch?")) deleteMut.mutate(b.id); }}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onClose={() => setOpen(false)} title={editing ? "Edit Branch" : "New Branch"}>
        <BranchForm branch={editing} onClose={() => setOpen(false)} />
      </Dialog>
    </div>
  );
}
