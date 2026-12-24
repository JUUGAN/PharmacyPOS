import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Search, Eye, X, Plus, Printer, AlertTriangle, DollarSign, Ban } from "lucide-react";
import api from "../../lib/api";

// ─── Types ────────────────────────────────────────────────────────────────────
interface InvoiceItem {
  id: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  lineTotal: number;
  batchNo?: string;
  item?: { name: string; code: string; uom?: { code: string } };
}

interface Payment {
  id: string;
  paymentNo?: string;
  method: string;
  amount: number;
  date: string;
  mpesaRef?: string;
  chequeNo?: string;
}

interface Invoice {
  id: string;
  invoiceNo: string;
  status: string;
  paymentStatus: string;
  customerId?: string;
  customer?: { name: string; code: string };
  branch?: { name: string };
  branchId: string;
  date: string;
  dueDate?: string;
  total: number;
  paid: number;
  balance: number;
  subTotal?: number;
  taxAmount?: number;
  discount?: number;
  invoiceDiscount?: number;
  notes?: string;
  prescriptionNo?: string;
  doctorName?: string;
  quotationId?: string;
  quotation?: { id: string; quotNo: string; status: string; createdAt: string };
  baseInvoice?: { id: string; invoiceNo: string; type: string };
  creditMemos?: Array<{ id: string; invoiceNo: string; total: number; date: string; status: string }>;
  items?: InvoiceItem[];
  payments?: Payment[];
}

const PAY_COLORS: Record<string, string> = {
  PAID: "bg-green-100 text-green-700",
  PARTIAL: "bg-yellow-100 text-yellow-700",
  UNPAID: "bg-red-100 text-red-700",
};
const STATUS_COLORS: Record<string, string> = {
  POSTED: "bg-blue-100 text-blue-700",
  DRAFT: "bg-gray-100 text-gray-600",
  VOID: "bg-red-100 text-red-700",
  CANCELLED: "bg-red-100 text-red-700",
};

