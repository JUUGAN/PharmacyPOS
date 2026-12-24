import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Eye, Send, XCircle, FileText, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import api, { PurchaseOrder, BusinessPartner } from "@/lib/api";
import { Button, Badge, Card, CardContent, Dialog, Input, Select, Field, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, EmptyState, useToast } from "@/components/ui";
import { fmt } from "@/lib/utils";

const statusColors: Record<string, "success" | "warning" | "destructive" | "default"> = {
  DRAFT: "default", SUBMITTED: "warning", PARTIAL: "warning", RECEIVED: "success", CANCELLED: "destructive",
};

interface SearchItem {
  id: string; code: string; name: string; uom: { id: string; name: string };
  purchaseUomId?: string; purchaseUom?: { id: string; name: string }; purchaseUomQty?: number;
  uomGroup?: { lines: { uomId: string; uom: { id: string; name: string; code: string }; factor: number }[] };
}

interface POLine {
  itemId: string; itemName: string; itemCode: string;
  uomFactor: number; uomLabel: string; uomOptions: { factor: number; label: string }[];
  quantity: number; unitCost: number;
}

const DEFAULT_UOMS = [
  { factor: 1, label: "Pcs" },
  { factor: 12, label: "Box" },
  { factor: 24, label: "Carton" },
];

function emptyLine(): POLine {
  return { itemId: "", itemName: "", itemCode: "", uomFactor: 1, uomLabel: "Pcs", uomOptions: [], quantity: 1, unitCost: 0 };
}

