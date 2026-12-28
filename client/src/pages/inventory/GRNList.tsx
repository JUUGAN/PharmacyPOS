import { useState, useRef, useEffect } from "react";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, CheckCircle, Truck, Trash2, FileText, ChevronLeft } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import { Button, Input, Select, Field, Dialog, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Badge, EmptyState, Spinner, useToast } from "@/components/ui";
import api from "@/lib/api";
import type { BusinessPartner, Branch } from "@/lib/api";
import { fmt, fmtDate } from "@/lib/utils";

interface SearchItem {
  id: string; code: string; name: string; uom: { id: string; name: string };
  purchaseUomId?: string; purchaseUom?: { id: string; name: string }; purchaseUomQty?: number;
  isBatchManaged: boolean;
  uomGroup?: { lines: { uomId: string; uom: { id: string; name: string; code: string }; factor: number }[] };
}

function ItemSearchInput({
  value, onChange, onItemSelect, placeholder = "Search item...",
}: {
  value: string; onChange: (v: string) => void; onItemSelect: (item: SearchItem) => void; placeholder?: string;
}) {
  const [q, setQ] = useState(value);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data: results = [] } = useQuery<SearchItem[]>({
    queryKey: ["item-search-grn", q],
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
            <button key={item.id} type="button"
              className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 border-b last:border-0"
              onClick={() => { setQ(item.name); onItemSelect(item); setOpen(false); }}>
              <span className="font-medium">{item.name}</span>
              <span className="text-muted-foreground ml-2 text-xs">{item.code} · {item.uom?.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface GRNLine {
  itemId: string; itemName: string; itemCode: string;
  uomFactor: number; uomLabel: string;
  uomOptions: { factor: number; label: string }[];
  quantity: number; unitCost: number;
  batchNo: string; expiryDate: string; mfgDate: string;
  isBatchManaged: boolean;
}

const DEFAULT_UOMS = [
  { factor: 1, label: "Pcs" },
  { factor: 12, label: "Box" },
  { factor: 24, label: "Carton" },
];

function emptyLine(): GRNLine {
  return { itemId: "", itemName: "", itemCode: "", uomFactor: 1, uomLabel: "Pcs", uomOptions: [], quantity: 1, unitCost: 0, batchNo: "", expiryDate: "", mfgDate: "", isBatchManaged: true };
}

interface GRNFormProps { onClose: () => void; onCreated: (id: string) => void; }

function GRNForm({ onClose, onCreated }: GRNFormProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [invoiceRef, setInvoiceRef] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<GRNLine[]>([emptyLine()]);

  const { data: suppliers = [] } = useQuery<BusinessPartner[]>({ queryKey: ["suppliers"], queryFn: () => api.get("/business-partners", { params: { type: "SUPPLIER", limit: 500 } }).then(r => r.data.data) });
  const { data: branches = [] } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });

  const mutation = useMutation({
    mutationFn: (payload: object) => api.post("/inventory/grn", payload),
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["grn"] }); toast("GRN created", "success"); onCreated(res.data.id); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  function updateLine(i: number, patch: Partial<GRNLine>) {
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
    if (!supplierId || !branchId) { toast("Select supplier and branch", "error"); return; }
    if (lines.some(l => !l.itemId)) { toast("All lines need an item", "error"); return; }
    mutation.mutate({
      supplierId, branchId, invoiceRef: invoiceRef || undefined, date: date || undefined, notes: notes || undefined,
      items: lines.map(l => ({
        itemId: l.itemId, uomFactor: l.uomFactor, quantity: l.quantity, unitCost: l.unitCost,
        batchNo: l.batchNo || undefined, expiryDate: l.expiryDate || undefined, mfgDate: l.mfgDate || undefined,
      })),
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Supplier" required>
          <Select value={supplierId} onChange={e => setSupplierId(e.target.value)} required>
            <option value="">Select supplier</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Branch" required>
          <Select value={branchId} onChange={e => setBranchId(e.target.value)} required>
            <option value="">Select branch</option>
            {(branches as Branch[]).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Supplier Invoice Ref"><Input value={invoiceRef} onChange={e => setInvoiceRef(e.target.value)} placeholder="INV-001" /></Field>
        <Field label="Date"><DatePicker value={date} onChange={setDate} /></Field>
      </div>

      {/* Items */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-medium">Items</p>
          <Button size="sm" variant="outline" type="button" onClick={() => setLines(p => [...p, emptyLine()])}>
            <Plus className="h-3.5 w-3.5" /> Add Line
          </Button>
        </div>
        <div className="grid grid-cols-12 gap-2 px-1 mb-1">
          <div className="col-span-4 text-xs font-medium text-muted-foreground">Item / Drug</div>
          <div className="col-span-2 text-xs font-medium text-muted-foreground">UoM</div>
          <div className="col-span-2 text-xs font-medium text-muted-foreground">Qty</div>
          <div className="col-span-3 text-xs font-medium text-muted-foreground">Unit Cost</div>
        </div>
        <div className="space-y-2">
          {lines.map((line, i) => (
            <div key={i} className="border rounded-lg p-3 space-y-2">
              <div className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-4">
                  <ItemSearchInput value={line.itemName} onChange={v => updateLine(i, { itemName: v, itemId: v ? line.itemId : "", itemCode: v ? line.itemCode : "" })} onItemSelect={item => handleItemSelect(i, item)} />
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
                <div className="col-span-3">
                  <Input type="number" min="0" step="0.01" placeholder="Unit Cost" value={line.unitCost} onChange={e => updateLine(i, { unitCost: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="col-span-1 flex justify-end">
                  {lines.length > 1 && <button type="button" onClick={() => setLines(p => p.filter((_, idx) => idx !== i))} className="text-destructive p-1"><Trash2 className="h-4 w-4" /></button>}
                </div>
              </div>
              {line.isBatchManaged && (
                <div className="grid grid-cols-3 gap-2">
                  <Input placeholder="Batch No." value={line.batchNo} onChange={e => updateLine(i, { batchNo: e.target.value })} />
                  <DatePicker value={line.expiryDate} onChange={v => updateLine(i, { expiryDate: v })} placeholder="Expiry" />
                  <DatePicker value={line.mfgDate} onChange={v => updateLine(i, { mfgDate: v })} placeholder="Mfg. Date" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <Field label="Notes"><Input value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={mutation.isPending}>Create GRN</Button>
      </div>
    </form>
  );
}

function GRNDetail({ grnId, onClose }: { grnId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: grn, isLoading } = useQuery({
    queryKey: ["grn", grnId],
    queryFn: () => api.get(`/inventory/grn/${grnId}`).then(r => r.data),
  });
  if (isLoading) return <div className="flex justify-center py-8"><Spinner className="h-6 w-6" /></div>;
  if (!grn) return null;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4 text-sm">
        <div><span className="text-muted-foreground">Supplier:</span> <span className="font-medium">{grn.supplier?.name}</span></div>
        <div><span className="text-muted-foreground">Branch:</span> <span className="font-medium">{grn.branch?.name}</span></div>
        <div><span className="text-muted-foreground">Inv Ref:</span> <span className="font-medium">{grn.invoiceRef ?? "—"}</span></div>
        <div><span className="text-muted-foreground">Date:</span> <span className="font-medium">{fmtDate(grn.date)}</span></div>
        <div><span className="text-muted-foreground">Entered by:</span> <span className="font-medium">{grn.createdBy?.name ?? "—"}</span></div>
        <div><span className="text-muted-foreground">Posted by:</span> <span className="font-medium">{grn.postedBy?.name ?? "—"}</span></div>
      </div>
      <div className="rounded-lg border overflow-x-auto">
        <Table className="min-w-[600px]">
          <TableHeader><TableRow>
            <TableHead>Item</TableHead><TableHead>UoM</TableHead><TableHead>Qty</TableHead>
            <TableHead>Cost</TableHead><TableHead>Batch</TableHead><TableHead>Expiry</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {grn.items?.map((it: any) => (
              <TableRow key={it.id}>
                <TableCell className="font-medium">
                  <button onClick={() => navigate(`/reports/stock-ledger?item=${it.item?.id}`, { state: { returnTo: `/inventory/grn?open=${grn.grnNo}`, returnLabel: "GRN" } })} className="text-left text-teal-700 hover:underline font-medium">{it.item?.name}</button>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{it.item?.uom?.name}</TableCell>
                <TableCell>{it.quantity} {it.uomFactor > 1 ? `× ${it.uomFactor}` : ""}</TableCell>
                <TableCell>{fmt(it.unitCost)}</TableCell>
                <TableCell>{it.batchNo ?? "—"}</TableCell>
                <TableCell>{it.expiryDate ? fmtDate(it.expiryDate) : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {grn.notes && <p className="text-sm text-muted-foreground">Notes: {grn.notes}</p>}
      <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Close</Button></div>
    </div>
  );
}

export default function GRNList() {
  const [searchParams] = useSearchParams();
  const openParam = searchParams.get("open") ?? "";
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo: string | undefined = (location.state as any)?.returnTo;
  const returnLabel: string = (location.state as any)?.returnLabel ?? "Items";
  const [openForm, setOpenForm] = useState(false);
  const [viewGrnId, setViewGrnId] = useState<string | null>(null);
  const [search, setSearch] = useState(() => openParam || "");
  const [autoOpened, setAutoOpened] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const [dateFrom, setDateFrom] = useState(firstOfMonth);
  const [dateTo, setDateTo] = useState(today);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: grns = [], isLoading } = useQuery<any[]>({
    queryKey: ["grn"],
    queryFn: () => api.get("/inventory/grn").then(r => r.data),
  });

  const filtered = grns.filter((g: any) => {
    if (search && !g.grnNo?.toLowerCase().includes(search.toLowerCase()) && !g.supplier?.name?.toLowerCase().includes(search.toLowerCase())) return false;
    if (dateFrom && g.date && g.date.slice(0, 10) < dateFrom) return false;
    if (dateTo && g.date && g.date.slice(0, 10) > dateTo) return false;
    return true;
  });

  useEffect(() => {
    if (openParam && !autoOpened && filtered.length === 1) { setViewGrnId(filtered[0].id); setAutoOpened(true); }
  }, [openParam, filtered, autoOpened]);

  const postMut = useMutation({
    mutationFn: (id: string) => api.post(`/inventory/grn/${id}/post`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["grn"] }); qc.invalidateQueries({ queryKey: ["stock"] }); toast("GRN posted — stock updated", "success"); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const statusColors: Record<string, any> = { DRAFT: "secondary", POSTED: "success", CANCELLED: "destructive" };

  return (
    <div className="space-y-4">
      {returnTo && (
        <button onClick={() => navigate(returnTo)} className="flex items-center gap-1 text-sm text-teal-600 hover:text-teal-700 font-medium">
          <ChevronLeft size={15} /> Back to {returnLabel}
        </button>
      )}
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Input placeholder="Search GRN no. or supplier…" value={search} onChange={e => setSearch(e.target.value)} className="w-64" />
          <div className="flex items-center gap-2 text-sm">
            <span className="text-gray-500">From</span>
            <DatePicker value={dateFrom} onChange={v => setDateFrom(v ?? "")} placeholder="dd / mm / yyyy" />
            <span className="text-gray-500">To</span>
            <DatePicker value={dateTo} onChange={v => setDateTo(v ?? "")} placeholder="dd / mm / yyyy" />
          </div>
          <div className="flex gap-1">
            {[["Today", today, today], ["This month", firstOfMonth, today]] .map(([label, from, to]) => (
              <button key={label} onClick={() => { setDateFrom(from); setDateTo(to); }} className={`px-2 py-1 text-xs rounded border ${dateFrom === from && dateTo === to ? "bg-teal-600 text-white border-teal-600" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}>{label}</button>
            ))}
          </div>
        </div>
        <Button size="sm" onClick={() => setOpenForm(true)}><Plus className="h-4 w-4" />New GRN</Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <div className="rounded-xl border bg-white overflow-x-auto">
          <Table className="min-w-[600px]">
            <TableHeader>
              <TableRow>
                <TableHead>GRN No.</TableHead><TableHead>Date</TableHead>
                <TableHead>Supplier</TableHead><TableHead>Branch</TableHead>
                <TableHead>Invoice Ref</TableHead><TableHead>Items</TableHead>
                <TableHead>Entered By</TableHead><TableHead>Posted By</TableHead>
                <TableHead>Status</TableHead><TableHead className="w-28" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {!filtered.length && (
                <TableRow><TableCell colSpan={10}><EmptyState title="No GRNs yet" icon={Truck} description="Create a goods received note to record stock arrivals" /></TableCell></TableRow>
              )}
              {filtered.map((g: any) => (
                <TableRow key={g.id}>
                  <TableCell className="font-mono text-sm">{g.grnNo}</TableCell>
                  <TableCell>{fmtDate(g.date)}</TableCell>
                  <TableCell className="font-medium">{g.supplier?.name}</TableCell>
                  <TableCell>{g.branch?.name}</TableCell>
                  <TableCell className="text-muted-foreground">{g.invoiceRef ?? "—"}</TableCell>
                  <TableCell>{g._count?.items}</TableCell>
                  <TableCell className="text-sm">{g.createdBy?.name ?? "—"}</TableCell>
                  <TableCell className="text-sm">{g.postedBy?.name ?? "—"}</TableCell>
                  <TableCell><Badge variant={statusColors[g.status]}>{g.status}</Badge></TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setViewGrnId(g.id)} title="View"><FileText className="h-3.5 w-3.5" /></Button>
                      {g.status === "DRAFT" && (
                        <Button size="sm" variant="outline" onClick={() => { if (confirm("Post this GRN? This will update stock.")) postMut.mutate(g.id); }}>
                          <CheckCircle className="h-3.5 w-3.5" />Post
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={openForm} onClose={() => setOpenForm(false)} title="New Goods Received Note" className="w-full max-w-3xl">
        <GRNForm onClose={() => setOpenForm(false)} onCreated={(id) => { setOpenForm(false); setViewGrnId(id); }} />
      </Dialog>

      <Dialog open={!!viewGrnId} onClose={() => setViewGrnId(null)} title="GRN Detail" className="w-full max-w-3xl">
        {viewGrnId && <GRNDetail grnId={viewGrnId} onClose={() => setViewGrnId(null)} />}
      </Dialog>
    </div>
  );
}
