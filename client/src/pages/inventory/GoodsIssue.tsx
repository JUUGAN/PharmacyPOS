import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import { Plus, Trash2, ArrowUpFromLine, ChevronLeft, X } from "lucide-react";
import { Button, Input, Select, Field, useToast, Spinner } from "@/components/ui";
import api from "@/lib/api";
import type { Branch } from "@/lib/api";
import { fmtDate, fmt } from "@/lib/utils";

interface SearchItem {
  id: string; code: string; name: string; uom: { name: string };
}

interface BatchOption {
  id: string; batchNo: string; quantity: number; costPrice: number;
  expiryDate?: string; warehouseId: string;
}

function ItemSearchInput({
  value, onChange, onItemSelect,
}: {
  value: string;
  onChange: (val: string) => void;
  onItemSelect: (item: SearchItem) => void;
}) {
  const [q, setQ] = useState(value);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data: results = [] } = useQuery<SearchItem[]>({
    queryKey: ["item-search-issue", q],
    queryFn: () => api.get("/items/search", { params: { q, limit: 15 } }).then(r => r.data),
    enabled: q.length >= 2,
  });

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <Input
        value={q}
        onChange={e => { setQ(e.target.value); onChange(e.target.value); setOpen(true); }}
        onFocus={() => q.length >= 2 && setOpen(true)}
        placeholder="Search item..."
      />
      {open && results.length > 0 && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border rounded-lg shadow-lg max-h-56 overflow-auto">
          {results.map(item => (
            <button
              key={item.id} type="button"
              className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 border-b last:border-0"
              onClick={() => { setQ(item.name); onItemSelect(item); setOpen(false); }}
            >
              <span className="font-medium">{item.name}</span>
              <span className="text-muted-foreground ml-2 text-xs">{item.code} · {item.uom?.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface IssueLine {
  itemId: string;
  itemName: string;
  batchNo: string;
  batchCost: number;
  batchAvailable: number;
  quantity: number;
  batches: BatchOption[];
  loadingBatches: boolean;
}

function emptyLine(): IssueLine {
  return { itemId: "", itemName: "", batchNo: "", batchCost: 0, batchAvailable: 0, quantity: 1, batches: [], loadingBatches: false };
}

export default function GoodsIssue() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [urlParams, setUrlParams] = useSearchParams();
  const openRef = urlParams.get("open") ?? "";
  const returnTo: string | undefined = (location.state as any)?.returnTo;
  const returnLabel: string = (location.state as any)?.returnLabel ?? "Back";

  const [branchId, setBranchId] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [lines, setLines] = useState<IssueLine[]>([emptyLine()]);
  const [postedRef, setPostedRef] = useState<{ reference: string; lines: IssueLine[] } | null>(null);

  const { data: viewDoc, isLoading: viewLoading } = useQuery({
    queryKey: ["goods-issue-doc", openRef],
    queryFn: () => api.get(`/inventory/goods-issue/${openRef}`).then(r => r.data),
    enabled: !!openRef,
  });

  const { data: branches = [] } = useQuery<Branch[]>({
    queryKey: ["branches"],
    queryFn: () => api.get("/branches").then(r => r.data),
  });

  const mutation = useMutation({
    mutationFn: (payload: object) => api.post("/inventory/goods-issue", payload),
    onSuccess: (res) => {
      toast(`Stock issued — ${res.data.reference}`, "success");
      setPostedRef({ reference: res.data.reference, lines: [...lines] });
      setLines([emptyLine()]);
      setReference("");
      setReason("");
    },
    onError: (e: Error) => toast(e.message, "error"),
  });

  function updateLine(i: number, patch: Partial<IssueLine>) {
    setLines(prev => prev.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  }

  async function handleItemSelect(i: number, item: SearchItem) {
    updateLine(i, { itemId: item.id, itemName: item.name, batchNo: "", batchCost: 0, batchAvailable: 0, batches: [], loadingBatches: true });
    if (branchId) {
      try {
        const res = await api.get(`/inventory/goods-issue/batches/${item.id}`, { params: { branchId } });
        const batches: BatchOption[] = res.data;
        updateLine(i, { batches, loadingBatches: false });
      } catch {
        updateLine(i, { loadingBatches: false });
      }
    } else {
      updateLine(i, { loadingBatches: false });
    }
  }

  function handleBatchSelect(i: number, batchNo: string) {
    const line = lines[i];
    const batch = line.batches.find(b => b.batchNo === batchNo);
    if (batch) {
      updateLine(i, { batchNo, batchCost: batch.costPrice, batchAvailable: batch.quantity });
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!branchId) { toast("Select a branch", "error"); return; }
    const invalid = lines.find(l => !l.itemId || !l.batchNo || l.quantity <= 0);
    if (invalid) { toast("All lines need an item, batch, and quantity", "error"); return; }
    const overStock = lines.find(l => l.quantity > l.batchAvailable);
    if (overStock) { toast(`Quantity exceeds available stock in batch "${overStock.batchNo}"`, "error"); return; }

    mutation.mutate({
      branchId,
      reason: reason || undefined,
      reference: reference || undefined,
      items: lines.map(l => ({
        itemId: l.itemId,
        batchNo: l.batchNo,
        quantity: l.quantity,
        reason: reason || undefined,
      })),
    });
  }

  const totalValue = lines.reduce((s, l) => s + l.quantity * l.batchCost, 0);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold">Goods Issue</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Remove stock for internal use, transfer or write-off</p>
        </div>
        {returnTo && (
          <button onClick={() => navigate(returnTo)} className="flex items-center gap-1 text-sm text-teal-600 hover:text-teal-700 font-medium">
            <ChevronLeft size={15} /> {returnLabel}
          </button>
        )}
      </div>

      {/* View issue dialog */}
      {openRef && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-gray-800">Stock Issue — {openRef}</h2>
              {viewDoc && <p className="text-xs text-gray-500 mt-0.5">{fmtDate(viewDoc.date)} · {viewDoc.warehouse?.name} · {viewDoc.user?.name}</p>}
            </div>
            <button onClick={() => setUrlParams({})} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
          </div>
          {viewLoading && <div className="flex justify-center py-6"><Spinner className="h-6 w-6" /></div>}
          {viewDoc && (
            <table className="w-full text-sm">
              <thead><tr className="bg-gray-50 border-b"><th className="text-left px-3 py-2 text-xs text-gray-500 font-medium">Item</th><th className="text-right px-3 py-2 text-xs text-gray-500 font-medium">Batch</th><th className="text-right px-3 py-2 text-xs text-gray-500 font-medium">Qty (PCS)</th><th className="text-right px-3 py-2 text-xs text-gray-500 font-medium">Unit Cost</th><th className="text-right px-3 py-2 text-xs text-gray-500 font-medium">Line Total</th></tr></thead>
              <tbody>
                {viewDoc.lines.map((l: any) => (
                  <tr key={l.id} className="border-t hover:bg-gray-50">
                    <td className="px-3 py-2"><button onClick={() => navigate(`/reports/stock-ledger?item=${l.item?.id}`, { state: { returnTo: `/inventory/goods-issue?open=${openRef}`, returnLabel: "Goods Issue" } })} className="font-medium text-teal-700 hover:underline text-left">{l.item?.name}</button><div className="text-xs text-gray-400">{l.item?.code}</div></td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-gray-500">{l.batchNo ?? "—"}</td>
                    <td className="px-3 py-2 text-right font-semibold text-red-600">{Math.abs(l.quantity).toLocaleString("en-KE", { maximumFractionDigits: 3 })}</td>
                    <td className="px-3 py-2 text-right text-gray-600">{l.costPrice != null ? fmt(l.costPrice) : "—"}</td>
                    <td className="px-3 py-2 text-right font-semibold text-gray-800">{l.costPrice != null ? fmt(Math.abs(l.quantity) * l.costPrice) : "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="border-t-2 border-gray-200"><td colSpan={4} className="px-3 py-2 text-right text-sm font-semibold text-gray-700">Total</td><td className="px-3 py-2 text-right font-bold text-gray-900">{fmt(viewDoc.lines.reduce((s: number, l: any) => s + Math.abs(l.quantity) * (l.costPrice ?? 0), 0))}</td></tr></tfoot>
            </table>
          )}
        </div>
      )}

      {/* Posted summary */}
      {postedRef && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-orange-800">Stock Issued — {postedRef.reference}</p>
              <p className="text-sm text-orange-700">{postedRef.lines.length} line(s) removed from stock</p>
            </div>
            <button type="button" onClick={() => setPostedRef(null)} className="text-orange-700 hover:text-orange-900 text-xs underline">Dismiss</button>
          </div>
          <div className="text-sm divide-y divide-orange-100">
            {postedRef.lines.map((l, i) => (
              <div key={i} className="flex justify-between py-1">
                <span>{l.itemName} — Batch {l.batchNo || "—"}</span>
                <span>Qty {l.quantity} · KES {(l.quantity * l.batchCost).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="bg-white rounded-xl border p-4 grid grid-cols-3 gap-4">
          <Field label="Branch" required>
            <Select value={branchId} onChange={e => setBranchId(e.target.value)} required>
              <option value="">Select branch</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
          <Field label="Reference No.">
            <Input value={reference} onChange={e => setReference(e.target.value)} placeholder="Auto-generated" />
          </Field>
          <Field label="Reason / Notes">
            <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Internal use, breakage" />
          </Field>
        </div>

        <div className="bg-white rounded-xl border overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b">
            <p className="font-medium text-sm">Items</p>
            <Button size="sm" variant="outline" type="button" onClick={() => setLines(prev => [...prev, emptyLine()])}>
              <Plus className="h-3.5 w-3.5" /> Add Line
            </Button>
          </div>
          <div className="grid grid-cols-12 gap-2 px-3 py-1 bg-gray-50 border-b">
            <div className="col-span-4 text-xs font-medium text-muted-foreground">Item / Drug</div>
            <div className="col-span-3 text-xs font-medium text-muted-foreground">Batch No.</div>
            <div className="col-span-2 text-xs font-medium text-muted-foreground">Qty</div>
            <div className="col-span-2 text-xs font-medium text-muted-foreground">Cost / Unit</div>
          </div>

          <div className="divide-y">
            {lines.map((line, i) => (
              <div key={i} className="p-3">
                <div className="grid grid-cols-12 gap-2 items-center">
                  {/* Item search */}
                  <div className="col-span-4">
                    <ItemSearchInput
                      value={line.itemName}
                      onChange={v => updateLine(i, { itemName: v, itemId: v ? line.itemId : "", batches: [], batchNo: "", batchCost: 0 })}
                      onItemSelect={item => handleItemSelect(i, item)}
                    />
                  </div>

                  {/* Batch picker */}
                  <div className="col-span-3">
                    {line.loadingBatches ? (
                      <div className="text-xs text-muted-foreground px-2">Loading batches...</div>
                    ) : line.itemId && !branchId ? (
                      <div className="text-xs text-amber-600 px-2">Select a branch first</div>
                    ) : line.batches.length === 0 && line.itemId ? (
                      <div className="text-xs text-destructive px-2">No stock available</div>
                    ) : (
                      <Select
                        value={line.batchNo}
                        onChange={e => handleBatchSelect(i, e.target.value)}
                        disabled={!line.itemId}
                      >
                        <option value="">Pick batch</option>
                        {line.batches.map(b => (
                          <option key={b.batchNo} value={b.batchNo}>
                            {b.batchNo} · Qty:{b.quantity.toFixed(0)}
                            {b.expiryDate ? ` · Exp:${new Date(b.expiryDate).toLocaleDateString("en-GB", { month: "short", year: "2-digit" })}` : ""}
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>

                  {/* Qty */}
                  <div className="col-span-2">
                    <Input
                      type="number" min="0.01" step="0.01" placeholder="Qty"
                      value={line.quantity}
                      onChange={e => updateLine(i, { quantity: parseFloat(e.target.value) || 0 })}
                    />
                    {line.batchAvailable > 0 && (
                      <p className="text-xs text-muted-foreground mt-0.5">Avail: {line.batchAvailable}</p>
                    )}
                  </div>

                  {/* Cost (read-only from batch) */}
                  <div className="col-span-2">
                    <Input value={line.batchCost.toFixed(2)} disabled className="bg-gray-50 text-muted-foreground" />
                    <p className="text-xs text-muted-foreground mt-0.5">Cost/unit</p>
                  </div>

                  <div className="col-span-1 flex justify-end">
                    {lines.length > 1 && (
                      <button type="button" onClick={() => setLines(prev => prev.filter((_, idx) => idx !== i))}
                        className="text-destructive hover:text-destructive/80 p-1">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end px-4 py-3 bg-gray-50 border-t">
            <div className="text-sm">
              <span className="text-muted-foreground">Total Issue Value: </span>
              <span className="font-semibold">KES {totalValue.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-gray-200 px-4 py-3 flex items-center justify-between shadow-sm">
          <div className="text-sm text-gray-500">
            {lines.filter(l => l.itemId).length} item{lines.filter(l => l.itemId).length !== 1 ? "s" : ""} · Value: <strong className="text-gray-800">KES {totalValue.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</strong>
          </div>
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={() => navigate(returnTo ?? "/inventory/goods-issue")}>Cancel</Button>
            <Button type="submit" loading={mutation.isPending}>
              <ArrowUpFromLine className="h-4 w-4" /> Post Issue
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
