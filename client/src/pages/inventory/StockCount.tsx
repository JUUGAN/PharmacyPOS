import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, CheckSquare, Eye } from "lucide-react";
import { useForm } from "react-hook-form";
import { format } from "date-fns";
import api, { StockCount as SCType, StockBatch, Item } from "@/lib/api";
import { Button, Badge, Card, CardContent, Dialog, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, EmptyState, useToast } from "@/components/ui";

const statusColors: Record<string, any> = { DRAFT: "default", IN_PROGRESS: "warning", POSTED: "success" };

export default function StockCount() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [countSheet, setCountSheet] = useState<SCType | null>(null);

  const { data } = useQuery({ queryKey: ["stock-counts"], queryFn: () => api.get("/stock-adjustments/counts").then(r => r.data) });
  const counts: SCType[] = data?.data ?? [];

  const postCount = useMutation({
    mutationFn: (id: string) => api.post(`/stock-adjustments/counts/${id}/post`),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["stock-counts"] });
      toast({ title: "Stock count posted — variances adjusted" });
      if (countSheet?.id === id) setCountSheet(null);
    },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Stock Count</h1>
          <p className="text-sm text-gray-500">Physical count sheets — post to apply variances</p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus className="h-4 w-4 mr-2" /> New Count Sheet
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Count No.</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {counts.length === 0 ? (
                <TableRow><TableCell colSpan={6}><EmptyState title="No stock counts yet" /></TableCell></TableRow>
              ) : counts.map(c => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono font-medium text-primary">{c.countNo}</TableCell>
                  <TableCell>{format(new Date(c.date), "dd/MM/yyyy")}</TableCell>
                  <TableCell>{(c as any).branch?.name}</TableCell>
                  <TableCell>{c._count?.items ?? 0}</TableCell>
                  <TableCell><Badge variant={statusColors[c.status]}>{c.status}</Badge></TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => api.get(`/stock-adjustments/counts/${c.id}`).then(r => setCountSheet(r.data))}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {c.status !== "POSTED" && (
                        <Button size="sm" variant="ghost" onClick={() => postCount.mutate(c.id)}>
                          <CheckSquare className="h-3.5 w-3.5 text-green-600" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {showForm && <NewCountForm onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); qc.invalidateQueries({ queryKey: ["stock-counts"] }); }} />}
      {countSheet && <CountSheetView count={countSheet} onClose={() => setCountSheet(null)} onPost={() => postCount.mutate(countSheet.id)} />}
    </div>
  );
}

function NewCountForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const { data: branches } = useQuery({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });
  const { data: stock } = useQuery({ queryKey: ["stock-all"], queryFn: () => api.get("/inventory/stock").then(r => r.data) });
  const { register, handleSubmit, formState: { isSubmitting } } = useForm({ defaultValues: { branchId: "", notes: "" } });

  const onSubmit = async (data: any) => {
    if (!data.branchId) { toast({ title: "Select a branch", variant: "destructive" }); return; }
    const batches: StockBatch[] = (stock ?? []).filter((b: StockBatch) => b.quantity > 0);
    const items = batches.map((b: StockBatch) => ({
      itemId: b.itemId,
      warehouseId: b.warehouseId,
      batchNo: b.batchNo,
      systemQty: b.quantity,
    }));
    if (items.length === 0) { toast({ title: "No stock found to count", variant: "destructive" }); return; }
    try {
      await api.post("/stock-adjustments/counts", { ...data, items });
      toast({ title: `Count sheet created with ${items.length} batches` });
      onSaved();
    } catch (e: any) { toast({ title: e.message, variant: "destructive" }); }
  };

  return (
    <Dialog title="New Stock Count Sheet" onClose={onClose}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <p className="text-sm text-gray-500">A count sheet will be created from all current stock batches. Enter counted quantities to find variances.</p>
        <div>
          <label className="text-sm font-medium">Branch *</label>
          <select {...register("branchId", { required: true })} className="w-full border rounded-lg px-3 py-2 text-sm mt-1">
            <option value="">Select branch</option>
            {(branches ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-sm font-medium">Notes</label>
          <input {...register("notes")} className="w-full border rounded-lg px-3 py-2 text-sm mt-1" placeholder="e.g. Monthly count - December 2026" />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={isSubmitting}>Create Count Sheet</Button>
        </div>
      </form>
    </Dialog>
  );
}

function CountSheetView({ count, onClose, onPost }: { count: SCType; onClose: () => void; onPost: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [localItems, setLocalItems] = useState<SCType["items"]>(count.items ?? []);

  const saveCount = async (itemId: string, countedQty: number) => {
    try {
      await api.put(`/stock-adjustments/counts/${count.id}/items/${itemId}`, { countedQty });
      setLocalItems(prev => prev!.map(i => i.id === itemId ? { ...i, countedQty, variance: countedQty - i.systemQty } : i));
    } catch (e: any) { toast({ title: e.message, variant: "destructive" }); }
  };

  const variances = (localItems ?? []).filter(i => i.countedQty !== undefined && i.variance !== 0);

  return (
    <Dialog title={`Count Sheet ${count.countNo}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-sm text-gray-500">
            {variances.length} variances · {count.status}
          </div>
          {count.status !== "POSTED" && (
            <Button size="sm" onClick={onPost}>
              <CheckSquare className="h-3.5 w-3.5 mr-1" /> Post Variances
            </Button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead>System Qty</TableHead>
                <TableHead>Counted Qty</TableHead>
                <TableHead>Variance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(localItems ?? []).map(item => (
                <TableRow key={item.id}>
                  <TableCell className="text-sm">{item.item?.name ?? item.itemId}</TableCell>
                  <TableCell className="font-mono text-xs">{item.batchNo ?? "—"}</TableCell>
                  <TableCell>{item.systemQty}</TableCell>
                  <TableCell>
                    {count.status === "POSTED" ? (
                      item.countedQty ?? "—"
                    ) : (
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue={item.countedQty ?? ""}
                        className="w-20 border rounded px-2 py-1 text-sm"
                        onBlur={e => { const v = parseFloat(e.target.value); if (!isNaN(v)) saveCount(item.id, v); }}
                      />
                    )}
                  </TableCell>
                  <TableCell className={
                    item.variance === undefined ? "text-gray-400" :
                    item.variance > 0 ? "text-green-600 font-medium" :
                    item.variance < 0 ? "text-red-600 font-medium" : "text-gray-400"
                  }>
                    {item.variance !== undefined ? (item.variance > 0 ? `+${item.variance}` : item.variance) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </Dialog>
  );
}
