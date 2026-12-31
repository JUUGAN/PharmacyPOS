import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, X, Search, ChevronDown, ChevronRight, FileText, Eye, Printer } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";
import { DateRangeFilter } from "../../components/DateRangeFilter";
import { printAPCreditMemoA4 } from "../../lib/printTemplates";
import { usePrintSettings } from "../../hooks/usePrintSettings";

interface Supplier { id: string; code: string; name: string; }
interface Branch { id: string; name: string; }
interface SIItem { id: string; itemId: string; uomFactor: number; quantity: number; unitCost: number; discount: number; taxRate: number; amount: number; batchNo?: string; item: { id: string; name: string; code: string; uom: { code: string } }; }
interface SupplierInvoice { id: string; invoiceNo: string; date: string; total: number; paymentStatus: string; items: SIItem[]; supplier?: { name: string }; }
interface APMemo { id: string; invoiceNo: string; total: number; date: string; supplier?: { name: string }; branch?: { name: string }; baseSI?: { invoiceNo: string }; }

function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }

interface SelectedLine { siItemId: string; itemId: string; uomFactor: number; batchNo?: string; name: string; uom: string; availableQty: number; unitCost: number; discount: number; taxRate: number; returnQty: number; }

function CreateDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: branches } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });
  const { data: suppliers } = useQuery<Supplier[]>({ queryKey: ["suppliers-list"], queryFn: () => api.get("/business-partners?type=SUPPLIER&limit=500").then(r => r.data.data ?? r.data) });

  const [branchId, setBranchId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [fetchTrigger, setFetchTrigger] = useState(0);
  const [expandedInv, setExpandedInv] = useState<string | null>(null);
  const [selectedLines, setSelectedLines] = useState<SelectedLine[]>([]);
  const [manualMode, setManualMode] = useState(false);
  const [lineInvMap, setLineInvMap] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const { data: invoices, isLoading: invLoading } = useQuery<SupplierInvoice[]>({
    queryKey: ["ap-inv-pick", supplierId, branchId, dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/supplier-invoices?supplierId=${supplierId}&branchId=${branchId}&dateFrom=${dateFrom}&dateTo=${dateTo}&status=POSTED&type=INVOICE&limit=100`).then(r => r.data),
    enabled: fetchTrigger > 0 && !!branchId,
  });

  const { data: fullInv } = useQuery<SupplierInvoice>({
    queryKey: ["ap-inv-detail", expandedInv],
    queryFn: () => api.get(`/supplier-invoices/${expandedInv}`).then(r => r.data),
    enabled: !!expandedInv,
  });

  function toggleLine(siItem: SIItem, invId: string) {
    const existing = selectedLines.find(l => l.siItemId === siItem.id);
    if (existing) {
      setSelectedLines(prev => prev.filter(l => l.siItemId !== siItem.id));
    } else {
      setSelectedLines(prev => [...prev, {
        siItemId: siItem.id, itemId: siItem.itemId, uomFactor: siItem.uomFactor ?? 1, batchNo: siItem.batchNo,
        name: siItem.item.name, uom: siItem.item.uom.code,
        availableQty: siItem.quantity, unitCost: siItem.unitCost,
        discount: siItem.discount, taxRate: siItem.taxRate, returnQty: siItem.quantity,
      }]);
      setLineInvMap(prev => ({ ...prev, [siItem.id]: invId }));
    }
  }

  function updateReturnQty(siItemId: string, qty: number) {
    setSelectedLines(prev => prev.map(l => l.siItemId === siItemId ? { ...l, returnQty: Math.min(Math.max(0.001, qty), l.availableQty) } : l));
  }

  function selectAll(inv: SupplierInvoice) {
    if (!fullInv || fullInv.id !== inv.id) return;
    setSelectedLines(prev => {
      const existing = new Set(prev.map(l => l.siItemId));
      const toAdd = fullInv.items.filter(i => !existing.has(i.id)).map(i => ({
        siItemId: i.id, itemId: i.itemId, uomFactor: i.uomFactor ?? 1, batchNo: i.batchNo,
        name: i.item.name, uom: i.item.uom.code,
        availableQty: i.quantity, unitCost: i.unitCost,
        discount: i.discount, taxRate: i.taxRate, returnQty: i.quantity,
      }));
      return [...prev, ...toAdd];
    });
    setLineInvMap(prev => { const m = { ...prev }; fullInv.items.forEach(i => { m[i.id] = inv.id; }); return m; });
  }

  const total = selectedLines.reduce((s, l) => {
    const g = l.returnQty * l.unitCost;
    return s + (g - g * (l.discount / 100)) * (1 + l.taxRate / 100);
  }, 0);

  const save = useMutation({
    mutationFn: (data: any) => api.post("/credit-memos/ap", data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ap-credit-memos"] }); onClose(); },
    onError: (e: any) => setError(e.response?.data?.error ?? "Error saving"),
  });

  function submit() {
    if (!branchId) { setError("Select a branch"); return; }
    if (!supplierId) { setError("Select a supplier"); return; }
    if (selectedLines.length === 0 && !manualMode) { setError("Select at least one item to credit, or switch to manual mode"); return; }
    if ((selectedLines.length === 0 || manualMode) && !notes.trim()) { setError("A reason/comment is required when no base document is linked"); return; }
    const firstLineInvId = Object.values(lineInvMap)[0];
    save.mutate({
      baseSIId: manualMode ? undefined : firstLineInvId,
      supplierId,
      branchId,
      notes: notes || undefined,
      items: selectedLines.map(l => ({ itemId: l.itemId, uomFactor: l.uomFactor, quantity: l.returnQty, unitCost: l.unitCost, discount: l.discount, taxRate: l.taxRate, batchNo: l.batchNo })),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold text-gray-800">New A/P Credit Memo</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-6 space-y-5">
          <div className="bg-orange-50 border border-orange-100 rounded-lg p-3 text-sm text-orange-800 font-medium">
            Step 1 — Select supplier &amp; date range, then search for posted AP invoices to draw from
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Branch *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" value={branchId} onChange={e => setBranchId(e.target.value)}>
                <option value="">Select branch</option>
                {branches?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Supplier *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" value={supplierId} onChange={e => setSupplierId(e.target.value)}>
                <option value="">Select supplier</option>
                {suppliers?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Date From</label>
              <DatePicker value={dateFrom} onChange={setDateFrom} className="w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Date To</label>
              <DatePicker value={dateTo} onChange={setDateTo} className="w-full" />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button onClick={() => setFetchTrigger(t => t + 1)} disabled={!branchId || !supplierId} className="flex items-center gap-2 bg-orange-600 hover:bg-orange-700 disabled:opacity-40 text-white px-4 py-2 rounded-lg text-sm font-medium">
              <Search size={14} /> Fetch AP Invoices
            </button>
            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
              <input type="checkbox" checked={manualMode} onChange={e => { setManualMode(e.target.checked); setSelectedLines([]); }} />
              Manual (no base document)
            </label>
          </div>

          {fetchTrigger > 0 && !manualMode && (
            <div>
              <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-sm text-blue-800 font-medium mb-3">
                Step 2 — Expand an invoice and tick the items to credit
              </div>
              {invLoading ? (
                <p className="text-sm text-gray-400 py-4">Loading invoices…</p>
              ) : !invoices?.length ? (
                <p className="text-sm text-gray-400 py-4">No posted AP invoices found for the selected criteria.</p>
              ) : (
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  {invoices.map(inv => (
                    <div key={inv.id} className="border-b border-gray-100 last:border-0">
                      <button onClick={() => setExpandedInv(e => e === inv.id ? null : inv.id)} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 text-left">
                        {expandedInv === inv.id ? <ChevronDown size={16} className="text-gray-400 shrink-0" /> : <ChevronRight size={16} className="text-gray-400 shrink-0" />}
                        <FileText size={15} className="text-orange-500 shrink-0" />
                        <span className="font-mono text-sm font-medium text-orange-700 w-36">{inv.invoiceNo}</span>
                        <span className="text-sm text-gray-500">{new Date(inv.date).toLocaleDateString()}</span>
                        <span className="ml-auto text-sm font-medium text-gray-800">KSh {fmt(inv.total)}</span>
                        <span className={`ml-4 text-xs px-2 py-0.5 rounded-full ${inv.paymentStatus === "PAID" ? "bg-green-100 text-green-700" : "bg-orange-100 text-orange-700"}`}>{inv.paymentStatus}</span>
                      </button>

                      {expandedInv === inv.id && (
                        <div className="bg-gray-50 border-t border-gray-100 px-4 py-3">
                          {!fullInv || fullInv.id !== inv.id ? (
                            <p className="text-sm text-gray-400">Loading items…</p>
                          ) : (
                            <>
                              <div className="flex justify-between items-center mb-2">
                                <span className="text-xs font-medium text-gray-500">Select items to credit:</span>
                                <button onClick={() => selectAll(inv)} className="text-xs text-orange-600 hover:underline">Select All</button>
                              </div>
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-xs text-gray-400 border-b border-gray-200">
                                    <th className="text-left pb-1 w-6"></th>
                                    <th className="text-left pb-1">Item</th>
                                    <th className="text-right pb-1">Received Qty</th>
                                    <th className="text-right pb-1">Unit Cost</th>
                                    <th className="text-right pb-1">Return Qty</th>
                                    <th className="text-right pb-1">Batch</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {fullInv.items.map(item => {
                                    const sel = selectedLines.find(l => l.siItemId === item.id);
                                    return (
                                      <tr key={item.id} className="border-b border-gray-100 last:border-0">
                                        <td className="py-1.5"><input type="checkbox" checked={!!sel} onChange={() => toggleLine(item, inv.id)} /></td>
                                        <td className="py-1.5">
                                          <p className="font-medium">{item.item.name}</p>
                                          <p className="text-xs font-mono text-gray-400">{item.item.code} · {item.item.uom.code}</p>
                                        </td>
                                        <td className="py-1.5 text-right text-gray-600">{item.quantity}</td>
                                        <td className="py-1.5 text-right text-gray-600">{fmt(item.unitCost)}</td>
                                        <td className="py-1.5 text-right">
                                          {sel ? (
                                            <input type="number" min="0.001" max={item.quantity} step="any"
                                              className="w-20 border border-orange-300 rounded px-2 py-0.5 text-right text-sm"
                                              value={sel.returnQty}
                                              onChange={e => updateReturnQty(item.id, parseFloat(e.target.value) || 0)}
                                            />
                                          ) : <span className="text-gray-300">—</span>}
                                        </td>
                                        <td className="py-1.5 text-right text-xs text-gray-400 font-mono">{item.batchNo ?? "—"}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {selectedLines.length > 0 && (
            <div className="border border-orange-200 rounded-lg bg-orange-50 p-4">
              <p className="text-xs font-medium text-orange-700 mb-2">Selected lines for credit ({selectedLines.length}):</p>
              <table className="w-full text-sm">
                <tbody>
                  {selectedLines.map(l => (
                    <tr key={l.siItemId} className="border-b border-orange-100 last:border-0">
                      <td className="py-1 text-gray-700">{l.name} <span className="text-xs text-gray-400">{l.uom}</span></td>
                      <td className="py-1 text-right text-gray-600">×{l.returnQty}</td>
                      <td className="py-1 text-right font-medium text-gray-800">KSh {fmt(l.returnQty * l.unitCost * (1 - l.discount / 100) * (1 + l.taxRate / 100))}</td>
                      <td className="py-1 pl-3">
                        <button onClick={() => setSelectedLines(p => p.filter(x => x.siItemId !== l.siItemId))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-right mt-2 font-semibold text-gray-800 text-sm">Total Credit: KSh {fmt(total)}</div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Reason / Notes {(manualMode || selectedLines.length === 0) ? <span className="text-red-500">*required</span> : "(optional)"}
            </label>
            <textarea
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none"
              rows={2} value={notes} onChange={e => setNotes(e.target.value)}
              placeholder={manualMode ? "Required: explain the reason for this credit memo…" : "Optional notes…"}
            />
          </div>

          {error && <p className="text-red-500 text-sm">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
            <button onClick={submit} disabled={save.isPending} className="px-5 py-2 rounded-lg bg-orange-600 text-white text-sm font-medium hover:bg-orange-700 disabled:opacity-50">{save.isPending ? "Saving…" : "Create A/P Credit Memo"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function APMemoDetailDialog({ memo, onClose }: { memo: APMemo; onClose: () => void }) {
  const ps = usePrintSettings();
  const { data: full } = useQuery({
    queryKey: ["ap-memo-detail", memo.id],
    queryFn: () => api.get(`/supplier-invoices/${memo.id}`).then(r => r.data),
  });
  const data = full ?? memo;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">{data.invoiceNo}</h2>
            <p className="text-xs text-gray-400 mt-0.5">{(data as any).baseSI?.invoiceNo ? `Base: ${(data as any).baseSI.invoiceNo}` : "Manual A/P credit memo"}</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => printAPCreditMemoA4(data, ps)} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 text-xs font-medium rounded-lg hover:bg-gray-200">
              <Printer size={12} /> Print
            </button>
            <button onClick={onClose}><X size={20} className="text-gray-400 hover:text-gray-600" /></button>
          </div>
        </div>
        <div className="p-6 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div><span className="text-gray-500">Supplier: </span><span className="font-medium">{data.supplier?.name}</span></div>
            <div><span className="text-gray-500">Branch: </span><span className="font-medium">{data.branch?.name}</span></div>
            <div><span className="text-gray-500">Date: </span><span className="font-medium">{new Date(data.date).toLocaleDateString("en-KE")}</span></div>
            {(data as any).baseSI && <div><span className="text-gray-500">Base SI: </span><span className="font-mono font-medium text-orange-600">{(data as any).baseSI.invoiceNo}</span></div>}
          </div>
          {data.notes && <p className="bg-yellow-50 border border-yellow-100 rounded-lg px-3 py-2 text-sm text-yellow-800">📝 {data.notes}</p>}
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-gray-50 text-xs text-gray-500 uppercase">
                <th className="text-left px-3 py-2 font-medium">Item</th>
                <th className="text-right px-3 py-2 font-medium">Qty</th>
                <th className="text-right px-3 py-2 font-medium">Unit Cost</th>
                <th className="text-right px-3 py-2 font-medium">Amount</th>
                <th className="text-left px-3 py-2 font-medium">Batch</th>
                <th className="text-left px-3 py-2 font-medium">Expiry</th>
              </tr>
            </thead>
            <tbody>
              {((data as any).items ?? []).map((it: any) => (
                <tr key={it.id} className="border-b border-gray-100">
                  <td className="px-3 py-2">{it.item?.name}</td>
                  <td className="px-3 py-2 text-right">{it.quantity}</td>
                  <td className="px-3 py-2 text-right">{fmt(it.unitCost)}</td>
                  <td className="px-3 py-2 text-right font-medium">{fmt(Math.abs(it.amount))}</td>
                  <td className="px-3 py-2 font-mono text-xs text-gray-500">{it.batchNo ?? "—"}</td>
                  <td className="px-3 py-2 text-xs text-gray-500">{it.expiryDate ? new Date(it.expiryDate).toLocaleDateString("en-KE") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-right font-semibold text-red-600 text-base">Total Credit: KSh {fmt(Math.abs(data.total))}</div>
        </div>
      </div>
    </div>
  );
}

export default function APCreditMemos() {
  const [showCreate, setShowCreate] = useState(false);
  const [viewMemo, setViewMemo] = useState<APMemo | undefined>();
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));

  const qparams = new URLSearchParams();
  if (search) qparams.set("search", search);
  if (dateFrom) qparams.set("dateFrom", dateFrom);
  if (dateTo) qparams.set("dateTo", dateTo);
  qparams.set("limit", "100");

  const { data, isLoading } = useQuery<{ data: APMemo[]; total: number }>({
    queryKey: ["ap-credit-memos", search, dateFrom, dateTo],
    queryFn: () => api.get(`/credit-memos/ap?${qparams.toString()}`).then(r => r.data),
  });

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">A/P Credit Memos</h1>
          <p className="text-gray-500 text-sm">{data?.total ?? 0} credit memos</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={16} /> New A/P Credit Memo
        </button>
      </div>

      <div className="mb-4 space-y-2">
        <div className="relative w-56">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm w-full focus:outline-none focus:ring-2 focus:ring-orange-400" placeholder="Search" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Memo #</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Base Invoice</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Supplier</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="text-center py-12 text-gray-400">Loading…</td></tr>
            ) : data?.data.length === 0 ? (
              <tr><td colSpan={6} className="text-center py-12 text-gray-400">No A/P credit memos found</td></tr>
            ) : data?.data.map(m => (
              <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50 cursor-pointer" onClick={() => setViewMemo(m)}>
                <td className="px-4 py-3 font-mono text-xs text-orange-700 font-medium">{m.invoiceNo}</td>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">{(m as any).baseSI?.invoiceNo ?? <span className="text-gray-300 italic">Manual</span>}</td>
                <td className="px-4 py-3 text-gray-700">{m.supplier?.name}</td>
                <td className="px-4 py-3 text-gray-500">{m.branch?.name}</td>
                <td className="px-4 py-3 text-gray-500">{new Date(m.date).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-right font-medium text-red-600">KSh {Math.abs(m.total).toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                <td className="px-4 py-3"><Eye size={14} className="text-gray-400 hover:text-orange-600" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCreate && <CreateDialog onClose={() => setShowCreate(false)} />}
      {viewMemo && <APMemoDetailDialog memo={viewMemo} onClose={() => setViewMemo(undefined)} />}
    </div>
  );
}
