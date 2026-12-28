import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Eye, XCircle } from "lucide-react";
import { useForm, useFieldArray } from "react-hook-form";
import { format } from "date-fns";
import api, { StockAdjustment as SAType, Item } from "@/lib/api";
import { Button, Badge, Card, CardContent, Dialog, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, EmptyState, useToast } from "@/components/ui";

const typeColors: Record<string, any> = {
  INCREASE: "success", DECREASE: "destructive", WRITEOFF: "destructive", OPENING: "default", COUNT_VARIANCE: "warning",
};

const ADJ_TYPES = ["INCREASE", "DECREASE", "WRITEOFF", "OPENING", "COUNT_VARIANCE"] as const;

export default function StockAdjustment() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [viewAdj, setViewAdj] = useState<SAType | null>(null);

  const { data } = useQuery({ queryKey: ["stock-adjustments"], queryFn: () => api.get("/stock-adjustments").then(r => r.data) });
  const { data: items } = useQuery({ queryKey: ["items-all"], queryFn: () => api.get("/items?limit=500").then(r => r.data.data) });
  const { data: branches } = useQuery({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });

  const adjs: SAType[] = data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Stock Adjustments</h1>
          <p className="text-sm text-gray-500">Increase, decrease, write-offs and opening stock</p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus className="h-4 w-4 mr-2" /> New Adjustment
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Adj No.</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>By</TableHead>
                <TableHead>Items</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {adjs.length === 0 ? (
                <TableRow><TableCell colSpan={8}>
                  <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
                    <div className="rounded-full bg-teal-50 p-4"><XCircle className="h-8 w-8 text-teal-400" /></div>
                    <div>
                      <p className="font-semibold text-gray-700 text-base">No stock adjustments yet</p>
                      <p className="text-sm text-gray-400 mt-1">Record stock increases, write-offs, or opening balances</p>
                    </div>
                    <Button size="sm" onClick={() => setShowForm(true)}><Plus className="h-4 w-4" /> New Adjustment</Button>
                  </div>
                </TableCell></TableRow>
              ) : adjs.map(adj => (
                <TableRow key={adj.id}>
                  <TableCell className="font-mono font-medium text-primary">{adj.adjNo}</TableCell>
                  <TableCell>{format(new Date(adj.date), "dd/MM/yyyy")}</TableCell>
                  <TableCell><Badge variant={typeColors[adj.type]}>{adj.type}</Badge></TableCell>
                  <TableCell className="text-gray-600">{adj.reason ?? "—"}</TableCell>
                  <TableCell>{(adj as any).branch?.name}</TableCell>
                  <TableCell>{(adj as any).user?.name ?? "—"}</TableCell>
                  <TableCell>{adj._count?.items ?? 0}</TableCell>
                  <TableCell>
                    <Button size="sm" variant="ghost" onClick={() => api.get(`/stock-adjustments/${adj.id}`).then(r => setViewAdj(r.data))}>
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {showForm && (
        <AdjForm
          items={items ?? []}
          branches={branches ?? []}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); qc.invalidateQueries({ queryKey: ["stock-adjustments"] }); }}
        />
      )}

      {viewAdj && <AdjDetail adj={viewAdj} onClose={() => setViewAdj(null)} />}
    </div>
  );
}