function Chip({ label, colors }: { label: string; colors: Record<string, string> }) {
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${colors[label] ?? "bg-gray-100 text-gray-600"}`}>{label}</span>;
}

function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }
function fmtDate(d: string) { return new Date(d).toLocaleDateString("en-KE"); }

// ─── Record Payment Dialog ─────────────────────────────────────────────────────
const PAY_METHODS = ["CASH", "MPESA", "CREDIT", "CHEQUE", "CARD", "INSURANCE"];

function RecordPaymentDialog({ inv, onClose, onSuccess }: { inv: Invoice; onClose: () => void; onSuccess: () => void }) {
  const [method, setMethod] = useState("CASH");
  const [amount, setAmount] = useState(String(inv.balance.toFixed(2)));
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");

  const mut = useMutation({
    mutationFn: () => api.post(`/sales/${inv.id}/payment`, {
      method,
      amount: parseFloat(amount),
      ...(method === "MPESA" ? { mpesaRef: ref } : {}),
      ...(method === "CHEQUE" ? { chequeNo: ref } : {}),
      notes: notes || undefined,
    }),
    onSuccess: () => { onSuccess(); onClose(); },
    onError: (e: any) => setErr(e.response?.data?.error ?? e.message),
  });

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold text-gray-800">Record Payment</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="bg-teal-50 rounded-lg p-3 text-sm flex justify-between">
            <span className="text-gray-600">{inv.invoiceNo} — Outstanding</span>
            <span className="font-bold text-teal-700">KSh {fmt(inv.balance)}</span>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Payment Method</label>
            <div className="flex flex-wrap gap-2">
              {PAY_METHODS.map(m => (
                <button key={m} onClick={() => setMethod(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${method === m ? "bg-teal-600 text-white border-teal-600" : "border-gray-200 text-gray-600 hover:border-teal-400"}`}>
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Amount (KSh)</label>
            <input type="number" step="0.01" value={amount} onChange={e => setAmount(e.target.value)}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
          </div>
          {(method === "MPESA" || method === "CHEQUE") && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{method === "MPESA" ? "M-Pesa Reference" : "Cheque No."}</label>
              <input value={ref} onChange={e => setRef(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Notes (optional)</label>
            <input value={notes} onChange={e => setNotes(e.target.value)}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
          </div>
          {err && <p className="text-red-600 text-sm">{err}</p>}
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t bg-gray-50 rounded-b-xl">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={mut.isPending || !amount}
            className="px-5 py-2 text-sm bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 font-medium">
            {mut.isPending ? "Saving…" : "Record Payment"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Void Dialog ──────────────────────────────────────────────────────────────
function VoidDialog({ inv, onClose, onSuccess }: { inv: Invoice; onClose: () => void; onSuccess: () => void }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const mut = useMutation({
    mutationFn: () => api.post(`/sales/${inv.id}/void`, { reason }),
    onSuccess: () => { onSuccess(); onClose(); },
    onError: (e: any) => setErr(e.response?.data?.error ?? e.message),
  });

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4">
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="bg-red-100 rounded-full p-2"><AlertTriangle size={20} className="text-red-600" /></div>
            <h2 className="text-lg font-semibold text-gray-800">Void Invoice?</h2>
          </div>
          <p className="text-sm text-gray-600 mb-4">This will void <strong>{inv.invoiceNo}</strong> and return all stock. This cannot be undone.</p>
          <div className="mb-4">
            <label className="block text-xs font-medium text-gray-600 mb-1">Reason (optional)</label>
            <input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Customer returned goods"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400" />
          </div>
          {err && <p className="text-red-600 text-sm mb-3">{err}</p>}
          <div className="flex gap-3 justify-end">
            <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
            <button onClick={() => mut.mutate()} disabled={mut.isPending}
              className="px-5 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 font-medium">
              {mut.isPending ? "Voiding…" : "Void Invoice"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Invoice Detail Dialog ────────────────────────────────────────────────────
function InvoiceDetailDialog({ inv, onClose, onRefresh }: { inv: Invoice; onClose: () => void; onRefresh: () => void }) {
  const navigate = useNavigate();
  const [showPayment, setShowPayment] = useState(false);
  const [showVoid, setShowVoid] = useState(false);
  const { data, refetch } = useQuery<Invoice>({
    queryKey: ["invoice", inv.id],
    queryFn: () => api.get(`/sales/${inv.id}`).then(r => r.data),
  });
  const full = data ?? inv;
  const isOverdue = full.dueDate && full.balance > 0 && new Date(full.dueDate) < new Date();

  function handlePrint() {
    const w = window.open("", "_blank", "width=800,height=600");
    if (!w) return;
    const html = `<!DOCTYPE html><html><head><title>${full.invoiceNo}</title>
<style>
body{font-family:sans-serif;padding:24px;font-size:13px;color:#111}
h1{font-size:18px;margin:0}h2{font-size:14px;margin:4px 0}
.header{display:flex;justify-content:space-between;margin-bottom:16px}
table{width:100%;border-collapse:collapse;margin:12px 0}
th,td{border-bottom:1px solid #eee;padding:6px 8px;text-align:left}
th{background:#f5f5f5;font-size:11px;text-transform:uppercase}
.right{text-align:right}.totals{width:280px;margin-left:auto}
.total-row{display:flex;justify-content:space-between;padding:4px 0}
.grand-total{font-weight:bold;border-top:2px solid #333;padding-top:6px}
</style></head><body>
<div class="header">
  <div><h1>INVOICE</h1><h2>${full.invoiceNo}</h2></div>
  <div style="text-align:right">
    <div>Date: ${fmtDate(full.date)}</div>
    ${full.dueDate ? `<div>Due: ${fmtDate(full.dueDate)}</div>` : ""}
    <div>Status: ${full.paymentStatus}</div>
  </div>
</div>
<div>Customer: <strong>${full.customer?.name ?? "Walk-in"}</strong></div>
<div>Branch: ${full.branch?.name ?? ""}</div>
<table>
<thead><tr><th>Item</th><th>Code</th><th>UoM</th><th class="right">Qty</th><th class="right">Unit Price</th><th class="right">Total</th></tr></thead>
<tbody>${(full.items ?? []).map(it => `<tr><td>${it.item?.name ?? ""}</td><td>${it.item?.code ?? ""}</td><td>${it.item?.uom?.code ?? ""}</td><td class="right">${it.quantity}</td><td class="right">KSh ${fmt(it.unitPrice)}</td><td class="right">KSh ${fmt(it.lineTotal)}</td></tr>`).join("")}</tbody>
</table>
<div class="totals">
  <div class="total-row"><span>Subtotal</span><span>KSh ${fmt(full.subTotal ?? 0)}</span></div>
  ${(full.discount ?? 0) > 0 ? `<div class="total-row"><span>Discount</span><span>-KSh ${fmt(full.discount ?? 0)}</span></div>` : ""}
  ${(full.taxAmount ?? 0) > 0 ? `<div class="total-row"><span>VAT</span><span>KSh ${fmt(full.taxAmount ?? 0)}</span></div>` : ""}
  <div class="total-row grand-total"><span>TOTAL</span><span>KSh ${fmt(full.total)}</span></div>
  <div class="total-row" style="color:green"><span>Paid</span><span>KSh ${fmt(full.paid)}</span></div>
  ${full.balance > 0 ? `<div class="total-row" style="color:red"><span>Balance</span><span>KSh ${fmt(full.balance)}</span></div>` : ""}
</div>
${full.notes ? `<p style="margin-top:16px;color:#666">Notes: ${full.notes}</p>` : ""}
</body></html>`;
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">{full.invoiceNo}</h2>
            <div className="flex gap-2 mt-1 flex-wrap">
              <Chip label={full.status} colors={STATUS_COLORS} />
              <Chip label={full.paymentStatus} colors={PAY_COLORS} />
              {isOverdue && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 flex items-center gap-1"><AlertTriangle size={10} /> OVERDUE</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {full.status === "POSTED" && full.balance > 0.001 && (
              <button onClick={() => setShowPayment(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 text-white text-xs font-medium rounded-lg hover:bg-teal-700">
                <DollarSign size={12} /> Receive Payment
              </button>
            )}
            <button onClick={handlePrint} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 text-xs font-medium rounded-lg hover:bg-gray-200">
              <Printer size={12} /> Print
            </button>
            {full.status === "POSTED" && (
              <button onClick={() => setShowVoid(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-700 text-xs font-medium rounded-lg hover:bg-red-100 border border-red-200">
                <Ban size={12} /> Void
              </button>
            )}
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 ml-1"><X size={20} /></button>
          </div>
        </div>

        <div className="p-6">
          {/* Meta */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-5 text-sm">
            <div><span className="text-gray-500">Customer: </span><span className="font-medium">{full.customer?.name ?? "Walk-in"}</span></div>
            <div><span className="text-gray-500">Branch: </span><span className="font-medium">{full.branch?.name}</span></div>
            <div><span className="text-gray-500">Date: </span><span className="font-medium">{fmtDate(full.date)}</span></div>
            {full.dueDate && (
              <div><span className="text-gray-500">Due Date: </span>
                <span className={`font-medium ${isOverdue ? "text-red-600" : ""}`}>{fmtDate(full.dueDate)}</span>
              </div>
            )}
            {full.prescriptionNo && <div><span className="text-gray-500">Rx #: </span><span className="font-medium">{full.prescriptionNo}</span></div>}
            {full.doctorName && <div><span className="text-gray-500">Doctor: </span><span className="font-medium">{full.doctorName}</span></div>}
          </div>

          {/* Items */}
          <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Items</h3>
          <table className="w-full text-sm border-collapse mb-4">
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
              {(full.items ?? []).map(it => (
                <tr key={it.id} className="border-b border-gray-50">
                  <td className="px-3 py-2">{it.item?.name}</td>
                  <td className="px-3 py-2 text-gray-400 text-xs font-mono">{it.item?.code}</td>
                  <td className="px-3 py-2 text-gray-500">{it.item?.uom?.code}</td>
                  <td className="px-3 py-2 text-right">{it.quantity}</td>
                  <td className="px-3 py-2 text-right">{fmt(it.unitPrice)}</td>
                  <td className="px-3 py-2 text-right font-medium">{fmt(it.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="flex justify-end mb-4">
            <div className="w-64 space-y-1 text-sm">
              {(full.discount ?? 0) > 0 && <div className="flex justify-between text-gray-500"><span>Discount</span><span>-KSh {fmt(full.discount!)}</span></div>}
              {(full.taxAmount ?? 0) > 0 && <div className="flex justify-between text-gray-500"><span>VAT</span><span>KSh {fmt(full.taxAmount!)}</span></div>}
              <div className="flex justify-between font-semibold border-t pt-2"><span>Total</span><span>KSh {fmt(full.total)}</span></div>
              <div className="flex justify-between text-green-600"><span>Paid</span><span>KSh {fmt(full.paid)}</span></div>
              {full.balance > 0.001 && <div className="flex justify-between text-red-600 font-medium"><span>Balance</span><span>KSh {fmt(full.balance)}</span></div>}
            </div>
          </div>

          {/* Payments */}
          {(full.payments ?? []).length > 0 && (
            <>
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Payments</h3>
              <div className="space-y-1 mb-4">
                {full.payments!.map(p => (
                  <div key={p.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2 text-sm">
                    <span className="text-gray-600 font-medium">{p.method}</span>
                    <span className="text-gray-400 text-xs font-mono">{p.paymentNo}</span>
                    {p.mpesaRef && <span className="text-gray-400 text-xs">{p.mpesaRef}</span>}
                    {p.chequeNo && <span className="text-gray-400 text-xs">Chq: {p.chequeNo}</span>}
                    <span className="font-medium text-gray-800">KSh {fmt(p.amount)}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Notes */}
          {full.notes && <p className="text-sm text-gray-500 bg-gray-50 rounded-lg px-3 py-2 mb-4">📝 {full.notes}</p>}

          {/* Document Chain */}
          {(full.quotation || full.baseInvoice || (full.creditMemos ?? []).length > 0) && (
            <>
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2 mt-2">Document Chain</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {full.quotation && (
                  <button onClick={() => { onClose(); navigate(`/sales/quotations?open=${full.quotation!.quotNo}`); }}
                    className="bg-purple-50 border border-purple-200 text-purple-700 rounded-lg px-3 py-2 font-mono hover:bg-purple-100 transition">
                    📄 {full.quotation.quotNo}
                  </button>
                )}
                {full.quotation && <span className="text-gray-300 font-bold">→</span>}
                {full.baseInvoice ? (
                  <>
                    <button onClick={() => { onClose(); navigate(`/sales/invoices?open=${full.baseInvoice!.invoiceNo}`); }}
                      className="bg-blue-50 border border-blue-200 text-blue-700 rounded-lg px-3 py-2 font-mono hover:bg-blue-100 transition">
                      🧾 {full.baseInvoice.invoiceNo}
                    </button>
                    <span className="text-gray-300 font-bold">→</span>
                    <span className="bg-teal-50 border border-teal-200 text-teal-700 rounded-lg px-3 py-2 font-mono font-semibold">
                      📝 {full.invoiceNo}
                    </span>
                  </>
                ) : (
                  <span className="bg-blue-50 border border-blue-200 text-blue-700 rounded-lg px-3 py-2 font-mono font-semibold">
                    🧾 {full.invoiceNo}
                  </span>
                )}
                {(full.payments ?? []).length > 0 && (
                  <>
                    <span className="text-gray-300 font-bold">→</span>
                    <span className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-3 py-2">
                      💳 {full.payments!.length} pmt{full.payments!.length !== 1 ? "s" : ""}
                    </span>
                  </>
                )}
                {(full.creditMemos ?? []).map(cm => (
                  <span key={cm.id} className="flex items-center gap-2">
                    <span className="text-gray-300 font-bold">→</span>
                    <button onClick={() => { onClose(); navigate(`/sales/ar-credit-memos?open=${cm.invoiceNo}`); }}
                      className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 font-mono hover:bg-red-100 transition">
                      📋 {cm.invoiceNo}
                    </button>
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {showPayment && <RecordPaymentDialog inv={full} onClose={() => setShowPayment(false)} onSuccess={() => { refetch(); onRefresh(); }} />}
      {showVoid && <VoidDialog inv={full} onClose={() => setShowVoid(false)} onSuccess={() => { refetch(); onRefresh(); onClose(); }} />}
    </div>
  );
}

// ─── New Invoice Line type ────────────────────────────────────────────────────
interface LineItem { itemId: string; name: string; code: string; uom: string; qty: number; unitPrice: number; discount: number; taxRate: number; }

function NewInvoiceForm({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [customerId, setCustomerId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [prescriptionNo, setPrescriptionNo] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [lines, setLines] = useState<LineItem[]>([]);
  const [payments, setPayments] = useState<{ method: string; amount: string; ref: string }[]>([{ method: "CASH", amount: "", ref: "" }]);
  const [err, setErr] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const [dItemSearch, setDItemSearch] = useState("");
  const itemRef = useRef<HTMLInputElement>(null);

  useEffect(() => { const t = setTimeout(() => setDItemSearch(itemSearch), 300); return () => clearTimeout(t); }, [itemSearch]);

  const { data: customers = [] } = useQuery<any[]>({ queryKey: ["customers-list"], queryFn: () => api.get("/business-partners?type=CUSTOMER&limit=200").then(r => r.data) });
  const { data: branches = [] } = useQuery<any[]>({ queryKey: ["branches-list"], queryFn: () => api.get("/branches").then(r => r.data) });
  const { data: itemResults } = useQuery<any>({
    queryKey: ["item-search", dItemSearch],
    queryFn: () => dItemSearch.length >= 2 ? api.get(`/items?search=${dItemSearch}&limit=10`).then(r => r.data) : Promise.resolve({ data: [] }),
    enabled: dItemSearch.length >= 2,
  });

  const addLine = useCallback((item: any) => {
    const price = item.price2 ?? item.price1 ?? item.price3 ?? 0;
    setLines(prev => [...prev, { itemId: item.id, name: item.name, code: item.code, uom: item.uom?.code ?? "", qty: 1, unitPrice: price, discount: 0, taxRate: item.taxRate ?? 0 }]);
    setItemSearch("");
    setDItemSearch("");
    itemRef.current?.focus();
  }, []);

  const updateLine = (i: number, field: string, val: string | number) => setLines(prev => prev.map((l, idx) => idx === i ? { ...l, [field]: val } : l));
  const removeLine = (i: number) => setLines(prev => prev.filter((_, idx) => idx !== i));

  const subTotal = lines.reduce((s, l) => s + l.qty * l.unitPrice * (1 - l.discount / 100), 0);
  const tax = lines.reduce((s, l) => s + l.qty * l.unitPrice * (1 - l.discount / 100) * (l.taxRate / 100), 0);
  const total = subTotal + tax;
  const paid = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const balance = total - paid;

  const mut = useMutation({
    mutationFn: () => api.post("/sales", {
      customerId: customerId || undefined,
      branchId,
      date,
      dueDate: dueDate || undefined,
      notes: notes || undefined,
      prescriptionNo: prescriptionNo || undefined,
      doctorName: doctorName || undefined,
      items: lines.map(l => ({ itemId: l.itemId, quantity: l.qty, unitPrice: l.unitPrice, discount: l.discount, taxRate: l.taxRate })),
      payments: payments.filter(p => parseFloat(p.amount) > 0).map(p => ({ method: p.method, amount: parseFloat(p.amount), ...(p.method === "MPESA" ? { mpesaRef: p.ref } : {}), ...(p.method === "CHEQUE" ? { chequeNo: p.ref } : {}) })),
    }),
    onSuccess: () => { onSuccess(); onClose(); },
    onError: (e: any) => setErr(e.response?.data?.error ?? e.message),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold text-gray-800">New AR Invoice</h2>
          <button onClick={onClose}><X size={20} className="text-gray-400 hover:text-gray-600" /></button>
        </div>
        <div className="p-6 space-y-5">
          {/* Header fields */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Customer</label>
              <select value={customerId} onChange={e => setCustomerId(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                <option value="">Walk-in</option>
                {customers.map((c: any) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Branch *</label>
              <select value={branchId} onChange={e => setBranchId(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                <option value="">Select branch…</option>
                {branches.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Date *</label>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Due Date</label>
              <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Prescription #</label>
              <input value={prescriptionNo} onChange={e => setPrescriptionNo(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Doctor</label>
              <input value={doctorName} onChange={e => setDoctorName(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
            </div>
          </div>

          {/* Item search */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Add Item</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input ref={itemRef} value={itemSearch} onChange={e => setItemSearch(e.target.value)} placeholder="Search by name or code…"
                className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
              {(itemResults?.data ?? []).length > 0 && itemSearch.length >= 2 && (
                <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg max-h-56 overflow-y-auto">
                  {itemResults!.data.map((item: any) => (
                    <button key={item.id} onMouseDown={() => addLine(item)}
                      className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-teal-50 text-sm transition text-left">
                      <span><span className="font-medium">{item.name}</span> <span className="text-gray-400 text-xs">{item.code}</span></span>
                      <span className="text-teal-600 font-medium">KSh {fmt(item.price2 ?? item.price1 ?? item.price3 ?? 0)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Lines table */}
          {lines.length > 0 && (
            <table className="w-full text-sm border-collapse">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Item</th>
                  <th className="text-right px-3 py-2 text-xs text-gray-500 border-b w-20">Qty</th>
                  <th className="text-right px-3 py-2 text-xs text-gray-500 border-b w-28">Unit Price</th>
                  <th className="text-right px-3 py-2 text-xs text-gray-500 border-b w-20">Disc%</th>
                  <th className="text-right px-3 py-2 text-xs text-gray-500 border-b w-28">Total</th>
                  <th className="w-10 border-b"></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} className="border-b border-gray-50">
                    <td className="px-3 py-2">
                      <div className="font-medium">{l.name}</div>
                      <div className="text-gray-400 text-xs font-mono">{l.code} · {l.uom}</div>
                    </td>
                    <td className="px-2 py-1">
                      <input type="number" min="0.01" step="1" value={l.qty} onChange={e => updateLine(i, "qty", parseFloat(e.target.value) || 0)} className="w-full text-right border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400" />
                    </td>
                    <td className="px-2 py-1">
                      <input type="number" min="0" step="0.01" value={l.unitPrice} onChange={e => updateLine(i, "unitPrice", parseFloat(e.target.value) || 0)} className="w-full text-right border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400" />
                    </td>
                    <td className="px-2 py-1">
                      <input type="number" min="0" max="100" value={l.discount} onChange={e => updateLine(i, "discount", parseFloat(e.target.value) || 0)} className="w-full text-right border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400" />
                    </td>
                    <td className="px-3 py-2 text-right font-medium">{fmt(l.qty * l.unitPrice * (1 - l.discount / 100))}</td>
                    <td className="px-2 py-2 text-center"><button onClick={() => removeLine(i)} className="text-gray-300 hover:text-red-500"><X size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {lines.length === 0 && <div className="text-center py-8 text-gray-400 text-sm border-2 border-dashed rounded-xl">No items added yet</div>}

          {/* Totals + Payments */}
          {lines.length > 0 && (
            <div className="grid grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">Payments</h4>
                {payments.map((p, i) => (
                  <div key={i} className="flex gap-2 mb-2">
                    <select value={p.method} onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, method: e.target.value } : pp))}
                      className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm flex-shrink-0 focus:outline-none focus:ring-1 focus:ring-teal-400">
                      {PAY_METHODS.map(m => <option key={m}>{m}</option>)}
                    </select>
                    <input type="number" min="0" step="0.01" placeholder="Amount" value={p.amount}
                      onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, amount: e.target.value } : pp))}
                      className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400" />
                    {payments.length > 1 && <button onClick={() => setPayments(prev => prev.filter((_, ii) => ii !== i))} className="text-gray-300 hover:text-red-500"><X size={14} /></button>}
                  </div>
                ))}
                <button onClick={() => setPayments(prev => [...prev, { method: "CASH", amount: "", ref: "" }])} className="text-xs text-teal-600 hover:text-teal-700">+ Add payment line</button>
              </div>
              <div className="text-sm space-y-1.5">
                <div className="flex justify-between text-gray-500"><span>Subtotal</span><span>KSh {fmt(subTotal)}</span></div>
                {tax > 0 && <div className="flex justify-between text-gray-500"><span>VAT</span><span>KSh {fmt(tax)}</span></div>}
                <div className="flex justify-between font-bold text-gray-800 border-t pt-1.5"><span>Total</span><span>KSh {fmt(total)}</span></div>
                <div className="flex justify-between text-green-600"><span>Paid</span><span>KSh {fmt(paid)}</span></div>
                <div className={`flex justify-between font-semibold ${balance > 0.01 ? "text-red-600" : "text-gray-400"}`}><span>Balance</span><span>KSh {fmt(balance)}</span></div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Notes</label>
            <input value={notes} onChange={e => setNotes(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
          </div>

          {err && <p className="text-red-600 text-sm">{err}</p>}
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t bg-gray-50 rounded-b-xl">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={mut.isPending || lines.length === 0 || !branchId}
            className="px-6 py-2 text-sm bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 font-medium">
            {mut.isPending ? "Posting…" : "Post Invoice"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
const STATUS_FILTERS = ["ALL", "POSTED", "VOID", "DRAFT"];
const PAY_FILTERS = ["ALL", "UNPAID", "PARTIAL", "PAID"];

export default function Invoices() {
  const qc = useQueryClient();
  const [urlParams] = useSearchParams();
  const openParam = urlParams.get("open") ?? "";
  const [search, setSearch] = useState(() => openParam || "");
  const [dSearch, setDSearch] = useState(() => openParam || "");
  const [status, setStatus] = useState("ALL");
  const [payStatus, setPayStatus] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [viewInv, setViewInv] = useState<Invoice | undefined>();
  const [showNew, setShowNew] = useState(false);
  const [autoOpened, setAutoOpened] = useState(false);

  useEffect(() => { const t = setTimeout(() => setDSearch(search), 300); return () => clearTimeout(t); }, [search]);

  const params = new URLSearchParams();
  if (status !== "ALL") params.set("status", status);
  if (dSearch) params.set("search", dSearch);
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);
  params.set("limit", "100");

  const { data, isLoading, refetch } = useQuery<{ data: Invoice[]; total: number }>({
    queryKey: ["invoices", status, payStatus, dSearch, dateFrom, dateTo],
    queryFn: () => api.get(`/sales?${params.toString()}`).then(r => {
      let d = r.data;
      if (payStatus !== "ALL") d = { ...d, data: d.data.filter((i: Invoice) => i.paymentStatus === payStatus) };
      return d;
    }),
  });

  useEffect(() => {
    if (openParam && !autoOpened && data?.data?.length === 1) {
      setViewInv(data.data[0]);
      setAutoOpened(true);
    }
  }, [openParam, data, autoOpened]);

  const today = new Date();
  const isOverdue = (inv: Invoice) => inv.dueDate && inv.balance > 0 && new Date(inv.dueDate) < today;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Sales Invoices</h1>
          <p className="text-gray-500 text-sm">{data?.total ?? 0} invoices</p>
        </div>
        <button onClick={() => setShowNew(true)} className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700">
          <Plus size={15} /> New Invoice
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {STATUS_FILTERS.map(s => (
            <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${status === s ? "bg-white shadow text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>{s}</button>
          ))}
        </div>
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {PAY_FILTERS.map(s => (
            <button key={s} onClick={() => setPayStatus(s)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${payStatus === s ? "bg-white shadow text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>{s}</button>
          ))}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 w-48" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <input type="date" className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        <span className="text-gray-400 text-sm">to</span>
        <input type="date" className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        {(dateFrom || dateTo) && <button onClick={() => { setDateFrom(""); setDateTo(""); }} className="text-xs text-gray-400 hover:text-red-500">Clear</button>}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Invoice #</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Customer</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Due Date</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Total</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Balance</th>
              <th className="px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
              <th className="px-4 py-3 text-xs text-gray-500 font-medium">Payment</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={10} className="text-center py-12 text-gray-400">Loading…</td></tr>
            ) : data?.data.length === 0 ? (
              <tr><td colSpan={10} className="text-center py-12 text-gray-400">No invoices found</td></tr>
            ) : data?.data.map(inv => {
              const overdue = isOverdue(inv);
              return (
                <tr key={inv.id} className={`border-b border-gray-50 hover:bg-gray-50 ${overdue ? "bg-red-50/40" : ""}`}>
                  <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{inv.invoiceNo}</td>
                  <td className="px-4 py-3 text-gray-700">{inv.customer?.name ?? <span className="text-gray-400 italic">Walk-in</span>}</td>
                  <td className="px-4 py-3 text-gray-500">{inv.branch?.name}</td>
                  <td className="px-4 py-3 text-gray-500">{fmtDate(inv.date)}</td>
                  <td className="px-4 py-3">
                    {inv.dueDate ? (
                      <span className={overdue ? "text-red-600 font-medium flex items-center gap-1" : "text-gray-500"}>
                        {overdue && <AlertTriangle size={11} />}{fmtDate(inv.dueDate)}
                      </span>
                    ) : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-gray-800">KSh {fmt(inv.total)}</td>
                  <td className={`px-4 py-3 text-right font-medium ${inv.balance > 0 ? "text-red-600" : "text-gray-400"}`}>{fmt(inv.balance)}</td>
                  <td className="px-4 py-3"><Chip label={inv.status} colors={STATUS_COLORS} /></td>
                  <td className="px-4 py-3"><Chip label={inv.paymentStatus} colors={PAY_COLORS} /></td>
                  <td className="px-4 py-3">
                    <button title="View" onClick={() => setViewInv(inv)} className="text-gray-400 hover:text-teal-600"><Eye size={15} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {viewInv && <InvoiceDetailDialog inv={viewInv} onClose={() => setViewInv(undefined)} onRefresh={() => { refetch(); qc.invalidateQueries({ queryKey: ["invoices"] }); }} />}
      {showNew && <NewInvoiceForm onClose={() => setShowNew(false)} onSuccess={() => { refetch(); qc.invalidateQueries({ queryKey: ["invoices"] }); }} />}
    </div>
  );
}
