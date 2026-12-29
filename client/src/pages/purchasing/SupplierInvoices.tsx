import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import { DateRangeFilter } from "../../components/DateRangeFilter";
import { Plus, Eye, CheckCircle, FileText, ChevronLeft, Printer } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";
import { DocLine, APLineRow, AddItemRow, DocSummaryBar, computeTotals } from "../../components/DocLineRow";
import { printSupplierInvoiceA4 } from "../../lib/printTemplates";
import { usePrintSettings } from "../../hooks/usePrintSettings";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Supplier { id: string; code: string; name: string; }
interface Branch { id: string; code: string; name: string; }

interface SI {
  id: string; invoiceNo: string; status: string; paymentStatus: string;
  supplierId: string; supplier?: { name: string; code: string };
  branchId: string; branch?: { name: string };
  date: string; dueDate?: string; total: number; subTotal?: number; taxAmount?: number;
  notes?: string; createdBy?: { name: string }; postedBy?: { name: string };
  items?: Array<{ id: string; item?: { name: string; code: string }; quantity: number; unitCost: number; discount: number; taxRate: number; amount: number; batchNo?: string; expiryDate?: string; mfgDate?: string }>;
  po?: { id: string; poNo: string };
  baseSI?: { id: string; invoiceNo: string };
  apCreditMemos?: Array<{ id: string; invoiceNo: string }>;
}

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  POSTED: "bg-green-100 text-green-700",
  CANCELLED: "bg-red-100 text-red-700",
};
const PAY_COLORS: Record<string, string> = {
  UNPAID: "bg-red-100 text-red-700",
  PARTIAL: "bg-amber-100 text-amber-700",
  PAID: "bg-green-100 text-green-700",
};
function StatusBadge({ status, colors }: { status: string; colors: Record<string, string> }) {
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${colors[status] ?? "bg-gray-100 text-gray-600"}`}>{status}</span>;
}
function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }
function fmtDate(d: string) { return new Date(d).toLocaleDateString("en-KE"); }

// ─── Supplier Invoice Editor (full-page) ──────────────────────────────────────

function SIEditor({ onClose, initialPoId }: { onClose: () => void; initialPoId?: string }) {
  const qc = useQueryClient();

  const { data: suppliers } = useQuery<Supplier[]>({ queryKey: ["bp-suppliers"], queryFn: () => api.get("/business-partners?type=SUPPLIER&limit=500").then(r => r.data.data) });
  const { data: branches } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });
  const { data: poList = [] } = useQuery<any[]>({ queryKey: ["purchase-orders-list"], queryFn: () => api.get("/purchase-orders").then(r => r.data?.data ?? []) });

  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [poId, setPoId] = useState(initialPoId ?? "");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [supplierQ, setSupplierQ] = useState("");
  const [showSupplierDrop, setShowSupplierDrop] = useState(false);
  const [lines, setLines] = useState<DocLine[]>([]);
  const [flashItemId, setFlashItemId] = useState<string | null>(null);
  function handleDuplicate(itemId: string) { setFlashItemId(itemId); setTimeout(() => setFlashItemId(null), 1200); }

  useEffect(() => { if (!branchId && branches?.[0]?.id) setBranchId(branches[0].id); }, [branches?.[0]?.id]);

  // Load from PO
  const { data: poData } = useQuery({
    queryKey: ["po-for-si", poId],
    queryFn: () => api.get(`/supplier-invoices/from-po/${poId}`).then(r => r.data),
    enabled: !!poId,
  });
  useEffect(() => {
    if (!poData) return;
    const pd = poData as any;
    if (pd.supplierId) { setSupplierId(pd.supplierId); const s = suppliers?.find((x: any) => x.id === pd.supplierId); if (s) setSupplierQ(s.name); }
    setLines((pd.items ?? []).map((it: any) => ({
      _key: `${it.itemId}-${Math.random()}`,
      itemId: it.itemId, itemCode: it.item?.code ?? "", itemName: it.item?.name ?? "",
      uomId: it.uomId ?? "", uomCode: it.item?.uom?.code ?? "PCS", uomFactor: it.uomFactor ?? 1, uomOptions: [],
      qty: it.quantity, price: it.unitCost, discount: 0, taxRate: 16,
      available: 0, costPrice: 0, batchNo: "", expiryDate: "",
    })));
  }, [poData]);

  const selectedSupplier = suppliers?.find(s => s.id === supplierId);
  const filteredSuppliers = (suppliers ?? []).filter(s =>
    !supplierQ || s.name.toLowerCase().includes(supplierQ.toLowerCase()) || s.code.toLowerCase().includes(supplierQ.toLowerCase())
  ).slice(0, 12);

  const { lineCount } = computeTotals(lines);

  // Per-line validation
  const siErrors: string[] = [];
  if (!supplierId) siErrors.push("Supplier is required");
  lines.filter(l => l.itemId).forEach((l, i) => {
    const label = l.itemName || `Line ${i + 1}`;
    if (l.qty <= 0) siErrors.push(`${label}: quantity must be > 0`);
    if (l.price <= 0) siErrors.push(`${label}: unit cost required`);
    if (!l.batchNo?.trim()) siErrors.push(`${label}: batch number required`);
  });

  const save = useMutation({
    mutationFn: (body: any) => api.post("/supplier-invoices", body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["supplier-invoices"] }); onClose(); },
  });

  function handleSave() {
    const valid = lines.filter(l => l.itemId);
    if (!valid.length || !supplierId || !branchId || siErrors.length) return;
    save.mutate({
      supplierId, branchId,
      poId: poId || undefined, date, dueDate: dueDate || undefined, notes: notes || undefined,
      items: valid.map(l => ({
        itemId: l.itemId, uomId: l.uomId || undefined, uomFactor: l.uomFactor ?? 1, quantity: l.qty, unitCost: l.price,
        discount: l.discount, taxRate: l.taxRate,
        batchNo: l.batchNo || undefined, expiryDate: l.expiryDate || undefined,
      })),
    });
  }

  return (
    <div className="min-h-full flex flex-col bg-white">
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-orange-200 bg-orange-50">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="flex items-center gap-1 text-sm text-gray-600 hover:text-orange-700 font-medium">
            <ChevronLeft size={16} />
            <span className="text-orange-700 underline-offset-2 hover:underline">Supplier Invoices</span>
          </button>
          <span className="text-gray-300">│</span>
          <span className="text-sm font-semibold text-gray-700">New Supplier Invoice</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onClose} className="px-4 py-1.5 text-sm border border-gray-200 bg-white rounded text-gray-600 hover:bg-gray-50">Clear</button>
          <button onClick={handleSave} disabled={save.isPending || !lineCount || !!siErrors.length}
            className="px-5 py-1.5 text-sm bg-orange-600 text-white rounded hover:bg-orange-700 disabled:opacity-50 font-medium">
            {save.isPending ? "Saving…" : "Save invoice"}
          </button>
        </div>
      </div>

      {/* Partner Header */}
      <div className="border-b border-gray-200 px-6 py-4 bg-white">
        <div className="grid grid-cols-12 gap-x-4 gap-y-3">
          <div className="col-span-5">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Supplier</label>
            <div className="relative flex gap-2">
              <input
                className="flex-1 border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
                placeholder="Code or name"
                value={supplierQ}
                onChange={e => { setSupplierQ(e.target.value); setShowSupplierDrop(true); if (!e.target.value) setSupplierId(""); }}
                onFocus={() => setShowSupplierDrop(true)}
                onBlur={() => setTimeout(() => setShowSupplierDrop(false), 150)}
              />
              <button type="button" onClick={() => setShowSupplierDrop(v => !v)}
                className="px-3 py-1.5 border border-gray-300 rounded text-sm text-gray-600 hover:bg-gray-50 bg-white">Search</button>
              {showSupplierDrop && filteredSuppliers.length > 0 && (
                <div className="absolute z-50 top-full left-0 mt-1 w-80 bg-white border border-gray-200 rounded shadow-lg max-h-56 overflow-y-auto">
                  {filteredSuppliers.map((s) => (
                    <div key={s.id} className="px-3 py-2 hover:bg-orange-50 cursor-pointer text-sm border-b border-gray-100 last:border-0"
                      onMouseDown={() => { setSupplierId(s.id); setSupplierQ(s.name); setShowSupplierDrop(false); }}>
                      <span className="font-mono text-xs text-gray-400 mr-2">{s.code}</span><span className="font-medium">{s.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="col-span-4">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Supplier name</label>
            <div className="border border-gray-200 rounded px-3 py-1.5 text-sm bg-gray-50 min-h-[34px] font-semibold text-gray-800">
              {selectedSupplier?.name ?? <span className="text-gray-400 font-normal">No supplier selected</span>}
            </div>
          </div>
          <div className="col-span-3">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Branch *</label>
            <select value={branchId} onChange={e => setBranchId(e.target.value)}
              className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-orange-400 bg-gray-50 font-semibold">
              {(branches ?? []).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          {/* Row 2 */}
          <div className="col-span-3">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">From LPO (optional)</label>
            <select value={poId} onChange={e => setPoId(e.target.value)}
              className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-orange-400">
              <option value="">— None —</option>
              {(poList as any[]).filter(p => ["DRAFT", "SUBMITTED", "RECEIVED", "PARTIAL"].includes(p.status)).map((p: any) => (
                <option key={p.id} value={p.id}>{p.poNo} · {p.supplier?.name}</option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Invoice Date</label>
            <DatePicker value={date} onChange={setDate} className="w-full" />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Due Date</label>
            <DatePicker value={dueDate} onChange={setDueDate} className="w-full" />
          </div>
          <div className="col-span-5">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Remarks</label>
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes / remarks…"
              className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-orange-400" />
          </div>
        </div>
      </div>

      {/* Lines */}
      <div className="flex-1 px-6 py-4">
        <div className="border border-gray-200 rounded overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-center w-8">#</th>
                <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-left">ITEM</th>
                <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right">QUANTITY</th>
                <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-left">UOM</th>
                <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right">UNIT COST</th>
                <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right">DISC. %</th>
                <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right">TAX %</th>
                <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-left">BATCH</th>
                <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-left">EXPIRY</th>
                <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-right">LINE TOTAL</th>
                <th className="w-8"></th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0
                ? <tr><td colSpan={12} className="text-center py-10 text-gray-400 text-sm">Search for items to add to this invoice.</td></tr>
                : lines.map((l, i) => (
                  <APLineRow key={l._key} lineNum={i + 1} line={l} flash={l.itemId === flashItemId}
                    onUpdate={updated => setLines(prev => prev.map(x => x._key === updated._key ? updated : x))}
                    onRemove={() => setLines(prev => prev.filter(x => x._key !== l._key))}
                    showBatch={true} />
                ))}
              <AddItemRow onAdd={newLine => setLines(prev => [...prev, { ...newLine, taxRate: 16 }])} forPurchase colSpan={12}
                existingLines={lines} onDuplicate={handleDuplicate} />
            </tbody>
          </table>
        </div>

        <DocSummaryBar lines={lines} error={siErrors[0] ?? (save.isError ? ((save.error as any)?.response?.data?.error ?? "Error saving") : null)}>
          <button onClick={onClose} className="px-5 py-2 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={handleSave} disabled={save.isPending || !lineCount || !!siErrors.length}
            className="px-5 py-2 bg-orange-600 text-white rounded hover:bg-orange-700 disabled:opacity-50 text-sm font-medium">
            {save.isPending ? "Saving…" : "Save invoice"}
          </button>
        </DocSummaryBar>
      </div>
    </div>
  );
}

// ─── SI Detail View ───────────────────────────────────────────────────────────

function SIDetail({ siId, onClose }: { siId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const ps = usePrintSettings();
  const { data: si, isLoading } = useQuery({
    queryKey: ["supplier-invoice", siId],
    queryFn: () => api.get(`/supplier-invoices/${siId}`).then(r => r.data),
  });
  if (isLoading) return <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center"><div className="bg-white p-8 rounded-xl text-sm text-gray-500">Loading…</div></div>;
  if (!si) return null;
  const hasChain = si.po || si.baseSI || (si.apCreditMemos?.length > 0);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-gray-800">{si.invoiceNo}</h2>
            <StatusBadge status={si.status} colors={STATUS_COLORS} />
            <StatusBadge status={si.paymentStatus} colors={PAY_COLORS} />
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => printSupplierInvoiceA4(si, ps)} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 text-xs font-medium rounded-lg hover:bg-gray-200">
              <Printer size={12} /> Print
            </button>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
          </div>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-3 gap-4 text-sm mb-5">
            <div><span className="text-gray-500">Supplier: </span><span className="font-medium">{si.supplier?.name}</span></div>
            <div><span className="text-gray-500">Branch: </span><span className="font-medium">{si.branch?.name}</span></div>
            <div><span className="text-gray-500">LPO Ref: </span><span className="font-medium">{si.po?.poNo ?? "—"}</span></div>
            <div><span className="text-gray-500">Date: </span><span className="font-medium">{fmtDate(si.date)}</span></div>
            <div><span className="text-gray-500">Due: </span><span className="font-medium">{si.dueDate ? fmtDate(si.dueDate) : "—"}</span></div>
            <div><span className="text-gray-500">Entered by: </span><span className="font-medium">{si.createdBy?.name ?? "—"}</span></div>
            {si.notes && <div className="col-span-3"><span className="text-gray-500">Notes: </span><span>{si.notes}</span></div>}
          </div>
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Item</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Qty</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Cost</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Disc%</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">VAT%</th>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Batch</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(si.items ?? []).map((it: any) => (
                <tr key={it.id} className="border-b border-gray-100">
                  <td className="px-3 py-2">
                    <div className="font-mono text-xs text-teal-700">{it.item?.code}</div>
                    <button onClick={() => navigate(`/reports/stock-ledger?item=${it.item?.id}`, { state: { returnTo: `/purchasing/supplier-invoices?open=${si.invoiceNo}`, returnLabel: "Supplier Invoice" } })} className="text-sm font-medium text-teal-700 hover:underline text-left">{it.item?.name}</button>
                  </td>
                  <td className="px-3 py-2 text-right">{it.quantity}</td>
                  <td className="px-3 py-2 text-right">{fmt(it.unitCost)}</td>
                  <td className="px-3 py-2 text-right">{it.discount}%</td>
                  <td className="px-3 py-2 text-right">{it.taxRate}%</td>
                  <td className="px-3 py-2 text-xs text-gray-500">{it.batchNo ?? "—"}</td>
                  <td className="px-3 py-2 text-right font-medium">{fmt(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end gap-6 text-sm border-t mt-3 pt-3">
            <span className="text-gray-500">Subtotal: <strong>{fmt(si.subTotal ?? 0)}</strong></span>
            <span className="text-gray-500">VAT: <strong>{fmt(si.taxAmount ?? 0)}</strong></span>
            <span className="font-semibold">Total: KSh {fmt(si.total)}</span>
          </div>
          {hasChain && (
            <div className="mt-4 pt-4 border-t">
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Document Chain</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {si.po && <span className="bg-purple-50 border border-purple-200 text-purple-700 rounded-lg px-3 py-2 font-mono">📋 LPO: {si.po.poNo}</span>}
                {si.po && <span className="text-gray-300 font-bold">→</span>}
                {si.baseSI ? (
                  <><button onClick={() => { onClose(); navigate(`/purchasing/supplier-invoices?open=${si.baseSI.invoiceNo}`); }}
                    className="bg-blue-50 border border-blue-200 text-blue-700 rounded-lg px-3 py-2 font-mono hover:bg-blue-100">🧾 {si.baseSI.invoiceNo}</button>
                  <span className="text-gray-300 font-bold">→</span>
                  <span className="bg-orange-50 border border-orange-200 text-orange-700 rounded-lg px-3 py-2 font-mono font-semibold">📝 {si.invoiceNo}</span></>
                ) : <span className="bg-orange-50 border border-orange-200 text-orange-700 rounded-lg px-3 py-2 font-mono font-semibold">🧾 {si.invoiceNo}</span>}
                {(si.apCreditMemos ?? []).map((cm: any) => (
                  <span key={cm.id} className="flex items-center gap-2">
                    <span className="text-gray-300 font-bold">→</span>
                    <button onClick={() => { onClose(); navigate(`/purchasing/ap-credit-memos?open=${cm.invoiceNo}`); }}
                      className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 font-mono hover:bg-red-100">📋 {cm.invoiceNo}</button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SupplierInvoices() {
  const [searchParams] = useSearchParams();
  const initialPoId = searchParams.get("poId") ?? undefined;
  const openParam = searchParams.get("open") ?? "";
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo: string | undefined = (location.state as any)?.returnTo;
  const returnLabel: string = (location.state as any)?.returnLabel ?? "Items";
  const qc = useQueryClient();

  const [status, setStatus] = useState("ALL");
  const [payStatus, setPayStatus] = useState("ALL");
  const [search, setSearch] = useState(() => openParam || "");
  const [dSearch, setDSearch] = useState(() => openParam || "");
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [showEditor, setShowEditor] = useState(!!initialPoId);
  const [viewId, setViewId] = useState<string | null>(null);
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

  useEffect(() => {
    if (openParam && !autoOpened && filtered.length === 1) { setViewId(filtered[0].id); setAutoOpened(true); }
  }, [openParam, filtered, autoOpened]);

  const postMut = useMutation({
    mutationFn: (id: string) => api.post(`/supplier-invoices/${id}/post`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["supplier-invoices"] }),
  });

  const STATUS_OPTS = ["ALL", "POSTED", "DRAFT", "CANCELLED"];
  const PAY_OPTS = ["ALL", "UNPAID", "PARTIAL", "PAID"];

  if (showEditor) {
    return <SIEditor onClose={() => setShowEditor(false)} initialPoId={initialPoId} />;
  }

  return (
    <div className="p-6">
      {returnTo && (
        <button onClick={() => navigate(returnTo)} className="flex items-center gap-1 text-sm text-orange-600 hover:text-orange-700 font-medium mb-3">
          <ChevronLeft size={15} /> Back to {returnLabel}
        </button>
      )}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Supplier Invoices</h1>
          <p className="text-gray-500 text-sm">{filtered.length} invoices</p>
        </div>
        <button onClick={() => setShowEditor(true)}
          className="flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={16} /> New Supplier Invoice
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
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
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
          <input className="pl-7 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm w-48 focus:outline-none focus:ring-2 focus:ring-orange-400" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Invoice No.</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Supplier</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Due</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Total</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Payment</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Entered By</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} className="text-center py-12 text-gray-400">Loading…</td></tr>
            ) : !filtered.length ? (
              <tr><td colSpan={9} className="text-center py-12 text-gray-400">No supplier invoices found</td></tr>
            ) : filtered.map((si: any) => (
              <tr key={si.id} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs text-orange-700 font-medium">{si.invoiceNo}</td>
                <td className="px-4 py-3 font-medium text-gray-800">{si.supplier?.name}</td>
                <td className="px-4 py-3 text-gray-500">{fmtDate(si.date)}</td>
                <td className={`px-4 py-3 ${si.dueDate && new Date(si.dueDate) < new Date() && si.paymentStatus !== "PAID" ? "text-red-600 font-medium" : "text-gray-500"}`}>
                  {si.dueDate ? fmtDate(si.dueDate) : "—"}
                </td>
                <td className="px-4 py-3 text-right font-medium text-gray-800">KSh {fmt(si.total)}</td>
                <td className="px-4 py-3"><StatusBadge status={si.status} colors={STATUS_COLORS} /></td>
                <td className="px-4 py-3"><StatusBadge status={si.paymentStatus} colors={PAY_COLORS} /></td>
                <td className="px-4 py-3 text-gray-500 text-sm">{si.createdBy?.name ?? "—"}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 justify-end">
                    <button title="View" onClick={() => setViewId(si.id)} className="text-gray-400 hover:text-orange-600"><Eye size={15} /></button>
                    {si.status === "DRAFT" && (
                      <button title="Post" onClick={() => { if (confirm("Post this supplier invoice?")) postMut.mutate(si.id); }}
                        className="text-gray-400 hover:text-green-600 flex items-center gap-1 text-xs border border-gray-200 rounded px-2 py-0.5">
                        <CheckCircle size={12} /> Post
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {viewId && <SIDetail siId={viewId} onClose={() => setViewId(null)} />}
    </div>
  );
}
