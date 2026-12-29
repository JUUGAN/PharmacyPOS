import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Eye, Send, XCircle, FileText, ChevronLeft, MoreVertical, Printer } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import api from "../../lib/api";
import { DocLine, APLineRow, AddItemRow, DocSummaryBar, computeTotals } from "../../components/DocLineRow";
import { DateRangeFilter } from "../../components/DateRangeFilter";
import { printPurchaseOrderA4 } from "../../lib/printTemplates";
import { usePrintSettings } from "../../hooks/usePrintSettings";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Supplier { id: string; code: string; name: string; phone?: string; }
interface Branch { id: string; code: string; name: string; }

interface PurchaseOrder {
  id: string; poNo: string; status: string;
  supplierId: string; supplier?: { name: string; code: string };
  branchId: string; branch?: { name: string };
  date: string; expectedDate?: string; notes?: string;
  _count?: { items: number };
  items?: Array<{ id: string; item?: { id: string; name: string; code: string; uom?: { code: string } }; quantity: number; unitCost: number; received: number }>;
}

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  SUBMITTED: "bg-blue-100 text-blue-700",
  PARTIAL: "bg-amber-100 text-amber-700",
  RECEIVED: "bg-green-100 text-green-700",
  CANCELLED: "bg-red-100 text-red-700",
};
function StatusBadge({ status }: { status: string }) {
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[status] ?? "bg-gray-100 text-gray-600"}`}>{status}</span>;
}
function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }

// ─── AP Columns (no Available, no Margin) ─────────────────────────────────────

const AP_LINE_COLS = (
  <tr>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-center w-8">#</th>
    <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-left">ITEM</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-20">QUANTITY</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-left w-24">UOM</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-28">UNIT COST</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-20">DISC. %</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-20">TAX %</th>
    <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-right w-28">LINE TOTAL</th>
    <th className="w-8"></th>
  </tr>
);

// ─── LPO Editor (full-page) ───────────────────────────────────────────────────

function POEditor({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: suppliers } = useQuery<Supplier[]>({ queryKey: ["bp-suppliers"], queryFn: () => api.get("/business-partners?type=SUPPLIER&limit=500").then(r => r.data.data) });
  const { data: branches } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });

  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [notes, setNotes] = useState("");
  const [supplierQ, setSupplierQ] = useState("");
  const [showSupplierDrop, setShowSupplierDrop] = useState(false);
  const [lines, setLines] = useState<DocLine[]>([]);
  const [flashItemId, setFlashItemId] = useState<string | null>(null);
  function handleDuplicate(itemId: string) { setFlashItemId(itemId); setTimeout(() => setFlashItemId(null), 1200); }

  useEffect(() => { if (!branchId && branches?.[0]?.id) setBranchId(branches[0].id); }, [branches?.[0]?.id]);

  const selectedSupplier = suppliers?.find(s => s.id === supplierId);
  const filteredSuppliers = (suppliers ?? []).filter(s =>
    !supplierQ || s.name.toLowerCase().includes(supplierQ.toLowerCase()) || s.code.toLowerCase().includes(supplierQ.toLowerCase())
  ).slice(0, 12);

  const { lineCount } = computeTotals(lines);

  // Per-line validation
  const lpoErrors: string[] = [];
  if (!supplierId) lpoErrors.push("Supplier is required");
  lines.filter(l => l.itemId).forEach((l, i) => {
    const label = l.itemName || `Line ${i + 1}`;
    if (l.qty <= 0) lpoErrors.push(`${label}: quantity must be > 0`);
    if (l.price <= 0) lpoErrors.push(`${label}: unit cost required`);
  });

  const save = useMutation({
    mutationFn: (body: any) => api.post("/purchase-orders", body),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      onClose();
    },
  });

  function handleSave() {
    const valid = lines.filter(l => l.itemId);
    if (!valid.length || !supplierId || !branchId || lpoErrors.length) return;
    save.mutate({
      supplierId, branchId,
      expectedDate: expectedDate || undefined,
      notes: notes || undefined,
      items: valid.map(l => ({ itemId: l.itemId, uomId: l.uomId, uomFactor: l.uomFactor ?? 1, quantity: l.qty, unitCost: l.price, discount: l.discount })),
    });
  }

  return (
    <div className="min-h-full flex flex-col bg-white">
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-blue-200 bg-blue-50">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="flex items-center gap-1 text-sm text-gray-600 hover:text-blue-700 font-medium">
            <ChevronLeft size={16} />
            <span className="text-blue-700 underline-offset-2 hover:underline">Purchase Orders</span>
          </button>
          <span className="text-gray-300">│</span>
          <span className="text-sm font-semibold text-gray-700">New LPO</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onClose} className="px-4 py-1.5 text-sm border border-gray-200 bg-white rounded text-gray-600 hover:bg-gray-50">Clear</button>
          <button onClick={handleSave} disabled={save.isPending || !lineCount || !!lpoErrors.length}
            className="px-5 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 font-medium">
            {save.isPending ? "Saving…" : "Save LPO"}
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
                className="flex-1 border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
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
                    <div key={s.id} className="px-3 py-2 hover:bg-blue-50 cursor-pointer text-sm border-b border-gray-100 last:border-0"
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
              className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 bg-gray-50 font-semibold">
              {(branches ?? []).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          {selectedSupplier && (
            <div className="col-span-2">
              <label className="block text-xs text-gray-400 mb-0.5">Code</label>
              <div className="text-sm font-mono text-gray-700">{selectedSupplier.code}</div>
            </div>
          )}
          <div className="col-span-3">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Expected By</label>
            <DatePicker value={expectedDate} onChange={setExpectedDate} className="w-full" />
          </div>
          <div className="col-span-9">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Remarks</label>
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes / remarks…"
              className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400" />
          </div>
        </div>
      </div>

      {/* Lines */}
      <div className="flex-1 px-6 py-4">
        <div className="border border-gray-200 rounded overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">{AP_LINE_COLS}</thead>
            <tbody>
              {lines.length === 0
                ? <tr><td colSpan={9} className="text-center py-10 text-gray-400 text-sm">Search for items to add to this order.</td></tr>
                : lines.map((l, i) => (
                  <APLineRow key={l._key} lineNum={i + 1} line={l} flash={l.itemId === flashItemId}
                    onUpdate={updated => setLines(prev => prev.map(x => x._key === updated._key ? updated : x))}
                    onRemove={() => setLines(prev => prev.filter(x => x._key !== l._key))}
                    showBatch={false} />
                ))}
              <AddItemRow onAdd={newLine => setLines(prev => [...prev, newLine])} forPurchase colSpan={9}
                existingLines={lines} onDuplicate={handleDuplicate} />
            </tbody>
          </table>
        </div>

        <DocSummaryBar lines={lines} error={lpoErrors[0] ?? (save.isError ? ((save.error as any)?.response?.data?.error ?? "Error saving") : null)}>
          <button onClick={onClose} className="px-5 py-2 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={handleSave} disabled={save.isPending || !lineCount || !!lpoErrors.length}
            className="px-5 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm font-medium">
            {save.isPending ? "Saving…" : "Save LPO"}
          </button>
        </DocSummaryBar>
      </div>
    </div>
  );
}

// ─── PO Detail View ───────────────────────────────────────────────────────────

function PODetail({ po, onClose }: { po: PurchaseOrder; onClose: () => void }) {
  const navigate = useNavigate();
  const ps = usePrintSettings();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-gray-800">{po.poNo}</h2>
            <StatusBadge status={po.status} />
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => printPurchaseOrderA4(po, ps)} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 text-xs font-medium rounded-lg hover:bg-gray-200">
              <Printer size={12} /> Print LPO
            </button>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
          </div>
        </div>
        <div className="p-6 overflow-y-auto">
          <div className="grid grid-cols-2 gap-3 text-sm mb-5">
            <div><span className="text-gray-500">Supplier: </span><span className="font-medium">{po.supplier?.name}</span></div>
            <div><span className="text-gray-500">Branch: </span><span className="font-medium">{po.branch?.name}</span></div>
            <div><span className="text-gray-500">Date: </span><span className="font-medium">{po.date ? new Date(po.date).toLocaleDateString() : "—"}</span></div>
            <div><span className="text-gray-500">Expected: </span><span className="font-medium">{po.expectedDate ? new Date(po.expectedDate).toLocaleDateString() : "—"}</span></div>
            {po.notes && <div className="col-span-2"><span className="text-gray-500">Notes: </span><span>{po.notes}</span></div>}
          </div>
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">#</th>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Item</th>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">UoM</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Qty</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Unit Cost</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Total</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Received</th>
              </tr>
            </thead>
            <tbody>
              {(po.items ?? []).map((item, i) => (
                <tr key={item.id} className="border-b border-gray-100">
                  <td className="px-3 py-2 text-xs text-gray-400">{i + 1}</td>
                  <td className="px-3 py-2">
                    <div className="font-mono text-xs text-teal-700">{item.item?.code}</div>
                    <button onClick={() => navigate(`/reports/stock-ledger?item=${item.item?.id}`, { state: { returnTo: `/purchasing/orders?open=${po.poNo}`, returnLabel: "Purchase Order" } })} className="text-sm text-teal-700 hover:underline text-left">{item.item?.name}</button>
                  </td>
                  <td className="px-3 py-2 text-sm text-gray-500">{item.item?.uom?.code}</td>
                  <td className="px-3 py-2 text-right">{item.quantity}</td>
                  <td className="px-3 py-2 text-right">{fmt(item.unitCost)}</td>
                  <td className="px-3 py-2 text-right font-medium">{fmt(item.quantity * item.unitCost)}</td>
                  <td className="px-3 py-2 text-right text-green-600">{item.received}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end mt-3 text-sm font-semibold text-gray-800">
            Total: KSh {fmt((po.items ?? []).reduce((s, i) => s + i.quantity * i.unitCost, 0))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PurchaseOrders() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo: string | undefined = (location.state as any)?.returnTo;
  const returnLabel: string = (location.state as any)?.returnLabel ?? "Items";
  const [searchParams] = useSearchParams();
  const openParam = searchParams.get("open") ?? "";
  const [showEditor, setShowEditor] = useState(false);
  const [viewPO, setViewPO] = useState<PurchaseOrder | null>(null);
  const [search, setSearch] = useState(() => openParam || "");
  const [autoOpened, setAutoOpened] = useState(false);
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const poParams = new URLSearchParams();
  if (dateFrom) poParams.set("dateFrom", dateFrom);
  if (dateTo) poParams.set("dateTo", dateTo);

  const { data: posData } = useQuery({ queryKey: ["purchase-orders", dateFrom, dateTo], queryFn: () => api.get(`/purchase-orders?${poParams.toString()}`).then(r => r.data) });

  const submitPO = useMutation({
    mutationFn: (id: string) => api.post(`/purchase-orders/${id}/submit`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["purchase-orders"] }),
  });

  const cancelPO = useMutation({
    mutationFn: (id: string) => api.post(`/purchase-orders/${id}/cancel`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["purchase-orders"] }),
  });

  const allPos: PurchaseOrder[] = posData?.data ?? [];
  const pos = search
    ? allPos.filter(p => p.poNo?.toLowerCase().includes(search.toLowerCase()) || p.supplier?.name?.toLowerCase().includes(search.toLowerCase()))
    : allPos;

  useEffect(() => {
    if (openParam && !autoOpened && pos.length === 1) {
      api.get(`/purchase-orders/${pos[0].id}`).then(r => { setViewPO(r.data); setAutoOpened(true); });
    }
  }, [openParam, pos, autoOpened]);

  if (showEditor) {
    return <POEditor onClose={() => setShowEditor(false)} />;
  }

  return (
    <div className="p-6">
      {returnTo && (
        <button onClick={() => navigate(returnTo)} className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 font-medium mb-3">
          <ChevronLeft size={15} /> Back to {returnLabel}
        </button>
      )}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Purchase Orders (LPO)</h1>
          <p className="text-gray-500 text-sm">{posData?.total ?? 0} orders total</p>
        </div>
        <button onClick={() => setShowEditor(true)}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={16} /> New LPO
        </button>
      </div>

      <div className="mb-4 flex items-center gap-3 flex-wrap">
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search PO no. or supplier…"
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 w-52" />
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">PO No.</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Supplier</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Expected</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Items</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {pos.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-12 text-gray-400">No purchase orders found</td></tr>
            ) : pos.map(po => (
              <tr key={po.id} className="border-b border-gray-50 hover:bg-gray-50 cursor-pointer" onClick={() => api.get(`/purchase-orders/${po.id}`).then(r => setViewPO(r.data))}>
                <td className="px-4 py-3 font-mono text-xs text-blue-700 font-medium">{po.poNo}</td>
                <td className="px-4 py-3 text-gray-700">{po.supplier?.name}</td>
                <td className="px-4 py-3 text-gray-500">{po.branch?.name}</td>
                <td className="px-4 py-3 text-gray-500">{po.date ? new Date(po.date).toLocaleDateString() : "—"}</td>
                <td className="px-4 py-3 text-gray-500">{po.expectedDate ? new Date(po.expectedDate).toLocaleDateString() : "—"}</td>
                <td className="px-4 py-3 text-right text-gray-500">{po._count?.items ?? 0}</td>
                <td className="px-4 py-3"><StatusBadge status={po.status} /></td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center gap-1 justify-end relative">
                    {po.status === "DRAFT" && (
                      <button title="Submit PO" onClick={() => submitPO.mutate(po.id)}
                        className="text-gray-400 hover:text-blue-700 p-1"><Send size={15} /></button>
                    )}
                    {(["SUBMITTED", "RECEIVED", "PARTIAL", "DRAFT"].includes(po.status)) && (
                      <div className="relative">
                        <button title="More actions" onClick={e => { e.stopPropagation(); setOpenMenuId(openMenuId === po.id ? null : po.id); }}
                          className="text-gray-400 hover:text-gray-600 p-1"><MoreVertical size={15} /></button>
                        {openMenuId === po.id && (
                          <div className="absolute right-0 top-full mt-1 w-52 bg-white border border-gray-200 rounded-lg shadow-lg z-20 py-1">
                            {["SUBMITTED", "RECEIVED", "PARTIAL"].includes(po.status) && (
                              <button className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
                                onClick={() => { setOpenMenuId(null); navigate(`/purchasing/supplier-invoices?poId=${po.id}`); }}>
                                <FileText size={14} className="text-teal-600" /> Create Supplier Invoice
                              </button>
                            )}
                            {["DRAFT", "SUBMITTED"].includes(po.status) && (
                              <button className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                                onClick={() => { setOpenMenuId(null); if (confirm("Cancel this PO?")) cancelPO.mutate(po.id); }}>
                                <XCircle size={14} /> Cancel PO
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {viewPO && <PODetail po={viewPO} onClose={() => setViewPO(null)} />}
    </div>
  );
}
