import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Edit2, ChevronRight } from "lucide-react";
import { Button, Input, Field, Select, Dialog, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Badge, EmptyState, Spinner, useToast } from "@/components/ui";
import api from "@/lib/api";
import type { Account } from "@/lib/api";
import { useForm } from "react-hook-form";

const ACC_TYPES = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;
const TYPE_COLORS: Record<string, "default" | "success" | "warning" | "destructive" | "secondary"> = {
  ASSET: "success", LIABILITY: "warning", EQUITY: "default", REVENUE: "secondary", EXPENSE: "destructive",
};

function AccountForm({ account, accounts, onClose }: { account?: Account; accounts: Account[]; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<any>({
    defaultValues: account ?? { type: "ASSET" },
  });

  const mutation = useMutation({
    mutationFn: (data: any) => account ? api.put(`/accounts/${account.id}`, data) : api.post("/accounts", data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["accounts"] }); toast(account ? "Account updated" : "Account created"); onClose(); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  return (
    <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Account Code" required error={errors.code?.message as string}>
          <Input {...register("code", { required: "Required" })} placeholder="1110" />
        </Field>
        <Field label="Type" required>
          <Select {...register("type", { required: true })}>
            {ACC_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Account Name" required error={errors.name?.message as string}>
        <Input {...register("name", { required: "Required" })} placeholder="Cash on Hand" />
      </Field>
      <Field label="Parent Account">
        <Select {...register("parentId")}>
          <option value="">None (top-level)</option>
          {accounts.filter(a => !account || a.id !== account.id).map(a => (
            <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
          ))}
        </Select>
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={isSubmitting}>{account ? "Save Changes" : "Create Account"}</Button>
      </div>
    </form>
  );
}

function groupByType(accounts: Account[]) {
  const groups: Record<string, Account[]> = {};
  for (const a of accounts) {
    if (!groups[a.type]) groups[a.type] = [];
    groups[a.type].push(a);
  }
  return groups;
}

export default function ChartOfAccounts() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Account | undefined>();
  const [typeFilter, setTypeFilter] = useState("");
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: accounts = [], isLoading } = useQuery<Account[]>({
    queryKey: ["accounts"],
    queryFn: () => api.get("/accounts").then(r => r.data),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.delete(`/accounts/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["accounts"] }); toast("Account deactivated"); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const filtered = typeFilter ? accounts.filter(a => a.type === typeFilter) : accounts;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select className="w-40" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
          <option value="">All Types</option>
          {ACC_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </Select>
        <div className="ml-auto flex gap-2">
          <span className="text-sm text-muted-foreground self-center">{accounts.length} accounts</span>
          <Button size="sm" onClick={() => { setEditing(undefined); setOpen(true); }}><Plus className="h-4 w-4" />Add Account</Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <div className="rounded-xl border bg-white overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead><TableHead>Name</TableHead>
                <TableHead>Type</TableHead><TableHead>Parent</TableHead>
                <TableHead>Sub-accounts</TableHead><TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {!filtered.length && (
                <TableRow><TableCell colSpan={6}><EmptyState title="No accounts found" /></TableCell></TableRow>
              )}
              {filtered.map(acc => (
                <TableRow key={acc.id}>
                  <TableCell className="font-mono text-sm font-medium">{acc.code}</TableCell>
                  <TableCell>
                    {acc.parent && <span className="text-muted-foreground mr-1"><ChevronRight className="inline h-3 w-3" /></span>}
                    {acc.name}
                  </TableCell>
                  <TableCell><Badge variant={TYPE_COLORS[acc.type]}>{acc.type}</Badge></TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {acc.parent ? `${acc.parent.code} — ${acc.parent.name}` : "—"}
                  </TableCell>
                  <TableCell className="text-sm">{acc._count?.children ?? 0}</TableCell>
                  <TableCell>
                    <Button size="icon" variant="ghost" onClick={() => { setEditing(acc); setOpen(true); }}><Edit2 className="h-3.5 w-3.5" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onClose={() => setOpen(false)} title={editing ? "Edit Account" : "New Account"}>
        <AccountForm account={editing} accounts={accounts} onClose={() => setOpen(false)} />
      </Dialog>
    </div>
  );
}