function AdjForm({ items, branches, onClose, onSaved }: {
  items: Item[]; branches: any[]; onClose: () => void; onSaved: () => void;
}) {
  const { toast } = useToast();
  const { data: warehouses } = useQuery({ queryKey: ["warehouses-all"], queryFn: () => api.get("/branches").then(async r => {
    const whs: any[] = [];
    for (const b of r.data) {
      const res = await api.get(`/branches/${b.id}/warehouses`);
      whs.push(...res.data);
    }
    return whs;
  })});

  const { register, control, handleSubmit, formState: { isSubmitting } } = useForm({
    defaultValues: {
      type: "INCREASE", reason: "", branchId: "", notes: "",
      items: [{ itemId: "", warehouseId: "", batchNo: "", expiryDate: "", quantity: 0, costPrice: 0 }],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });

  const onSubmit = async (data: any) => {
    try {
      const payload = {
        ...data,
        items: data.items.map((i: any) => ({
          ...i,
          quantity: Number(i.quantity),
          costPrice: Number(i.costPrice),
        })),
      };
      await api.post("/stock-adjustments", payload);
      toast("Stock adjustment posted");
      onSaved();
    } catch (e: any) { toast(e.message, "error"); }
  };

  return (
    <Dialog title="New Stock Adjustment" onClose={onClose}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm font-medium">Type *</label>
            <select {...register("type")} className="w-full border rounded-lg px-3 py-2 text-sm mt-1">
              {ADJ_TYPES.map(t => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium">Branch *</label>
            <select {...register("branchId", { required: true })} className="w-full border rounded-lg px-3 py-2 text-sm mt-1">
              <option value="">Select branch</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label className="text-sm font-medium">Reason</label>
            <input {...register("reason")} className="w-full border rounded-lg px-3 py-2 text-sm mt-1" placeholder="e.g. Damaged in transit" />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">Items</span>
            <Button type="button" size="sm" variant="outline" onClick={() => append({ itemId: "", warehouseId: "", batchNo: "", expiryDate: "", quantity: 0, costPrice: 0 })}>
              <Plus className="h-3.5 w-3.5 mr-1" /> Add
            </Button>
          </div>
          <div className="space-y-2">
            {fields.map((field, i) => (
              <div key={field.id} className="grid grid-cols-12 gap-2 items-start border rounded-lg p-2 bg-gray-50">
                <div className="col-span-4">
                  <label className="text-xs text-gray-500">Item</label>
                  <select {...register(`items.${i}.itemId`, { required: true })} className="w-full border rounded px-2 py-1.5 text-sm">
                    <option value="">Select item</option>
                    {items.map(it => <option key={it.id} value={it.id}>{it.name}</option>)}
                  </select>
                </div>
                <div className="col-span-3">
                  <label className="text-xs text-gray-500">Warehouse</label>
                  <select {...register(`items.${i}.warehouseId`, { required: true })} className="w-full border rounded px-2 py-1.5 text-sm">
                    <option value="">Warehouse</option>
                    {(warehouses ?? []).map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="text-xs text-gray-500">Qty</label>
                  <input type="number" step="0.01" {...register(`items.${i}.quantity`)} className="w-full border rounded px-2 py-1.5 text-sm" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs text-gray-500">Batch No.</label>
                  <input {...register(`items.${i}.batchNo`)} placeholder="Optional" className="w-full border rounded px-2 py-1.5 text-sm" />
                </div>
                <div className="col-span-1 flex items-end pb-1">
                  {fields.length > 1 && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => remove(i)}>
                      <XCircle className="h-4 w-4 text-red-400" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={isSubmitting}>Post Adjustment</Button>
        </div>
      </form>
    </Dialog>
  );
}

function AdjDetail({ adj, onClose }: { adj: any; onClose: () => void }) {
  return (
    <Dialog title={`Adjustment ${adj.adjNo}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div><span className="text-gray-500">Type:</span> <Badge variant={typeColors[adj.type]}>{adj.type}</Badge></div>
          <div><span className="text-gray-500">Date:</span> {format(new Date(adj.date), "dd MMM yyyy")}</div>
          <div><span className="text-gray-500">Reason:</span> {adj.reason ?? "—"}</div>
          <div><span className="text-gray-500">By:</span> {adj.user?.name ?? "—"}</div>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Item</TableHead><TableHead>Warehouse</TableHead><TableHead>Batch</TableHead><TableHead>Qty</TableHead></TableRow></TableHeader>
          <TableBody>
            {(adj.items ?? []).map((item: any) => (
              <TableRow key={item.id}>
                <TableCell>{item.item?.name}</TableCell>
                <TableCell>{item.warehouse?.name}</TableCell>
                <TableCell className="font-mono text-xs">{item.batchNo ?? "—"}</TableCell>
                <TableCell className={item.quantity < 0 ? "text-red-600 font-medium" : "text-green-600 font-medium"}>
                  {item.quantity > 0 ? "+" : ""}{item.quantity}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Dialog>
  );
}