function ItemSearchInput({ value, onChange, onItemSelect }: {
  value: string; onChange: (v: string) => void; onItemSelect: (item: SearchItem) => void;
}) {
  const [q, setQ] = useState(value);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data: results = [] } = useQuery<SearchItem[]>({
    queryKey: ["item-search-po", q],
    queryFn: () => api.get("/items/search", { params: { q, limit: 15, forPurchase: "1" } }).then(r => r.data),
    enabled: q.length >= 2,
  });
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div ref={ref} className="relative">
      <Input value={q} onChange={e => { setQ(e.target.value); onChange(e.target.value); setOpen(true); }}
        onFocus={() => q.length >= 2 && setOpen(true)} placeholder="Search item..." />
      {open && results.length > 0 && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border rounded-lg shadow-lg max-h-56 overflow-auto">
          {results.map(it => (
            <button key={it.id} type="button"
              className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 border-b last:border-0"
              onClick={() => { setQ(it.name); onItemSelect(it); setOpen(false); }}>
              <span className="font-medium">{it.name}</span>
              <span className="text-muted-foreground ml-2 text-xs">{it.code} · {it.uom?.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PurchaseOrders() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [viewPO, setViewPO] = useState<PurchaseOrder | null>(null);

  const { data: posData } = useQuery({ queryKey: ["purchase-orders"], queryFn: () => api.get("/purchase-orders").then(r => r.data) });
  const { data: suppliers = [] } = useQuery<BusinessPartner[]>({ queryKey: ["suppliers"], queryFn: () => api.get("/business-partners", { params: { type: "SUPPLIER", limit: 200 } }).then(r => r.data.data) });
  const { data: branches = [] } = useQuery<any[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });

  const submitPO = useMutation({
    mutationFn: (id: string) => api.post(`/purchase-orders/${id}/submit`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["purchase-orders"] }); toast("PO submitted", "success"); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const cancelPO = useMutation({
    mutationFn: (id: string) => api.post(`/purchase-orders/${id}/cancel`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["purchase-orders"] }); toast("PO cancelled"); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const pos: PurchaseOrder[] = posData?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Purchase Orders (LPO)</h1>
          <p className="text-sm text-gray-500">{posData?.total ?? 0} orders total</p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus className="h-4 w-4 mr-2" /> New LPO
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO No.</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Expected</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pos.length === 0 ? (
                <TableRow><TableCell colSpan={7}><EmptyState title="No purchase orders" /></TableCell></TableRow>
              ) : pos.map(po => (
                <TableRow key={po.id}>
                  <TableCell className="font-mono font-medium text-primary">{po.poNo}</TableCell>
                  <TableCell>{po.supplier?.name}</TableCell>
                  <TableCell>{format(new Date(po.date), "dd/MM/yyyy")}</TableCell>
                  <TableCell>{po.expectedDate ? format(new Date(po.expectedDate), "dd/MM/yyyy") : "—"}</TableCell>
                  <TableCell>{po._count?.items ?? 0}</TableCell>
                  <TableCell><Badge variant={statusColors[po.status] ?? "default"}>{po.status}</Badge></TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" title="View" onClick={() => api.get(`/purchase-orders/${po.id}`).then(r => setViewPO(r.data))}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {po.status === "DRAFT" && (
                        <Button size="sm" variant="ghost" title="Submit PO" onClick={() => submitPO.mutate(po.id)}>
                          <Send className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {["SUBMITTED", "RECEIVED", "PARTIAL"].includes(po.status) && (
                        <Button size="sm" variant="ghost" title="Create Supplier Invoice"
                          onClick={() => navigate(`/purchasing/supplier-invoices?poId=${po.id}`)}>
                          <FileText className="h-3.5 w-3.5 text-primary" />
                        </Button>
                      )}
                      {["DRAFT", "SUBMITTED"].includes(po.status) && (
                        <Button size="sm" variant="ghost" title="Cancel PO" onClick={() => { if (confirm("Cancel this PO?")) cancelPO.mutate(po.id); }}>
                          <XCircle className="h-3.5 w-3.5 text-red-500" />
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

      {showForm && (
        <POForm
          suppliers={suppliers}
          branches={branches}
          onClose={() => setShowForm(false)}
          onSaved={(id) => {
            setShowForm(false);
            qc.invalidateQueries({ queryKey: ["purchase-orders"] });
            api.get(`/purchase-orders/${id}`).then(r => setViewPO(r.data));
          }}
        />
      )}

      {viewPO && <PODetail po={viewPO} onClose={() => setViewPO(null)} />}
    </div>
  );
}

function POForm({ suppliers, branches, onClose, onSaved }: {
  suppliers: BusinessPartner[]; branches: any[];
  onClose: () => void; onSaved: (id: string) => void;
}) {
  const { toast } = useToast();
  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<POLine[]>([emptyLine()]);
  const [submitting, setSubmitting] = useState(false);

  function updateLine(i: number, patch: Partial<POLine>) {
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
    updateLine(i, { itemId: item.id, itemName: item.name, itemCode: item.code, uomOptions: opts, uomFactor: 1, uomLabel: opts[0].label });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierId || !branchId) { toast("Select supplier and branch", "error"); return; }
    if (lines.some(l => !l.itemId)) { toast("All lines need an item", "error"); return; }
    setSubmitting(true);
    try {
      const res = await api.post("/purchase-orders", {
        supplierId, branchId, expectedDate: expectedDate || undefined, notes: notes || undefined,
        items: lines.map(l => ({ itemId: l.itemId, quantity: l.quantity * l.uomFactor, unitCost: l.unitCost })),
      });
      toast("Purchase order created", "success");
      onSaved(res.data.id);
    } catch (e: any) { toast(e.response?.data?.error || e.message || "Failed", "error"); }
    finally { setSubmitting(false); }
  }

  const total = lines.reduce((s, l) => s + l.quantity * l.uomFactor * l.unitCost, 0);

  return (
    <Dialog open={true} title="New Purchase Order (LPO)" onClose={onClose} className="w-full max-w-3xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Supplier" required>
            <Select value={supplierId} onChange={e => setSupplierId(e.target.value)} required>
              <option value="">Select supplier</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Branch" required>
            <Select value={branchId} onChange={e => setBranchId(e.target.value)} required>
              <option value="">Select branch</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
          <Field label="Expected Date">
            <Input type="date" value={expectedDate} onChange={e => setExpectedDate(e.target.value)} />
          </Field>
          <Field label="Notes">
            <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional notes" />
          </Field>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">Order Items</span>
            <Button type="button" size="sm" variant="outline" onClick={() => setLines(p => [...p, emptyLine()])}>
              <Plus className="h-3.5 w-3.5 mr-1" /> Add Item
            </Button>
          </div>
          <div className="grid grid-cols-12 gap-2 px-1 mb-1">
            <div className="col-span-5 text-xs font-medium text-muted-foreground">Item / Drug</div>
            <div className="col-span-2 text-xs font-medium text-muted-foreground">UoM</div>
            <div className="col-span-2 text-xs font-medium text-muted-foreground">Qty</div>
            <div className="col-span-2 text-xs font-medium text-muted-foreground">Unit Cost</div>
          </div>
          <div className="space-y-2">
            {lines.map((line, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-5">
                  <ItemSearchInput value={line.itemName} onChange={v => updateLine(i, { itemName: v, itemId: v ? line.itemId : "", itemCode: v ? line.itemCode : "" })} onItemSelect={it => handleItemSelect(i, it)} />
                  {line.itemCode && <div className="text-xs font-mono text-muted-foreground mt-0.5 pl-1 leading-tight">{line.itemCode}</div>}
                </div>
                <div className="col-span-2">
                  {(() => { const opts = line.uomOptions.length > 0 ? line.uomOptions : DEFAULT_UOMS; return (
                    <Select value={line.uomFactor} onChange={e => { const f = Number(e.target.value); const opt = opts.find(o => o.factor === f); updateLine(i, { uomFactor: f, uomLabel: opt?.label ?? "" }); }}>
                      {opts.map(o => <option key={o.factor} value={o.factor}>{o.label}</option>)}
                    </Select>
                  ); })()}
                </div>
                <div className="col-span-2">
                  <Input type="number" min="0.01" step="0.01" placeholder="Qty" value={line.quantity} onChange={e => updateLine(i, { quantity: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="col-span-2">
                  <Input type="number" min="0" step="0.01" placeholder="Cost" value={line.unitCost} onChange={e => updateLine(i, { unitCost: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="col-span-1 flex justify-end">
                  {lines.length > 1 && <button type="button" onClick={() => setLines(p => p.filter((_, idx) => idx !== i))} className="text-destructive p-1"><Trash2 className="h-4 w-4" /></button>}
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end text-sm font-medium mt-2 text-gray-700">
            Total: KES {fmt(total)}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={submitting}>Create LPO</Button>
        </div>
      </form>
    </Dialog>
  );
}

function PODetail({ po, onClose }: { po: PurchaseOrder; onClose: () => void }) {
  return (
    <Dialog open={true} title={`Purchase Order ${po.poNo}`} onClose={onClose} className="w-full max-w-3xl">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div><span className="text-gray-500">Supplier:</span> <span className="font-medium">{po.supplier?.name}</span></div>
          <div><span className="text-gray-500">Status:</span> <Badge variant={statusColors[po.status] ?? "default"}>{po.status}</Badge></div>
          <div><span className="text-gray-500">Date:</span> <span>{po.date ? format(new Date(po.date), "dd MMM yyyy") : "—"}</span></div>
          <div><span className="text-gray-500">Expected:</span> <span>{po.expectedDate ? format(new Date(po.expectedDate), "dd MMM yyyy") : "—"}</span></div>
        </div>
        <Table>
          <TableHeader><TableRow>
            <TableHead>Item</TableHead><TableHead>Qty</TableHead><TableHead>Unit Cost</TableHead>
            <TableHead>Total</TableHead><TableHead>Received</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {(po.items ?? []).map(item => (
              <TableRow key={item.id}>
                <TableCell>{item.item?.name}</TableCell>
                <TableCell>{item.quantity} {item.item?.uom?.code}</TableCell>
                <TableCell>KES {item.unitCost.toFixed(2)}</TableCell>
                <TableCell>KES {(item.quantity * item.unitCost).toFixed(2)}</TableCell>
                <TableCell>{item.received}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {po.notes && <p className="text-sm text-gray-500">Notes: {po.notes}</p>}
      </div>
    </Dialog>
  );
}
