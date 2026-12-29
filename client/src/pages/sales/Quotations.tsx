import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Plus, Search, X, Eye, FileText, CheckCircle, Ban, ArrowRightCircle, Layers, ChevronLeft } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";
import { DocLine, ARLineRow, AR_COLS, AddItemRow, DocSummaryBar, computeTotals } from "../../components/DocLineRow";
import { DateRangeFilter } from "../../components/DateRangeFilter";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Customer { id: string; code: string; name: string; phone?: string; }
interface Branch { id: string; code: string; name: string; }

interface QuotLine {
  id?: string; itemId: string; uomId: string; uomFactor?: number; qty: number; unitPrice: number; discount: number;
  taxRate: number; taxAmount: number; lineTotal: number;
  uom?: { code: string }; item?: { name: string; code: string };
}

interface Quotation {
  id: string; quotNo: string; status: string;
  customerId?: string; customer?: { name: string; code: string };
  branchId: string; branch?: { name: string };
  validUntil?: string; notes?: string;
  subTotal: number; taxAmount: number; discount: number; total: number;
  invoiceId?: string;
  invoice?: {
    id: string; invoiceNo: string; total: number; date: string; status: string;
    paymentStatus: string; paid: number; balance: number;
    payments?: Array<{ id: string; paymentNo?: string; method: string; amount: number; date: string }>;
    creditMemos?: Array<{ id: string; invoiceNo: string; total: number; date: string }>;
  };
  _count?: { lines: number };
  lines?: QuotLine[];
  createdAt: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  CONFIRMED: "bg-blue-100 text-blue-700",
  CONVERTED: "bg-green-100 text-green-700",
  CANCELLED: "bg-red-100 text-red-700",
};
function StatusBadge({ status }: { status: string }) {
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[status] ?? "bg-gray-100 text-gray-600"}`}>{status}</span>;
}
function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }

// ─── Quotation Editor ─────────────────────────────────────────────────────────

function QuotEditor({ existing, onClose }: { existing?: Quotation; onClose: () => void }) {
  const qc = useQueryClient();

  const { data: customers } = useQuery<Customer[]>({
    queryKey: ["bp-customers"],
    queryFn: () => api.get("/business-partners?type=CUSTOMER&limit=500").then(r => r.data.data),
  });
  const { data: branches } = useQuery<Branch[]>({
    queryKey: ["branches"],
    queryFn: () => api.get("/branches").then(r => r.data),
  });

  const [customerId, setCustomerId] = useState(existing?.customerId ?? "");
  const [branchId, setBranchId] = useState(existing?.branchId ?? "");
  const [validUntil, setValidUntil] = useState(existing?.validUntil?.slice(0, 10) ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [customerQ, setCustomerQ] = useState("");
  const [showCustomerDrop, setShowCustomerDrop] = useState(false);
  const [lines, setLines] = useState<DocLine[]>(() =>
    (existing?.lines ?? []).map(l => ({
      _key: l.id ?? String(Math.random()),
      itemId: l.itemId, itemCode: l.item?.code ?? "", itemName: l.item?.name ?? "",
      uomId: l.uomId, uomCode: l.uom?.code ?? "", uomFactor: l.uomFactor ?? 1,
      uomOptions: l.uomId ? [{ id: l.uomId, code: l.uom?.code ?? "PCS", factor: l.uomFactor ?? 1 }] : [],
      qty: l.qty, price: l.unitPrice, discount: l.discount, taxRate: l.taxRate,
      available: 0, costPrice: 0,
    }))
  );

  // Set branchId when branches load
  useEffect(() => { if (!branchId && branches?.[0]?.id) setBranchId(branches[0].id); }, [branches?.[0]?.id]);

  // Populate customer search text from existing
  useEffect(() => {
    if (existing?.customerId && customers) {
      const c = customers.find(x => x.id === existing.customerId);
      if (c) setCustomerQ(c.name);
    }
  }, [customers, existing?.customerId]);

  const selectedCustomer = customers?.find(c => c.id === customerId);
  const filteredCustomers = (customers ?? []).filter(c =>
    !customerQ || c.name.toLowerCase().includes(customerQ.toLowerCase()) || c.code.toLowerCase().includes(customerQ.toLowerCase())
  ).slice(0, 12);

  const customerMarkup: number = (selectedCustomer as any)?.useMarkup && (selectedCustomer as any)?.markup ? (selectedCustomer as any).markup : 0;
  const hasMarkupErrors = customerMarkup > 0 && lines.some(l => l.itemId && l.costPrice > 0 && l.price < l.costPrice * l.uomFactor * (1 + customerMarkup / 100));

  const [flashItemId, setFlashItemId] = useState<string | null>(null);
  function handleDuplicate(itemId: string) {
    setFlashItemId(itemId);
    setTimeout(() => setFlashItemId(null), 1200);
  }

  const save = useMutation({
    mutationFn: (body: any) => existing ? api.put(`/quotations/${existing.id}`, body) : api.post("/quotations", body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["quotations"] }); onClose(); },
  });

  function handleSave() {
    const valid = lines.filter(l => l.itemId);
    if (!valid.length || !branchId) return;
    save.mutate({
      customerId: customerId || undefined, branchId,
      validUntil: validUntil || undefined, notes: notes || undefined,
      lines: valid.map(l => ({ itemId: l.itemId, uomId: l.uomId, uomFactor: l.uomFactor ?? 1, qty: l.qty, unitPrice: l.price, discount: l.discount, taxRate: l.taxRate })),
    });
  }

  const { lineCount } = computeTotals(lines);

  return (
    <div className="min-h-full flex flex-col bg-white">
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-red-200 bg-red-50">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="flex items-center gap-1 text-sm text-gray-600 hover:text-teal-700 font-medium">
            <ChevronLeft size={16} />
            <span className="text-teal-700 underline-offset-2 hover:underline">Quotations</span>
          </button>
          {existing && (
            <><span className="text-gray-300">│</span><span className="text-sm font-semibold text-gray-800">{existing.quotNo}</span></>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onClose} className="px-4 py-1.5 text-sm border border-gray-200 bg-white rounded text-gray-600 hover:bg-gray-50">Clear</button>
          <button onClick={handleSave} disabled={save.isPending || !lineCount || hasMarkupErrors}
            title={hasMarkupErrors ? "One or more lines are below the customer's minimum price" : undefined}
            className="px-5 py-1.5 text-sm bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50 font-medium">
            {save.isPending ? "Saving…" : "Save quotation"}
          </button>
        </div>
      </div>

      {/* Partner Header */}
      <div className="border-b border-gray-200 px-6 py-4 bg-white">
        <div className="grid grid-cols-12 gap-x-4 gap-y-3">
          {/* Customer search */}
          <div className="col-span-5">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Customer</label>
            <div className="relative flex gap-2">
              <input
                className="flex-1 border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400"
                placeholder="Code, name or phone, then Enter"
                value={customerQ}
                onChange={e => { setCustomerQ(e.target.value); setShowCustomerDrop(true); if (!e.target.value) setCustomerId(""); }}
                onFocus={() => setShowCustomerDrop(true)}
                onBlur={() => setTimeout(() => setShowCustomerDrop(false), 150)}
              />
              <button type="button" onClick={() => setShowCustomerDrop(v => !v)}
                className="px-3 py-1.5 border border-gray-300 rounded text-sm text-gray-600 hover:bg-gray-50 bg-white">Search</button>
              {showCustomerDrop && filteredCustomers.length > 0 && (
                <div className="absolute z-50 top-full left-0 mt-1 w-80 bg-white border border-gray-200 rounded shadow-lg max-h-56 overflow-y-auto">
                  <div className="px-3 py-1.5 border-b cursor-pointer hover:bg-gray-50 text-sm text-gray-500 italic"
                    onMouseDown={() => { setCustomerId(""); setCustomerQ(""); setShowCustomerDrop(false); }}>
                    — Walk-in customer —
                  </div>
                  {filteredCustomers.map(c => (
                    <div key={c.id}
                      className="px-3 py-2 hover:bg-teal-50 cursor-pointer text-sm border-b border-gray-100 last:border-0"
                      onMouseDown={() => { setCustomerId(c.id); setCustomerQ(c.name); setShowCustomerDrop(false); }}>
                      <span className="font-mono text-xs text-gray-400 mr-2">{c.code}</span>
                      <span className="font-medium">{c.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Customer name */}
          <div className="col-span-4">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Customer name</label>
            <div className="border border-gray-200 rounded px-3 py-1.5 text-sm bg-gray-50 min-h-[34px] font-semibold text-gray-800">
              {selectedCustomer?.name ?? <span className="text-gray-400 font-normal">No customer selected</span>}
            </div>
          </div>

          {/* Branch */}
          <div className="col-span-3">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Branch *</label>
            <div className="flex items-center gap-1">
              <select value={branchId} onChange={e => setBranchId(e.target.value)}
                className="flex-1 border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400 bg-gray-50 font-semibold">
                {(branches ?? []).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          </div>

          {/* Second row */}
          {selectedCustomer && (
            <div className="col-span-2">
              <label className="block text-xs text-gray-400 mb-0.5">Code</label>
              <div className="text-sm font-mono text-gray-700">{selectedCustomer.code}</div>
            </div>
          )}
          {selectedCustomer?.phone && (
            <div className="col-span-2">
              <label className="block text-xs text-gray-400 mb-0.5">Phone</label>
              <div className="text-sm text-gray-700">{selectedCustomer.phone}</div>
            </div>
          )}

          <div className="col-span-3">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Valid Until</label>
            <DatePicker value={validUntil} onChange={setValidUntil} className="w-full" />
          </div>

          <div className="col-span-9">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Remarks</label>
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes / remarks…"
              className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400" />
          </div>
        </div>
      </div>

      {/* Lines */}
      <div className="flex-1 px-6 py-4">
        <div className="border border-gray-200 rounded overflow-x-auto">
          <table className="w-full min-w-[800px] text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">{AR_COLS}</thead>
            <tbody>
              {lines.length === 0 ? (
                <tr><td colSpan={11} className="text-center py-10 text-gray-400 text-sm">Scan or search for an item to add it.</td></tr>
              ) : (
                lines.map((l, i) => (
                  <ARLineRow key={l._key} lineNum={i + 1} line={l} markup={customerMarkup} flash={l.itemId === flashItemId}
                    onUpdate={updated => setLines(prev => prev.map(x => x._key === updated._key ? updated : x))}
                    onRemove={() => setLines(prev => prev.filter(x => x._key !== l._key))} />
                ))
              )}
              <AddItemRow onAdd={newLine => setLines(prev => [...prev, newLine])} colSpan={11}
                existingLines={lines} onDuplicate={handleDuplicate} markup={customerMarkup} />
            </tbody>
          </table>
        </div>

        <DocSummaryBar lines={lines} error={save.isError ? ((save.error as any)?.response?.data?.error ?? "Error saving") : null}>
          <button onClick={onClose}
            className="px-5 py-2 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={handleSave} disabled={save.isPending || !lineCount}
            className="px-5 py-2 bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50 text-sm font-medium">
            {save.isPending ? "Saving…" : "Save quotation"}
          </button>
        </DocSummaryBar>
      </div>
    </div>
  );
}

// ─── View Dialog ──────────────────────────────────────────────────────────────

function QuotViewDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: q } = useQuery<Quotation>({ queryKey: ["quotation", id], queryFn: () => api.get(`/quotations/${id}`).then(r => r.data) });
  if (!q) return <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center"><div className="bg-white p-8 rounded-xl">Loading…</div></div>;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div><h2 className="text-lg font-semibold text-gray-800">{q.quotNo}</h2><StatusBadge status={q.status} /></div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-2 gap-4 mb-5 text-sm">
            <div><span className="text-gray-500">Customer: </span><span className="font-medium">{q.customer?.name ?? "Walk-in"}</span></div>
            <div><span className="text-gray-500">Branch: </span><span className="font-medium">{q.branch?.name}</span></div>
            <div><span className="text-gray-500">Valid Until: </span><span className="font-medium">{q.validUntil ? new Date(q.validUntil).toLocaleDateString() : "—"}</span></div>
            {q.invoice && <div><span className="text-gray-500">Invoice: </span><span className="font-medium text-green-600 font-mono">{q.invoice.invoiceNo}</span></div>}
            {q.notes && <div className="col-span-2"><span className="text-gray-500">Notes: </span><span>{q.notes}</span></div>}
          </div>
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">#</th>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Item</th>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">UoM</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Qty</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Unit Price</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Disc</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Total</th>
              </tr>
            </thead>
            <tbody>
              {(q.lines ?? []).map((l, i) => (
                <tr key={l.id} className="border-b border-gray-100">
                  <td className="px-3 py-2 text-xs text-gray-400">{i + 1}</td>
                  <td className="px-3 py-2">
                    <div className="font-mono text-xs text-teal-700">{l.item?.code}</div>
                    <div>{l.item?.name}</div>
                  </td>
                  <td className="px-3 py-2">{l.uom?.code}</td>
                  <td className="px-3 py-2 text-right">{l.qty}</td>
                  <td className="px-3 py-2 text-right">{fmt(l.unitPrice)}</td>
                  <td className="px-3 py-2 text-right">{l.discount}%</td>
                  <td className="px-3 py-2 text-right font-medium">{fmt(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end mt-4">
            <div className="w-64 space-y-1 text-sm">
              <div className="flex justify-between text-gray-500"><span>Sub-total</span><span>{fmt(q.subTotal)}</span></div>
              <div className="flex justify-between text-gray-500"><span>Discount</span><span>{fmt(q.discount)}</span></div>
              <div className="flex justify-between text-gray-500"><span>Tax</span><span>{fmt(q.taxAmount)}</span></div>
              <div className="flex justify-between font-semibold border-t pt-1"><span>Total</span><span>KSh {fmt(q.total)}</span></div>
            </div>
          </div>
          {q.invoice && (
            <div className="mt-5 pt-5 border-t border-gray-100">
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-3">Document Chain</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs mb-3">
                <span className="bg-purple-50 border border-purple-200 text-purple-700 rounded-lg px-3 py-2 font-mono font-semibold">📄 {q.quotNo}</span>
                <span className="text-gray-300 font-bold">→</span>
                <button onClick={() => { onClose(); navigate(`/sales/invoices?open=${q.invoice!.invoiceNo}`); }}
                  className="bg-blue-50 border border-blue-200 text-blue-700 rounded-lg px-3 py-2 font-mono hover:bg-blue-100 transition text-left">
                  🧾 Invoice: {q.invoice.invoiceNo}
                  <span className={`ml-2 px-1.5 py-0.5 rounded-full ${q.invoice.paymentStatus === "PAID" ? "bg-green-100 text-green-700" : "bg-orange-100 text-orange-700"}`}>{q.invoice.paymentStatus}</span>
                </button>
                {(q.invoice.payments ?? []).length > 0 && (
                  <><span className="text-gray-300 font-bold">→</span>
                  <span className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-3 py-2">
                    💳 {q.invoice.payments!.length} Payment{q.invoice.payments!.length !== 1 ? "s" : ""}
                    <span className="ml-1 text-green-500">· KSh {fmt(q.invoice.paid)}</span>
                  </span></>
                )}
                {(q.invoice.creditMemos ?? []).map(cm => (
                  <span key={cm.id} className="flex items-center gap-2">
                    <span className="text-gray-300 font-bold">→</span>
                    <button onClick={() => { onClose(); navigate(`/sales/ar-credit-memos?open=${cm.invoiceNo}`); }}
                      className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 font-mono hover:bg-red-100 transition">📋 {cm.invoiceNo}</button>
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="bg-gray-50 rounded-lg p-2 text-center"><p className="text-gray-400 mb-0.5">Invoice Total</p><p className="font-semibold text-gray-800">KSh {fmt(q.invoice.total)}</p></div>
                <div className="bg-green-50 rounded-lg p-2 text-center"><p className="text-gray-400 mb-0.5">Paid</p><p className="font-semibold text-green-700">KSh {fmt(q.invoice.paid)}</p></div>
                <div className={`rounded-lg p-2 text-center ${q.invoice.balance > 0 ? "bg-red-50" : "bg-gray-50"}`}>
                  <p className="text-gray-400 mb-0.5">Balance</p>
                  <p className={`font-semibold ${q.invoice.balance > 0 ? "text-red-700" : "text-gray-500"}`}>KSh {fmt(q.invoice.balance)}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Batch Selection Dialog ───────────────────────────────────────────────────

interface StockBatch { id: string; batchNo: string; expiryDate?: string; quantity: number; costPrice: number; }

function BatchSelectDialog({ quot, onConfirm, onClose }: {
  quot: Quotation; onConfirm: (ba: Record<string, string>) => void; onClose: () => void;
}) {
  const lines = quot.lines ?? [];
  const itemIds = [...new Set(lines.map(l => l.itemId))];
  const { data: batchMap, isLoading } = useQuery<Record<string, StockBatch[]>>({
    queryKey: ["item-batches", itemIds.join(","), quot.branchId],
    queryFn: () => api.get(`/inventory/item-batches?itemIds=${itemIds.join(",")}&branchId=${quot.branchId}`).then(r => r.data),
    enabled: itemIds.length > 0,
  });
  const [selected, setSelected] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!batchMap) return;
    setSelected(prev => {
      const next = { ...prev };
      for (const line of lines) {
        if (!next[line.id!]) {
          const batches = batchMap[line.itemId] ?? [];
          if (batches.length > 0) next[line.id!] = batches[0].batchNo;
        }
      }
      return next;
    });
  }, [batchMap]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div className="flex items-center gap-2"><Layers size={18} className="text-teal-600" /><h2 className="text-lg font-semibold">Select Batches</h2></div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto flex-1 p-6">
          {isLoading ? <p className="text-gray-400 text-sm">Loading batches…</p> : (
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-gray-500 border-b">
                <th className="text-left pb-2">Item</th><th className="text-right pb-2">Qty</th>
                <th className="text-left pb-2 pl-4">Batch</th><th className="text-right pb-2">Stock</th><th className="text-right pb-2">Expiry</th>
              </tr></thead>
              <tbody>
                {lines.map(line => {
                  const batches = batchMap?.[line.itemId] ?? [];
                  return (
                    <tr key={line.id} className="border-b border-gray-50">
                      <td className="py-2"><p className="font-medium">{line.item?.name}</p><p className="text-xs font-mono text-gray-400">{line.item?.code}</p></td>
                      <td className="py-2 text-right text-gray-600">{line.qty}</td>
                      <td className="py-2 pl-4">
                        {batches.length === 0 ? <span className="text-gray-400 text-xs italic">No batches (auto)</span> : (
                          <select className="border border-gray-200 rounded px-2 py-1 text-xs focus:ring-teal-400 focus:outline-none"
                            value={selected[line.id!] ?? ""} onChange={e => setSelected(prev => ({ ...prev, [line.id!]: e.target.value }))}>
                            {batches.map(b => <option key={b.id} value={b.batchNo}>{b.batchNo} — {b.quantity} available{b.expiryDate ? ` · exp ${new Date(b.expiryDate).toLocaleDateString()}` : ""}</option>)}
                          </select>
                        )}
                      </td>
                      <td className="py-2 text-right text-gray-600">{batches.find(b => b.batchNo === selected[line.id!])?.quantity ?? "—"}</td>
                      <td className="py-2 text-right text-gray-500 text-xs">{(() => { const exp = batches.find(b => b.batchNo === selected[line.id!])?.expiryDate; return exp ? new Date(exp).toLocaleDateString() : "—"; })()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={() => onConfirm(selected)} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700">Convert to Invoice</button>
        </div>
      </div>
    </div>
  );
}

function BatchSelectFullDialog({ quot, onConfirm, onClose }: { quot: Quotation; onConfirm: (ba: Record<string, string>) => void; onClose: () => void }) {
  const { data: full, isLoading } = useQuery<Quotation>({ queryKey: ["quotation", quot.id], queryFn: () => api.get(`/quotations/${quot.id}`).then(r => r.data) });
  if (isLoading || !full) return <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center"><div className="bg-white p-8 rounded-xl text-sm text-gray-500">Loading…</div></div>;
  return <BatchSelectDialog quot={full} onConfirm={onConfirm} onClose={onClose} />;
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const STATUSES = ["ALL", "DRAFT", "CONFIRMED", "CONVERTED", "CANCELLED"];

export default function Quotations() {
  const qc = useQueryClient();
  const [urlParams] = useSearchParams();
  const openParam = urlParams.get("open") ?? "";
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState(() => openParam || "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => openParam || "");
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [showEditor, setShowEditor] = useState(false);
  const [editItem, setEditItem] = useState<Quotation | undefined>();
  const [viewId, setViewId] = useState<string | undefined>();
  const [batchQuot, setBatchQuot] = useState<Quotation | undefined>();
  const [autoOpened, setAutoOpened] = useState(false);

  useEffect(() => { const t = setTimeout(() => setDebouncedSearch(search), 300); return () => clearTimeout(t); }, [search]);

  const params = new URLSearchParams();
  params.set("status", status);
  if (debouncedSearch) params.set("search", debouncedSearch);
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);
  params.set("limit", "100");

  const { data, isLoading } = useQuery<{ data: Quotation[]; total: number }>({
    queryKey: ["quotations", status, debouncedSearch, dateFrom, dateTo],
    queryFn: () => api.get(`/quotations?${params.toString()}`).then(r => r.data),
  });

  useEffect(() => {
    if (openParam && !autoOpened && data?.data?.length === 1) { setViewId(data.data[0].id); setAutoOpened(true); }
  }, [openParam, data, autoOpened]);

  const confirmQ = useMutation({ mutationFn: (id: string) => api.post(`/quotations/${id}/confirm`), onSuccess: () => qc.invalidateQueries({ queryKey: ["quotations"] }) });
  const convertQ = useMutation({
    mutationFn: ({ id, batchAssignments }: { id: string; batchAssignments: Record<string, string> }) => api.post(`/quotations/${id}/convert`, { batchAssignments }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["quotations"] }); setBatchQuot(undefined); },
  });
  const cancelQ = useMutation({ mutationFn: (id: string) => api.post(`/quotations/${id}/cancel`), onSuccess: () => qc.invalidateQueries({ queryKey: ["quotations"] }) });

  // Full-page editor mode
  if (showEditor) {
    return <QuotEditor existing={editItem} onClose={() => { setShowEditor(false); setEditItem(undefined); }} />;
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Quotations</h1>
          <p className="text-gray-500 text-sm">{data?.total ?? 0} quotations</p>
        </div>
        <button onClick={() => { setEditItem(undefined); setShowEditor(true); }}
          className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={16} /> New Quotation
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {STATUSES.map(s => (
            <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${status === s ? "bg-white shadow text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>{s}</button>
          ))}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 w-56" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Quot #</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Customer</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Valid Until</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Items</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Total</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} className="text-center py-12 text-gray-400">Loading…</td></tr>
            ) : data?.data.length === 0 ? (
              <tr><td colSpan={9} className="text-center py-12 text-gray-400">No quotations found</td></tr>
            ) : data?.data.map(q => (
              <tr key={q.id} className="border-b border-gray-50 hover:bg-gray-50 cursor-pointer" onClick={() => setViewId(q.id)}>
                <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{q.quotNo}</td>
                <td className="px-4 py-3 text-gray-700">{q.customer?.name ?? <span className="text-gray-400">Walk-in</span>}</td>
                <td className="px-4 py-3 text-gray-500">{q.branch?.name}</td>
                <td className="px-4 py-3 text-gray-500">{new Date(q.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-gray-500">{q.validUntil ? new Date(q.validUntil).toLocaleDateString() : "—"}</td>
                <td className="px-4 py-3 text-right text-gray-500">{q._count?.lines ?? "—"}</td>
                <td className="px-4 py-3 text-right font-medium text-gray-800">KSh {fmt(q.total)}</td>
                <td className="px-4 py-3"><StatusBadge status={q.status} /></td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center gap-2 justify-end">
                    {q.status === "DRAFT" && (
                      <>
                        <button title="Edit" onClick={() => { setEditItem(q); setShowEditor(true); }} className="text-gray-400 hover:text-blue-600"><FileText size={15} /></button>
                        <button title="Confirm" onClick={() => confirmQ.mutate(q.id)} className="text-gray-400 hover:text-blue-700"><CheckCircle size={15} /></button>
                        <button title="Cancel" onClick={() => { if (confirm("Cancel this quotation?")) cancelQ.mutate(q.id); }} className="text-gray-400 hover:text-red-600"><Ban size={15} /></button>
                      </>
                    )}
                    {q.status === "CONFIRMED" && (
                      <>
                        <button title="Convert to Invoice" onClick={() => setBatchQuot(q)} className="text-gray-400 hover:text-green-700"><ArrowRightCircle size={15} /></button>
                        <button title="Cancel" onClick={() => { if (confirm("Cancel this quotation?")) cancelQ.mutate(q.id); }} className="text-gray-400 hover:text-red-600"><Ban size={15} /></button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {viewId && <QuotViewDialog id={viewId} onClose={() => setViewId(undefined)} />}
      {batchQuot && <BatchSelectFullDialog quot={batchQuot} onConfirm={ba => convertQ.mutate({ id: batchQuot.id, batchAssignments: ba })} onClose={() => setBatchQuot(undefined)} />}
    </div>
  );
}
