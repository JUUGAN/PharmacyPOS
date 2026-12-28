import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import { Plus, Trash2, Package, ChevronLeft, X } from "lucide-react";
import { DatePicker } from "@/components/ui/DatePicker";
import { Button, Input, Select, Field, useToast, Spinner } from "@/components/ui";
import api from "@/lib/api";
import type { Branch } from "@/lib/api";
import { fmtDate, fmt } from "@/lib/utils";

interface SearchItem {
  id: string; code: string; name: string; uom: { id: string; name: string };
  purchaseUomId?: string; purchaseUom?: { id: string; name: string }; purchaseUomQty?: number;
  isBatchManaged: boolean;
  uomGroup?: { lines: { uomId: string; uom: { id: string; name: string; code: string }; factor: number }[] };
}

function ItemSearchInput({
  value, onChange, onItemSelect, placeholder = "Search item...",
}: {
  value: string;
  onChange: (val: string) => void;
  onItemSelect: (item: SearchItem) => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState(value);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data: results = [] } = useQuery<SearchItem[]>({
    queryKey: ["item-search-receipt", q],
    queryFn: () => api.get("/items/search", { params: { q, limit: 15, forPurchase: "1" } }).then(r => r.data),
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
        placeholder={placeholder}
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

interface ReceiptLine {
  itemId: string;
  itemName: string;
  itemCode: string;
  uomFactor: number;
  uomLabel: string;
  uomOptions: { factor: number; label: string }[];
  quantity: number;
  unitCost: number;
  batchNo: string;
  expiryDate: string;
  mfgDate: string;
  isBatchManaged: boolean;
}

const DEFAULT_UOMS = [
  { factor: 1, label: "Pcs" },
  { factor: 12, label: "Box" },
  { factor: 24, label: "Carton" },
];

function emptyLine(): ReceiptLine {
  return { itemId: "", itemName: "", itemCode: "", uomFactor: 1, uomLabel: "Pcs", uomOptions: [], quantity: 1, unitCost: 0, batchNo: "", expiryDate: "", mfgDate: "", isBatchManaged: true };
}

export default function GoodsReceipt() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [urlParams, setUrlParams] = useSearchParams();
  const openRef = urlParams.get("open") ?? "";
  const returnTo: string | undefined = (location.state as any)?.returnTo;
  const returnLabel: string = (location.state as any)?.returnLabel ?? "Back";

  const [branchId, setBranchId] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<ReceiptLine[]>([emptyLine()]);
  const [postedRef, setPostedRef] = useState<{ reference: string; lines: ReceiptLine[] } | null>(null);

  const { data: viewDoc, isLoading: viewLoading } = useQuery({
    queryKey: ["goods-receipt-doc", openRef],
    queryFn: () => api.get(`/inventory/goods-receipt/${openRef}`).then(r => r.data),
    enabled: !!openRef,
  });

  const { data: branches = [] } = useQuery<Branch[]>({
    queryKey: ["branches"],
    queryFn: () => api.get("/branches").then(r => r.data),
  });

  const mutation = useMutation({
    mutationFn: (payload: object) => api.post("/inventory/goods-receipt", payload),
    onSuccess: (res) => {
      toast(`Stock received — ${res.data.reference}`, "success");
      setPostedRef({ reference: res.data.reference, lines: [...lines] });
      setLines([emptyLine()]);
      setReference("");
      setNotes("");
    },
    onError: (e: Error) => toast(e.message, "error"),
  });

  function updateLine(i: number, patch: Partial<ReceiptLine>) {
    setLines(prev => prev.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  }

  function handleItemSelect(i: number, item: SearchItem) {
    const opts: { factor: number; label: string }[] = [{ factor: 1, label: item.uom?.name ?? "Pcs" }];
    if (item.uomGroup?.lines?.length) {
      item.uomGroup.lines.filter(l => l.uomId !== item.uom?.id)
        .forEach(l => opts.push({ factor: l.factor, label: l.uom.name }));
    } else if (item.purchaseUom && item.purchaseUomQty && item.purchaseUomQty > 1) {
      opts.push({ factor: item.purchaseUomQty, label: item.purchaseUom.name });
    }
    updateLine(i, { itemId: item.id, itemName: item.name, itemCode: item.code, isBatchManaged: item.isBatchManaged, uomOptions: opts, uomFactor: 1, uomLabel: opts[0].label });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!branchId) { toast("Select a branch", "error"); return; }
    const invalid = lines.find(l => !l.itemId || l.quantity <= 0);
    if (invalid) { toast("All lines need an item and quantity", "error"); return; }

    mutation.mutate({
      branchId,
      reference: reference || undefined,
      notes: notes || undefined,
      items: lines.map(l => ({
        itemId: l.itemId,
        uomFactor: l.uomFactor,
        quantity: l.quantity,
        unitCost: l.unitCost,
        batchNo: l.batchNo || undefined,
        expiryDate: l.expiryDate || undefined,
        mfgDate: l.mfgDate || undefined,
      })),
    });
  }

  const total = lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold">Goods Receipt</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Directly add stock without a purchase order</p>
        </div>
        {returnTo && (
          <button onClick={() => navigate(returnTo)} className="flex items-center gap-1 text-sm text-teal-600 hover:text-teal-700 font-medium">
            <ChevronLeft size={15} /> {returnLabel}
          </button>
        )}
      </div>

      {/* View receipt dialog */}
      {openRef && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-gray-800">Receipt — {openRef}</h2>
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
                    <td className="px-3 py-2"><button onClick={() => navigate(`/reports/stock-ledger?item=${l.item?.id}`, { state: { returnTo: `/inventory/goods-receipt?open=${openRef}`, returnLabel: "Goods Receipt" } })} className="font-medium text-teal-700 hover:underline text-left">{l.item?.name}</button><div className="text-xs text-gray-400">{l.item?.code}</div></td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-gray-500">{l.batchNo ?? "—"}</td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-700">{l.quantity.toLocaleString("en-KE", { maximumFractionDigits: 3 })}</td>
                    <td className="px-3 py-2 text-right text-gray-600">{l.costPrice != null ? fmt(l.costPrice) : "—"}</td>
                    <td className="px-3 py-2 text-right font-semibold text-gray-800">{l.costPrice != null ? fmt(l.quantity * l.costPrice) : "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="border-t-2 border-gray-200"><td colSpan={4} className="px-3 py-2 text-right text-sm font-semibold text-gray-700">Total</td><td className="px-3 py-2 text-right font-bold text-gray-900">{fmt(viewDoc.lines.reduce((s: number, l: any) => s + (l.quantity * (l.costPrice ?? 0)), 0))}</td></tr></tfoot>
            </table>
          )}
        </div>
      )}

      {/* Posted summary */}
      {postedRef && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-green-800">Stock Posted — {postedRef.reference}</p>
              <p className="text-sm text-green-700">{postedRef.lines.length} line(s) received into stock</p>
            </div>
            <button type="button" onClick={() => setPostedRef(null)} className="text-green-700 hover:text-green-900 text-xs underline">Dismiss</button>
          </div>
          <div className="text-sm divide-y divide-green-100">
            {postedRef.lines.map((l, i) => (
              <div key={i} className="flex justify-between py-1">
                <span>{l.itemName} — {l.uomLabel}</span>
                <span>Qty {l.quantity} · KES {(l.quantity * l.unitCost).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Header */}
        <div className="bg-white rounded-xl border p-4 grid grid-cols-3 gap-4">
          <Field label="Branch" required>
            <Select value={branchId} onChange={e => setBranchId(e.target.value)} required>
              <option value="">Select branch</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
          <Field label="Reference No.">
            <Input value={reference} onChange={e => setReference(e.target.value)} placeholder="Auto-generated if blank" />
          </Field>
          <Field label="Notes">
            <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional notes" />
          </Field>
        </div>

        {/* Lines */}
        <div className="bg-white rounded-xl border overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b">
            <p className="font-medium text-sm">Items</p>
            <Button size="sm" variant="outline" type="button" onClick={() => setLines(prev => [...prev, emptyLine()])}>
              <Plus className="h-3.5 w-3.5" /> Add Line
            </Button>
          </div>
          <div className="grid grid-cols-12 gap-2 px-3 py-1 bg-gray-50 border-b">
            <div className="col-span-4 text-xs font-medium text-muted-foreground">Item / Drug</div>
            <div className="col-span-2 text-xs font-medium text-muted-foreground">UoM</div>
            <div className="col-span-2 text-xs font-medium text-muted-foreground">Qty</div>
            <div className="col-span-2 text-xs font-medium text-muted-foreground">Unit Cost</div>
            <div className="col-span-1 text-xs font-medium text-muted-foreground text-right">Line Total</div>
          </div>

          <div className="divide-y">
            {lines.map((line, i) => (
              <div key={i} className="p-3 space-y-2">
                {/* Row 1: Item + UoM + Qty + Cost */}
                <div className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-4">
                    <ItemSearchInput
                      value={line.itemName}
                      onChange={v => updateLine(i, { itemName: v, itemId: v ? line.itemId : "", itemCode: v ? line.itemCode : "" })}
                      onItemSelect={item => handleItemSelect(i, item)}
                      placeholder="Search drug / item..."
                    />
                    {line.itemCode && <div className="text-xs font-mono text-muted-foreground mt-0.5 pl-1 leading-tight">{line.itemCode}</div>}
                  </div>

                  {/* UoM selector */}
                  <div className="col-span-2">
                    {(() => { const opts = line.uomOptions.length > 0 ? line.uomOptions : DEFAULT_UOMS; return (
                      <Select value={line.uomFactor} onChange={e => {
                        const f = Number(e.target.value);
                        const opt = opts.find(o => o.factor === f);
                        const priceFactor = line.uomFactor > 0 ? f / line.uomFactor : f;
                        updateLine(i, { uomFactor: f, uomLabel: opt?.label ?? "", unitCost: +(line.unitCost * priceFactor).toFixed(2) });
                      }}>
                        {opts.map(o => <option key={o.factor} value={o.factor}>{o.label}</option>)}
                      </Select>
                    ); })()}
                  </div>

                  <div className="col-span-2">
                    <Input
                      type="number" min="0.01" step="0.01" placeholder="Qty"
                      value={line.quantity}
                      onChange={e => updateLine(i, { quantity: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="col-span-2">
                    <Input
                      type="number" min="0" step="0.01" placeholder="Unit Cost"
                      value={line.unitCost}
                      onChange={e => updateLine(i, { unitCost: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="col-span-1 text-right text-sm font-medium text-muted-foreground">
                    {(line.quantity * line.unitCost).toLocaleString("en-KE", { minimumFractionDigits: 2 })}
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

                {/* Row 2: Batch + Expiry (only if batch managed) */}
                {line.isBatchManaged && (
                  <div className="grid grid-cols-3 gap-2 ml-0">
                    <Input
                      placeholder="Batch No."
                      value={line.batchNo}
                      onChange={e => updateLine(i, { batchNo: e.target.value })}
                    />
                    <DatePicker
                      placeholder="Expiry Date"
                      value={line.expiryDate}
                      onChange={v => updateLine(i, { expiryDate: v })}
                    />
                    <DatePicker
                      placeholder="Mfg. Date"
                      value={line.mfgDate}
                      onChange={v => updateLine(i, { mfgDate: v })}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Footer totals */}
          <div className="flex justify-end px-4 py-3 bg-gray-50 border-t">
            <div className="text-sm">
              <span className="text-muted-foreground">Total Value: </span>
              <span className="font-semibold">KES {total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-gray-200 px-4 py-3 flex items-center justify-between shadow-sm">
          <div className="text-sm text-gray-500">
            {lines.filter(l => l.itemId).length} item{lines.filter(l => l.itemId).length !== 1 ? "s" : ""} · Total: <strong className="text-gray-800">KES {total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</strong>
          </div>
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={() => navigate(returnTo ?? "/inventory/goods-receipt")}>Cancel</Button>
            <Button type="submit" loading={mutation.isPending}>
              <Package className="h-4 w-4" /> Post Receipt
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
