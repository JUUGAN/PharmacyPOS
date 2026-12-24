import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Plus, Trash2, CheckCircle, Eye, FileText } from "lucide-react";
import { Button, Input, Select, Field, Dialog, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Badge, EmptyState, Spinner, useToast } from "@/components/ui";
import api from "@/lib/api";
import type { BusinessPartner, Branch } from "@/lib/api";
import { fmt, fmtDate } from "@/lib/utils";

interface SearchItem {
  id: string; code: string; name: string; uom: { name: string };
}

function ItemSearchInput({
  value, onChange, onItemSelect,
}: {
  value: string; onChange: (v: string) => void; onItemSelect: (item: SearchItem) => void;
}) {
  const [q, setQ] = useState(value);
  const [open, setOpen] = useState(false);

  // Sync display text when parent sets it (e.g. loading lines from a PO)
  useEffect(() => { setQ(value); }, [value]);
  const ref = useRef<HTMLDivElement>(null);

  const { data: results = [] } = useQuery<SearchItem[]>({
    queryKey: ["item-search-si", q],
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
      <Input value={q} onChange={e => { setQ(e.target.value); onChange(e.target.value); setOpen(true); }}
        onFocus={() => q.length >= 2 && setOpen(true)} placeholder="Search item..." />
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

interface SILine {
  itemId: string; itemName: string; itemCode: string;
  quantity: number; unitCost: number; discount: number; taxRate: number;
  batchNo: string; expiryDate: string; mfgDate: string;
}

function emptyLine(): SILine {
  return { itemId: "", itemName: "", itemCode: "", quantity: 1, unitCost: 0, discount: 0, taxRate: 16, batchNo: "", expiryDate: "", mfgDate: "" };
}

function lineAmount(l: SILine) {
  const base = l.quantity * l.unitCost * (1 - l.discount / 100);
  return base + base * (l.taxRate / 100);
}

interface SIFormProps {
  onClose: () => void;
  onCreated?: (id: string) => void;
  initialPoId?: string;
}

function SIForm({ onClose, onCreated, initialPoId }: SIFormProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [poId, setPoId] = useState(initialPoId ?? "");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<SILine[]>([emptyLine()]);

  const { data: suppliers = [] } = useQuery<BusinessPartner[]>({ queryKey: ["suppliers"], queryFn: () => api.get("/business-partners", { params: { type: "SUPPLIER", limit: 500 } }).then(r => r.data.data) });
  const { data: branches = [] } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });
  const { data: poList = [] } = useQuery({ queryKey: ["purchase-orders-list"], queryFn: () => api.get("/purchase-orders").then(r => r.data?.data ?? []) });

  // Load from PO when poId changes
  const { data: poData } = useQuery({
    queryKey: ["po-for-si", poId],
    queryFn: () => api.get(`/supplier-invoices/from-po/${poId}`).then(r => r.data),
    enabled: !!poId,
  });
  useEffect(() => {
    if (!poData) return;
    setSupplierId((poData as any).supplierId ?? "");
    setLines((poData as any).items?.map((it: any) => ({
      itemId: it.itemId, itemName: it.item?.name ?? "", itemCode: it.item?.code ?? "",
      quantity: it.quantity, unitCost: it.unitCost, discount: 0, taxRate: 16,
      batchNo: "", expiryDate: "", mfgDate: "",
    })) ?? [emptyLine()]);
  }, [poData]);

  const mutation = useMutation({
    mutationFn: (payload: object) => api.post("/supplier-invoices", payload),
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["supplier-invoices"] }); toast("Supplier invoice created", "success"); onClose(); onCreated?.(res.data.id); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  function updateLine(i: number, patch: Partial<SILine>) {
    setLines(prev => prev.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  }

  const subTotal = lines.reduce((s, l) => s + l.quantity * l.unitCost * (1 - l.discount / 100), 0);
  const taxTotal = lines.reduce((s, l) => { const base = l.quantity * l.unitCost * (1 - l.discount / 100); return s + base * (l.taxRate / 100); }, 0);
  const total = subTotal + taxTotal;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierId || !branchId) { toast("Select supplier and branch", "error"); return; }
    if (lines.some(l => !l.itemId)) { toast("All lines need an item", "error"); return; }
    mutation.mutate({
      supplierId, branchId, poId: poId || undefined,
      date: date || undefined, dueDate: dueDate || undefined, notes: notes || undefined,
      items: lines.map(l => ({ itemId: l.itemId, quantity: l.quantity, unitCost: l.unitCost, discount: l.discount, taxRate: l.taxRate, batchNo: l.batchNo || undefined, expiryDate: l.expiryDate || undefined, mfgDate: l.mfgDate || undefined })),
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
      <div className="grid grid-cols-3 gap-4">
        <Field label="From LPO (optional)">
          <Select value={poId} onChange={e => setPoId(e.target.value)}>
            <option value="">— None —</option>
            {(poList as any[]).filter(p => ["DRAFT", "SUBMITTED", "RECEIVED", "PARTIAL"].includes(p.status)).map((p: any) => (
              <option key={p.id} value={p.id}>{p.poNo} · {p.supplier?.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Invoice Date">
          <Input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </Field>
        <Field label="Due Date">
          <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
        </Field>
      </div>

      {/* Lines */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-medium">Invoice Items</p>
          <Button size="sm" variant="outline" type="button" onClick={() => setLines(p => [...p, emptyLine()])}>
            <Plus className="h-3.5 w-3.5" /> Add Line
          </Button>
        </div>
        <div className="grid grid-cols-12 gap-2 px-2 mb-1">
          <div className="col-span-4 text-xs font-medium text-muted-foreground">Item / Drug</div>
          <div className="col-span-2 text-xs font-medium text-muted-foreground">Qty</div>
          <div className="col-span-2 text-xs font-medium text-muted-foreground">Unit Cost</div>
          <div className="col-span-1 text-xs font-medium text-muted-foreground">Disc %</div>
          <div className="col-span-1 text-xs font-medium text-muted-foreground">VAT %</div>
          <div className="col-span-1 text-xs font-medium text-muted-foreground text-right">Amount</div>
        </div>
        <div className="space-y-2">
          {lines.map((line, i) => (
            <div key={i} className="border rounded-lg p-2">
              <div className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-4">
                  <ItemSearchInput
                    value={line.itemName}
                    onChange={v => updateLine(i, { itemName: v, itemId: v ? line.itemId : "", itemCode: v ? line.itemCode : "" })}
                    onItemSelect={item => updateLine(i, { itemId: item.id, itemName: item.name, itemCode: item.code })}
                  />
                  {line.itemCode && <div className="text-xs font-mono text-muted-foreground mt-0.5 pl-1 leading-tight">{line.itemCode}</div>}
                </div>
                <div className="col-span-2">
                  <Input type="number" min="0.01" step="0.01" placeholder="Qty"
                    value={line.quantity} onChange={e => updateLine(i, { quantity: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="col-span-2">
                  <Input type="number" min="0" step="0.01" placeholder="Cost"
                    value={line.unitCost} onChange={e => updateLine(i, { unitCost: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="col-span-1">
                  <Input type="number" min="0" max="100" placeholder="Disc%"
                    value={line.discount} onChange={e => updateLine(i, { discount: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="col-span-1">
                  <Input type="number" min="0" max="100" placeholder="VAT%"
                    value={line.taxRate} onChange={e => updateLine(i, { taxRate: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="col-span-1 text-right text-sm font-medium text-muted-foreground">
                  {fmt(lineAmount(line))}
                </div>
                <div className="col-span-1 flex justify-end">
                  {lines.length > 1 && (
                    <button type="button" onClick={() => setLines(p => p.filter((_, idx) => idx !== i))}
                      className="text-destructive p-1"><Trash2 className="h-4 w-4" /></button>
                  )}
                </div>
              </div>
              {/* Batch details — shown when converting from an LPO */}
              {!!poId && (
                <div className="mt-1.5 pt-1.5 border-t border-dashed">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Batch Details</p>
                  <div className="grid grid-cols-3 gap-2">
                    <Input placeholder="Batch No. *" value={line.batchNo} onChange={e => updateLine(i, { batchNo: e.target.value })} />
                    <Input type="date" title="Expiry Date" value={line.expiryDate} onChange={e => updateLine(i, { expiryDate: e.target.value })} />
                    <Input type="date" title="Mfg. Date" value={line.mfgDate} onChange={e => updateLine(i, { mfgDate: e.target.value })} />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Totals */}
      <div className="flex justify-end">
        <div className="text-sm space-y-1 w-56">
          <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{fmt(subTotal)}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">VAT</span><span>{fmt(taxTotal)}</span></div>
          <div className="flex justify-between font-semibold border-t pt-1"><span>Total</span><span>{fmt(total)}</span></div>
        </div>
      </div>

      <Field label="Notes"><Input value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={mutation.isPending}>Create Invoice</Button>
      </div>
    </form>
  );
}

function SIDetail({ siId, onClose }: { siId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: si, isLoading } = useQuery({
    queryKey: ["supplier-invoice", siId],
    queryFn: () => api.get(`/supplier-invoices/${siId}`).then(r => r.data),
  });
  if (isLoading) return <div className="flex justify-center py-8"><Spinner className="h-6 w-6" /></div>;
  if (!si) return null;
  const hasChain = si.po || si.baseSI || (si.apCreditMemos?.length > 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4 text-sm">
        <div><span className="text-muted-foreground">Supplier:</span> <span className="font-medium">{si.supplier?.name}</span></div>
        <div><span className="text-muted-foreground">Branch:</span> <span className="font-medium">{si.branch?.name}</span></div>
        <div><span className="text-muted-foreground">LPO Ref:</span> <span className="font-medium">{si.po?.poNo ?? "—"}</span></div>
        <div><span className="text-muted-foreground">Date:</span> <span className="font-medium">{fmtDate(si.date)}</span></div>
        <div><span className="text-muted-foreground">Due:</span> <span className="font-medium">{si.dueDate ? fmtDate(si.dueDate) : "—"}</span></div>
        <div><span className="text-muted-foreground">Entered by:</span> <span className="font-medium">{si.createdBy?.name ?? "—"}</span></div>
        <div><span className="text-muted-foreground">Posted by:</span> <span className="font-medium">{si.postedBy?.name ?? "—"}</span></div>
      </div>
      <div className="rounded-lg border overflow-hidden">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Item</TableHead><TableHead>Qty</TableHead><TableHead>Cost</TableHead>
            <TableHead>Disc%</TableHead><TableHead>VAT%</TableHead><TableHead>Amount</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {si.items?.map((it: any) => (
              <TableRow key={it.id}>
                <TableCell className="font-medium">{it.item?.name}</TableCell>
                <TableCell>{it.quantity}</TableCell>
                <TableCell>{fmt(it.unitCost)}</TableCell>
                <TableCell>{it.discount}%</TableCell>
                <TableCell>{it.taxRate}%</TableCell>
                <TableCell>{fmt(it.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex justify-end gap-6 text-sm border-t pt-3">
        <div><span className="text-muted-foreground">Subtotal: </span><span>{fmt(si.subTotal)}</span></div>
        <div><span className="text-muted-foreground">VAT: </span><span>{fmt(si.taxAmount)}</span></div>
        <div className="font-semibold"><span>Total: </span><span>{fmt(si.total)}</span></div>
      </div>
      {si.notes && <p className="text-sm text-muted-foreground">Notes: {si.notes}</p>}
      {hasChain && (
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Document Chain</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {si.po && (
              <span className="bg-purple-50 border border-purple-200 text-purple-700 rounded-lg px-3 py-2 font-mono">
                📋 LPO: {si.po.poNo}
              </span>
            )}
            {si.po && <span className="text-gray-300 font-bold">→</span>}
            {si.baseSI ? (
              <>
                <button onClick={() => { onClose(); navigate(`/purchasing/supplier-invoices?open=${si.baseSI.invoiceNo}`); }}
                  className="bg-blue-50 border border-blue-200 text-blue-700 rounded-lg px-3 py-2 font-mono hover:bg-blue-100 transition">
                  🧾 Base: {si.baseSI.invoiceNo}
                </button>
                <span className="text-gray-300 font-bold">→</span>
                <span className="bg-orange-50 border border-orange-200 text-orange-700 rounded-lg px-3 py-2 font-mono font-semibold">
                  📝 This Memo: {si.invoiceNo}
                </span>
              </>
            ) : (
              <span className="bg-orange-50 border border-orange-200 text-orange-700 rounded-lg px-3 py-2 font-mono font-semibold">
                🧾 This Invoice: {si.invoiceNo}
              </span>
            )}
            {(si.apCreditMemos ?? []).map((cm: any) => (
              <span key={cm.id} className="flex items-center gap-2">
                <span className="text-gray-300 font-bold">→</span>
                <button onClick={() => { onClose(); navigate(`/purchasing/ap-credit-memos?open=${cm.invoiceNo}`); }}
                  className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 font-mono hover:bg-red-100 transition">
                  📋 Memo: {cm.invoiceNo}
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Close</Button></div>
    </div>
  );
}

const statusColors: Record<string, any> = { DRAFT: "secondary", POSTED: "success", CANCELLED: "destructive" };
const payColors: Record<string, any> = { UNPAID: "secondary", PARTIAL: "warning", PAID: "success" };

export default function SupplierInvoices() {
  const [searchParams] = useSearchParams();
  const initialPoId = searchParams.get("poId") ?? undefined;
  const openParam = searchParams.get("open") ?? "";
  const [openForm, setOpenForm] = useState(!!initialPoId);
  const [viewId, setViewId] = useState<string | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const [status, setStatus] = useState("ALL");
  const [payStatus, setPayStatus] = useState("ALL");
  const [search, setSearch] = useState(() => openParam || "");
  const [dSearch, setDSearch] = useState(() => openParam || "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [autoOpened, setAutoOpened] = useState(false);

  useEffect(() => { const t = setTimeout(() => setDSearch(search), 300); return () => clearTimeout(t); }, [search]);

  const qparams = new URLSearchParams();
  if (status !== "ALL") qparams.set("status", status);
  if (dSearch) qparams.set("search", dSearch);
  if (dateFrom) qparams.set("dateFrom", dateFrom);
  if (dateTo) qparams.set("dateTo", dateTo);
  qparams.set("limit", "100");

  const { data: invoices = [], isLoading } = useQuery<any[]>({
    queryKey: ["supplier-invoices", status, payStatus, dSearch, dateFrom, dateTo],
    queryFn: () => api.get(`/supplier-invoices?${qparams.toString()}`).then(r => r.data),
  });

  const filtered = payStatus !== "ALL" ? invoices.filter((si: any) => si.paymentStatus === payStatus) : invoices;

  // Auto-open from URL ?open= param
  useEffect(() => {
    if (openParam && !autoOpened && filtered.length === 1) {
      setViewId(filtered[0].id);
      setAutoOpened(true);
    }
  }, [openParam, filtered, autoOpened]);

  const postMut = useMutation({
    mutationFn: (id: string) => api.post(`/supplier-invoices/${id}/post`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["supplier-invoices"] }); toast("Invoice posted", "success"); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const STATUS_OPTS = ["ALL", "POSTED", "DRAFT", "CANCELLED"];
  const PAY_OPTS = ["ALL", "UNPAID", "PARTIAL", "PAID"];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Supplier Invoices</h1>
          <p className="text-sm text-muted-foreground">{filtered.length} invoices</p>
        </div>
        <Button size="sm" onClick={() => setOpenForm(true)}><Plus className="h-4 w-4" />New Invoice</Button>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {STATUS_OPTS.map(s => (
            <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${status === s ? "bg-white shadow text-orange-700" : "text-gray-500 hover:text-gray-700"}`}>{s}</button>
          ))}
        </div>
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {PAY_OPTS.map(s => (
            <button key={s} onClick={() => setPayStatus(s)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${payStatus === s ? "bg-white shadow text-orange-700" : "text-gray-500 hover:text-gray-700"}`}>{s}</button>
          ))}
        </div>
        <div className="relative">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs">🔍</span>
          <input className="pl-7 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm w-48 focus:outline-none focus:ring-2 focus:ring-orange-400" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <input type="date" className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        <span className="text-gray-400 text-sm">to</span>
        <input type="date" className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        {(dateFrom || dateTo) && <button onClick={() => { setDateFrom(""); setDateTo(""); }} className="text-xs text-gray-400 hover:text-red-500">Clear</button>}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <div className="rounded-xl border bg-white overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice No.</TableHead><TableHead>Supplier</TableHead>
                <TableHead>Date</TableHead><TableHead>Due</TableHead>
                <TableHead>Total</TableHead><TableHead>Status</TableHead>
                <TableHead>Payment</TableHead><TableHead>Entered By</TableHead>
                <TableHead className="w-28" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {!filtered.length && (
                <TableRow><TableCell colSpan={9}><EmptyState title="No supplier invoices" icon={FileText} description="Create a supplier invoice from a purchase order or directly" /></TableCell></TableRow>
              )}
              {filtered.map((si: any) => (
                <TableRow key={si.id}>
                  <TableCell className="font-mono text-sm">{si.invoiceNo}</TableCell>
                  <TableCell className="font-medium">{si.supplier?.name}</TableCell>
                  <TableCell>{fmtDate(si.date)}</TableCell>
                  <TableCell className={si.dueDate && new Date(si.dueDate) < new Date() && si.paymentStatus !== "PAID" ? "text-destructive font-medium" : ""}>{si.dueDate ? fmtDate(si.dueDate) : "—"}</TableCell>
                  <TableCell>{fmt(si.total)}</TableCell>
                  <TableCell><Badge variant={statusColors[si.status]}>{si.status}</Badge></TableCell>
                  <TableCell><Badge variant={payColors[si.paymentStatus]}>{si.paymentStatus}</Badge></TableCell>
                  <TableCell className="text-sm">{si.createdBy?.name ?? "—"}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" title="View" onClick={() => setViewId(si.id)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {si.status === "DRAFT" && (
                        <Button size="sm" variant="outline" onClick={() => { if (confirm("Post this supplier invoice?")) postMut.mutate(si.id); }}>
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

      <Dialog open={openForm} onClose={() => setOpenForm(false)} title="New Supplier Invoice" className="w-full max-w-4xl">
        <SIForm onClose={() => setOpenForm(false)} onCreated={(id) => { setOpenForm(false); setViewId(id); }} initialPoId={initialPoId} />
      </Dialog>

      <Dialog open={!!viewId} onClose={() => setViewId(null)} title="Supplier Invoice Detail" className="w-full max-w-3xl">
        {viewId && <SIDetail siId={viewId} onClose={() => setViewId(null)} />}
      </Dialog>
    </div>
  );
}
