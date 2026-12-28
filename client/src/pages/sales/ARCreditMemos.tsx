import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, X, Search, ChevronDown, ChevronRight, FileText, Eye, Printer } from "lucide-react";
import api from "../../lib/api";
import { DateRangeFilter } from "../../components/DateRangeFilter";

interface Customer { id: string; code: string; name: string; }
interface Branch { id: string; name: string; }
interface InvoiceItem { id: string; itemId: string; quantity: number; unitPrice: number; discount: number; taxRate: number; lineTotal: number; batchNo?: string; item: { id: string; name: string; code: string; uom: { code: string } }; }
interface Invoice { id: string; invoiceNo: string; date: string; total: number; balance: number; paymentStatus: string; items: InvoiceItem[]; customer?: { name: string }; }
interface ARMemoItem { id: string; quantity: number; unitPrice: number; lineTotal: number; item?: { name: string; code: string; uom?: { code: string } }; }
interface ARMemo { id: string; invoiceNo: string; total: number; date: string; customer?: { name: string }; branch?: { name: string }; baseInvoice?: { invoiceNo: string }; notes?: string; items?: ARMemoItem[]; }

function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }

// ─── Line selection state per invoice ─────────────────────────────────────────

interface SelectedLine { invoiceItemId: string; itemId: string; batchNo?: string; name: string; uom: string; availableQty: number; unitPrice: number; discount: number; taxRate: number; returnQty: number; }

// ─── Create Dialog ────────────────────────────────────────────────────────────

function CreateDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: branches } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });
  const { data: customers } = useQuery<{ data: Customer[] }>({ queryKey: ["customers"], queryFn: () => api.get("/business-partners?type=CUSTOMER&limit=500").then(r => r.data) });

  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [fetchTrigger, setFetchTrigger] = useState(0);
  const [expandedInv, setExpandedInv] = useState<string | null>(null);
  const [selectedLines, setSelectedLines] = useState<SelectedLine[]>([]);
  const [manualMode, setManualMode] = useState(false);
  const [error, setError] = useState("");

  const { data: invoices, isLoading: invLoading } = useQuery<{ data: Invoice[] }>({
    queryKey: ["ar-inv-pick", customerId, branchId, dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/sales?customerId=${customerId}&branchId=${branchId}&dateFrom=${dateFrom}&dateTo=${dateTo}&status=POSTED&limit=100&type=INVOICE`).then(r => r.data),
    enabled: fetchTrigger > 0 && !!branchId,
  });

  // Fetch full invoice items when expanded
  const { data: fullInv } = useQuery<Invoice>({
    queryKey: ["ar-inv-detail", expandedInv],
    queryFn: () => api.get(`/sales/${expandedInv}`).then(r => r.data),
    enabled: !!expandedInv,
  });

  function toggleLine(invItem: InvoiceItem) {
    const existing = selectedLines.find(l => l.invoiceItemId === invItem.id);
    if (existing) {
      setSelectedLines(prev => prev.filter(l => l.invoiceItemId !== invItem.id));
    } else {
      setSelectedLines(prev => [...prev, {
        invoiceItemId: invItem.id,
        itemId: invItem.itemId,
        batchNo: invItem.batchNo,
        name: invItem.item.name,
        uom: invItem.item.uom.code,
        availableQty: invItem.quantity,
        unitPrice: invItem.unitPrice,
        discount: invItem.discount,
        taxRate: invItem.taxRate,
        returnQty: invItem.quantity,
      }]);
    }
  }

  function updateReturnQty(invoiceItemId: string, qty: number) {
    setSelectedLines(prev => prev.map(l => l.invoiceItemId === invoiceItemId ? { ...l, returnQty: Math.min(Math.max(0.001, qty), l.availableQty) } : l));
  }

  const total = selectedLines.reduce((s, l) => {
    const g = l.returnQty * l.unitPrice;
    return s + (g - g * (l.discount / 100)) * (1 + l.taxRate / 100);
  }, 0);

  // Which invoice does each selected line belong to?
  const baseInvoiceId = expandedInv ?? (selectedLines.length > 0 ? undefined : undefined);
  // We track which invoice each selected line came from
  const [lineInvMap, setLineInvMap] = useState<Record<string, string>>({});

  function handleExpandInv(invId: string) {
    setExpandedInv(prev => prev === invId ? null : invId);
  }

  function selectAll(inv: Invoice) {
    if (!fullInv || fullInv.id !== inv.id) return;
    const newLines = fullInv.items.map(item => ({
      invoiceItemId: item.id,
      itemId: item.itemId,
      batchNo: item.batchNo,
      name: item.item.name,
      uom: item.item.uom.code,
      availableQty: item.quantity,
      unitPrice: item.unitPrice,
      discount: item.discount,
      taxRate: item.taxRate,
      returnQty: item.quantity,
    }));
    setSelectedLines(prev => {
      const existing = new Set(prev.map(l => l.invoiceItemId));
      const toAdd = newLines.filter(l => !existing.has(l.invoiceItemId));
      return [...prev, ...toAdd];
    });
    setLineInvMap(prev => { const m = { ...prev }; newLines.forEach(l => { m[l.invoiceItemId] = inv.id; }); return m; });
  }

  const save = useMutation({
    mutationFn: (data: any) => api.post("/credit-memos/ar", data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ar-credit-memos"] }); onClose(); },
    onError: (e: any) => setError(e.response?.data?.error ?? "Error saving"),
  });

  function submit() {
    if (!branchId) { setError("Select a branch"); return; }
    if (selectedLines.length === 0 && !manualMode) { setError("Select at least one item to credit, or switch to manual mode"); return; }
    if ((selectedLines.length === 0 || manualMode) && !notes.trim()) { setError("A reason/comment is required when no base document is linked"); return; }
    // Find the base invoice id — take the first line's invoice
    const firstLineInvId = Object.values(lineInvMap)[0] ?? expandedInv;
    save.mutate({
      baseInvoiceId: manualMode ? undefined : firstLineInvId,
      branchId,
      customerId: customerId || undefined,
      notes: notes || undefined,
      items: selectedLines.map(l => ({ itemId: l.itemId, quantity: l.returnQty, unitPrice: l.unitPrice, discount: l.discount, taxRate: l.taxRate, batchNo: l.batchNo })),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold text-gray-800">New A/R Credit Memo</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>

        <div className="p-6 space-y-5">
          {/* Step 1 header */}
          <div className="bg-teal-50 border border-teal-100 rounded-lg p-3 text-sm text-teal-800 font-medium">
            Step 1 — Select customer &amp; date range, then search for posted invoices to draw from
          </div>

          {/* Filters */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Branch *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" value={branchId} onChange={e => setBranchId(e.target.value)}>
                <option value="">Select branch</option>
                {branches?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Customer</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" value={customerId} onChange={e => setCustomerId(e.target.value)}>
                <option value="">All / Walk-in</option>
                {customers?.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Date From</label>
              <input type="date" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Date To</label>
              <input type="date" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" value={dateTo} onChange={e => setDateTo(e.target.value)} />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button onClick={() => setFetchTrigger(t => t + 1)} disabled={!branchId} className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white px-4 py-2 rounded-lg text-sm font-medium">
              <Search size={14} /> Fetch Invoices
            </button>
            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
              <input type="checkbox" checked={manualMode} onChange={e => { setManualMode(e.target.checked); setSelectedLines([]); }} />
              Manual (no base document)
            </label>
          </div>

          {/* Step 2: Document list */}
          {fetchTrigger > 0 && !manualMode && (
            <div>
              <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-sm text-blue-800 font-medium mb-3">
                Step 2 — Expand an invoice and tick the items to credit
              </div>
              {invLoading ? (
                <p className="text-sm text-gray-400 py-4">Loading invoices…</p>
              ) : !invoices?.data?.length ? (
                <p className="text-sm text-gray-400 py-4">No posted invoices found for the selected criteria.</p>
              ) : (
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  {invoices.data.map(inv => (
                    <div key={inv.id} className="border-b border-gray-100 last:border-0">
                      {/* Invoice header row */}
                      <button
                        onClick={() => handleExpandInv(inv.id)}
                        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 text-left"
                      >
                        {expandedInv === inv.id ? <ChevronDown size={16} className="text-gray-400 shrink-0" /> : <ChevronRight size={16} className="text-gray-400 shrink-0" />}
                        <FileText size={15} className="text-teal-500 shrink-0" />
                        <span className="font-mono text-sm font-medium text-teal-700 w-32">{inv.invoiceNo}</span>
                        <span className="text-sm text-gray-500">{new Date(inv.date).toLocaleDateString()}</span>
                        <span className="ml-auto text-sm font-medium text-gray-800">KSh {fmt(inv.total)}</span>
                        <span className={`ml-4 text-xs px-2 py-0.5 rounded-full ${inv.paymentStatus === "PAID" ? "bg-green-100 text-green-700" : "bg-orange-100 text-orange-700"}`}>{inv.paymentStatus}</span>
                      </button>

                      {/* Expanded line items */}
                      {expandedInv === inv.id && (
                        <div className="bg-gray-50 border-t border-gray-100 px-4 py-3">
                          {!fullInv || fullInv.id !== inv.id ? (
                            <p className="text-sm text-gray-400">Loading items…</p>
                          ) : (
                            <>
                              <div className="flex justify-between items-center mb-2">
                                <span className="text-xs font-medium text-gray-500">Select items to credit:</span>
                                <button onClick={() => selectAll(inv)} className="text-xs text-teal-600 hover:underline">Select All</button>
                              </div>
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-xs text-gray-400 border-b border-gray-200">
                                    <th className="text-left pb-1 w-6"></th>
                                    <th className="text-left pb-1">Item</th>
                                    <th className="text-right pb-1">Sold Qty</th>
                                    <th className="text-right pb-1">Unit Price</th>
                                    <th className="text-right pb-1">Return Qty</th>
                                    <th className="text-right pb-1">Batch</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {fullInv.items.map(item => {
                                    const sel = selectedLines.find(l => l.invoiceItemId === item.id);
                                    return (
                                      <tr key={item.id} className="border-b border-gray-100 last:border-0">
                                        <td className="py-1.5">
                                          <input type="checkbox" checked={!!sel}
                                            onChange={() => { toggleLine(item); setLineInvMap(prev => ({ ...prev, [item.id]: inv.id })); }}
                                          />
                                        </td>
                                        <td className="py-1.5">
                                          <p className="font-medium">{item.item.name}</p>
                                          <p className="text-xs font-mono text-gray-400">{item.item.code} · {item.item.uom.code}</p>
                                        </td>
                                        <td className="py-1.5 text-right text-gray-600">{item.quantity}</td>
                                        <td className="py-1.5 text-right text-gray-600">{fmt(item.unitPrice)}</td>
                                        <td className="py-1.5 text-right">
                                          {sel ? (
                                            <input type="number" min="0.001" max={item.quantity} step="any"
                                              className="w-20 border border-teal-300 rounded px-2 py-0.5 text-right text-sm"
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

          {/* Selected lines summary */}
          {selectedLines.length > 0 && (
            <div className="border border-teal-200 rounded-lg bg-teal-50 p-4">
              <p className="text-xs font-medium text-teal-700 mb-2">Selected lines for credit ({selectedLines.length}):</p>
              <table className="w-full text-sm">
                <tbody>
                  {selectedLines.map(l => (
                    <tr key={l.invoiceItemId} className="border-b border-teal-100 last:border-0">
                      <td className="py-1 text-gray-700">{l.name} <span className="text-xs text-gray-400">{l.uom}</span></td>
                      <td className="py-1 text-right text-gray-600">×{l.returnQty}</td>
                      <td className="py-1 text-right font-medium text-gray-800">KSh {fmt(l.returnQty * l.unitPrice * (1 - l.discount / 100) * (1 + l.taxRate / 100))}</td>
                      <td className="py-1 pl-3">
                        <button onClick={() => setSelectedLines(p => p.filter(x => x.invoiceItemId !== l.invoiceItemId))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-right mt-2 font-semibold text-gray-800 text-sm">Total Credit: KSh {fmt(total)}</div>
            </div>
          )}

          {/* Notes / Reason — required when no base doc or manual mode */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Reason / Notes {(manualMode || selectedLines.length === 0) ? <span className="text-red-500">*required</span> : "(optional)"}
            </label>
            <textarea
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 resize-none"
              rows={2} value={notes} onChange={e => setNotes(e.target.value)}
              placeholder={manualMode ? "Required: explain the reason for this credit memo…" : "Optional notes…"}
            />
          </div>

          {error && <p className="text-red-500 text-sm">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
            <button onClick={submit} disabled={save.isPending} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50">{save.isPending ? "Saving…" : "Create Credit Memo"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Detail Dialog ────────────────────────────────────────────────────────────

function MemoDetailDialog({ memo, onClose }: { memo: ARMemo; onClose: () => void }) {
  function handlePrint() {
    const w = window.open("", "_blank", "width=800,height=600");
    if (!w) return;
    const html = `<!DOCTYPE html><html><head><title>${memo.invoiceNo}</title>
<style>body{font-family:sans-serif;padding:24px;font-size:13px}h1{font-size:18px;margin:0}
table{width:100%;border-collapse:collapse;margin:12px 0}th,td{border-bottom:1px solid #eee;padding:6px 8px;text-align:left}
th{background:#f5f5f5;font-size:11px;text-transform:uppercase}.right{text-align:right}
.total{font-weight:bold;font-size:15px;margin-top:8px;text-align:right;color:#dc2626}</style></head><body>
<h1>CREDIT MEMO</h1><h2>${memo.invoiceNo}</h2>
<div>Date: ${new Date(memo.date).toLocaleDateString("en-KE")}</div>
<div>Customer: ${memo.customer?.name ?? "Walk-in"}</div>
<div>Branch: ${memo.branch?.name ?? ""}</div>
${memo.baseInvoice ? `<div>Base Invoice: ${memo.baseInvoice.invoiceNo}</div>` : ""}
${memo.notes ? `<div>Notes: ${memo.notes}</div>` : ""}
<table><thead><tr><th>Item</th><th>Code</th><th>UoM</th><th class="right">Qty</th><th class="right">Unit Price</th><th class="right">Total</th></tr></thead>
<tbody>${(memo.items ?? []).map(it => `<tr><td>${it.item?.name ?? ""}</td><td>${it.item?.code ?? ""}</td><td>${it.item?.uom?.code ?? ""}</td><td class="right">${it.quantity}</td><td class="right">KSh ${fmt(it.unitPrice)}</td><td class="right">KSh ${fmt(it.lineTotal)}</td></tr>`).join("")}</tbody></table>
<p class="total">Total Credit: KSh ${fmt(Math.abs(memo.total))}</p>
</body></html>`;
    w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div>
            <h2 className="text-lg font-semibold">{memo.invoiceNo}</h2>
            <p className="text-xs text-gray-400 mt-0.5">{memo.baseInvoice ? `Base: ${memo.baseInvoice.invoiceNo}` : "Manual credit memo"}</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handlePrint} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 text-xs font-medium rounded-lg hover:bg-gray-200">
              <Printer size={12} /> Print
            </button>
            <button onClick={onClose}><X size={20} className="text-gray-400 hover:text-gray-600" /></button>
          </div>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><span className="text-gray-500">Customer: </span><span className="font-medium">{memo.customer?.name ?? "Walk-in"}</span></div>
            <div><span className="text-gray-500">Branch: </span><span className="font-medium">{memo.branch?.name}</span></div>
            <div><span className="text-gray-500">Date: </span><span className="font-medium">{new Date(memo.date).toLocaleDateString("en-KE")}</span></div>
            {memo.baseInvoice && <div><span className="text-gray-500">Base Invoice: </span><span className="font-mono font-medium text-teal-600">{memo.baseInvoice.invoiceNo}</span></div>}
          </div>
          {memo.notes && <p className="bg-yellow-50 border border-yellow-100 rounded-lg px-3 py-2 text-sm text-yellow-800">📝 {memo.notes}</p>}
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Item</th>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Code</th>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">UoM</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Qty</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Unit Price</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Total</th>
              </tr>
            </thead>
            <tbody>
              {(memo.items ?? []).map(it => (
                <tr key={it.id} className="border-b border-gray-50">
                  <td className="px-3 py-2">{it.item?.name}</td>
                  <td className="px-3 py-2 text-gray-400 text-xs font-mono">{it.item?.code}</td>
                  <td className="px-3 py-2 text-gray-500">{it.item?.uom?.code}</td>
                  <td className="px-3 py-2 text-right">{it.quantity}</td>
                  <td className="px-3 py-2 text-right">{fmt(it.unitPrice)}</td>
                  <td className="px-3 py-2 text-right font-medium">{fmt(Math.abs(it.lineTotal))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-right">
            <span className="text-sm text-gray-500 mr-3">Total Credit:</span>
            <span className="text-lg font-bold text-red-600">KSh {fmt(Math.abs(memo.total))}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ARCreditMemos() {
  const [showCreate, setShowCreate] = useState(false);
  const [viewMemo, setViewMemo] = useState<ARMemo | undefined>();
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));

  const qparams = new URLSearchParams();
  if (search) qparams.set("search", search);
  if (dateFrom) qparams.set("dateFrom", dateFrom);
  if (dateTo) qparams.set("dateTo", dateTo);
  qparams.set("limit", "100");

  const { data, isLoading } = useQuery<{ data: ARMemo[]; total: number }>({
    queryKey: ["ar-credit-memos", search, dateFrom, dateTo],
    queryFn: () => api.get(`/credit-memos/ar?${qparams.toString()}`).then(r => r.data),
  });

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">A/R Credit Memos</h1>
          <p className="text-gray-500 text-sm">{data?.total ?? 0} credit memos</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={16} /> New Credit Memo
        </button>
      </div>

      <div className="mb-4 space-y-2">
        <div className="relative w-56">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm w-full focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="Search" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
      </div>
        <input type="date" className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        <span className="text-gray-400 text-sm">to</span>
        <input type="date" className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        {(dateFrom || dateTo) && <button onClick={() => { setDateFrom(""); setDateTo(""); }} className="text-xs text-gray-400 hover:text-red-500">Clear</button>}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Memo #</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Base Invoice</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Customer</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Amount</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="text-center py-12 text-gray-400">Loading…</td></tr>
            ) : data?.data.length === 0 ? (
              <tr><td colSpan={6} className="text-center py-12 text-gray-400">No credit memos found</td></tr>
            ) : data?.data.map(m => (
              <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{m.invoiceNo}</td>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">{(m as any).baseInvoice?.invoiceNo ?? <span className="text-gray-300 italic">Manual</span>}</td>
                <td className="px-4 py-3 text-gray-700">{m.customer?.name ?? "Walk-in"}</td>
                <td className="px-4 py-3 text-gray-500">{m.branch?.name}</td>
                <td className="px-4 py-3 text-gray-500">{new Date(m.date).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-right font-medium text-red-600">KSh {Math.abs(m.total).toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                <td className="px-4 py-3"><button onClick={() => setViewMemo(m)} className="text-gray-400 hover:text-teal-600"><Eye size={15} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCreate && <CreateDialog onClose={() => setShowCreate(false)} />}
      {viewMemo && <MemoDetailDialog memo={viewMemo} onClose={() => setViewMemo(undefined)} />}
    </div>
  );
}
