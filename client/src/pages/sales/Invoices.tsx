import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import { DateRangeFilter } from "../../components/DateRangeFilter";
import { Search, Eye, X, Plus, AlertTriangle, DollarSign, Ban, ChevronLeft, Printer, ChevronDown } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";
import { DocLine, ARLineRow, AR_COLS, AddItemRow, DocSummaryBar, computeTotals } from "../../components/DocLineRow";
import { printSalesInvoiceA4, printSalesInvoiceThermal } from "../../lib/printTemplates";
import { usePrintSettings } from "../../hooks/usePrintSettings";

// ─── Types ────────────────────────────────────────────────────────────────────
interface InvoiceItem {
  id: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  lineTotal: number;
  batchNo?: string;
  uom?: { code: string };
  item?: { id: string; name: string; code: string; uom?: { code: string } };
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
const ALL_PAY_METHODS = ["CASH", "MPESA", "CREDIT", "CHEQUE", "CARD", "INSURANCE"];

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
              {ALL_PAY_METHODS.map(m => (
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
  const [printOpen, setPrintOpen] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const ps = usePrintSettings();
  const { data, refetch } = useQuery<Invoice>({
    queryKey: ["invoice", inv.id],
    queryFn: () => api.get(`/sales/${inv.id}`).then(r => r.data),
  });
  const full = data ?? inv;
  const isOverdue = full.dueDate && full.balance > 0 && new Date(full.dueDate) < new Date();

  useEffect(() => {
    if (!printOpen) return;
    const handler = (e: MouseEvent) => { if (printRef.current && !printRef.current.contains(e.target as Node)) setPrintOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [printOpen]);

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
            <div className="relative" ref={printRef}>
              <div className="flex items-center rounded-lg overflow-hidden border border-gray-200">
                <button onClick={() => printSalesInvoiceA4(full, ps)} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 text-xs font-medium hover:bg-gray-200">
                  <Printer size={12} /> Print A4
                </button>
                <button onClick={() => setPrintOpen(o => !o)} className="px-2 py-1.5 bg-gray-100 text-gray-700 hover:bg-gray-200 border-l border-gray-300">
                  <ChevronDown size={12} />
                </button>
              </div>
              {printOpen && (
                <div className="absolute right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-30 w-44 py-1">
                  <button onClick={() => { printSalesInvoiceA4(full, ps); setPrintOpen(false); }} className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2">
                    🗒 A4 / Laser Jet
                  </button>
                  <button onClick={() => { printSalesInvoiceThermal(full, ps); setPrintOpen(false); }} className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2">
                    🧾 80mm Thermal
                  </button>
                </div>
              )}
            </div>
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
                  <td className="px-3 py-2">
                    <button onClick={() => navigate(`/reports/stock-ledger?item=${it.item?.id}`, { state: { returnTo: `/sales/invoices?open=${full.invoiceNo}`, returnLabel: "Invoice" } })} className="text-left text-teal-700 hover:underline font-medium">{it.item?.name}</button>
                  </td>
                  <td className="px-3 py-2 text-gray-400 text-xs font-mono">{it.item?.code}</td>
                  <td className="px-3 py-2 text-gray-500">{it.uom?.code ?? it.item?.uom?.code}</td>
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
        {full.status === "POSTED" && full.balance > 0.001 && (
          <div className="border-t px-6 py-4 bg-gray-50 rounded-b-xl flex items-center justify-between">
            <div className="text-sm">
              <span className="text-gray-500">Outstanding: </span>
              <span className="font-semibold text-red-600">KSh {fmt(full.balance)}</span>
            </div>
            <button onClick={() => setShowPayment(true)} className="flex items-center gap-2 px-5 py-2 bg-teal-600 text-white text-sm font-semibold rounded-lg hover:bg-teal-700">
              <DollarSign size={14} /> Pay Now
            </button>
          </div>
        )}
      </div>

      {showPayment && <RecordPaymentDialog inv={full} onClose={() => setShowPayment(false)} onSuccess={() => { refetch(); onRefresh(); }} />}
      {showVoid && <VoidDialog inv={full} onClose={() => setShowVoid(false)} onSuccess={() => { refetch(); onRefresh(); onClose(); }} />}
    </div>
  );
}

// ─── Invoice Editor (full-page) ───────────────────────────────────────────────

function InvoiceEditor({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: customers } = useQuery<any[]>({ queryKey: ["bp-customers"], queryFn: () => api.get("/business-partners?type=CUSTOMER&limit=500").then(r => r.data.data) });
  const { data: branches } = useQuery<any[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });

  const [customerId, setCustomerId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [prescriptionNo, setPrescriptionNo] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [customerQ, setCustomerQ] = useState("");
  const [showCustomerDrop, setShowCustomerDrop] = useState(false);
  const [lines, setLines] = useState<DocLine[]>([]);
  const [payments, setPayments] = useState<{ method: string; amount: string; ref: string }[]>([{ method: "CASH", amount: "", ref: "" }]);

  useEffect(() => { if (!branchId && branches?.[0]?.id) setBranchId(branches[0].id); }, [branches?.[0]?.id]);

  const selectedCustomer = customers?.find(c => c.id === customerId);
  const filteredCustomers = (customers ?? []).filter(c =>
    !customerQ || c.name.toLowerCase().includes(customerQ.toLowerCase()) || c.code.toLowerCase().includes(customerQ.toLowerCase())
  ).slice(0, 12);

  const customerMarkup: number = (selectedCustomer?.useMarkup && selectedCustomer?.markup) ? selectedCustomer.markup : 0;
  const hasMarkupErrors = customerMarkup > 0 && lines.some(l => l.itemId && l.costPrice > 0 && l.price < l.costPrice * l.uomFactor * (1 + customerMarkup / 100));

  const [flashItemId, setFlashItemId] = useState<string | null>(null);
  function handleDuplicate(itemId: string) {
    setFlashItemId(itemId);
    setTimeout(() => setFlashItemId(null), 1200);
  }

  const { lineCount, totalBeforeTax } = computeTotals(lines);
  const tax = lines.filter(l => l.itemId).reduce((s, l) => s + l.qty * l.price * (1 - l.discount / 100) * (l.taxRate / 100), 0);
  const grandTotal = totalBeforeTax + tax;
  const paidAmt = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const balance = grandTotal - paidAmt;

  const mut = useMutation({
    mutationFn: () => api.post("/sales", {
      customerId: customerId || undefined, branchId, date,
      dueDate: dueDate || undefined, notes: notes || undefined,
      prescriptionNo: prescriptionNo || undefined, doctorName: doctorName || undefined,
      items: lines.filter(l => l.itemId).map(l => ({ itemId: l.itemId, uomId: l.uomId, uomFactor: l.uomFactor ?? 1, quantity: l.qty, unitPrice: l.price, discount: l.discount, taxRate: l.taxRate })),
      payments: payments.filter(p => parseFloat(p.amount) > 0).map(p => ({ method: p.method, amount: parseFloat(p.amount), ...(p.method === "MPESA" ? { mpesaRef: p.ref } : {}), ...(p.method === "CHEQUE" ? { chequeNo: p.ref } : {}) })),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["invoices"] }); onClose(); },
  });

  return (
    <div className="min-h-full flex flex-col bg-white">
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-teal-200 bg-teal-50">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="flex items-center gap-1 text-sm text-gray-600 hover:text-teal-700 font-medium">
            <ChevronLeft size={16} />
            <span className="text-teal-700 underline-offset-2 hover:underline">Invoices</span>
          </button>
          <span className="text-gray-300">│</span>
          <span className="text-sm font-semibold text-gray-700">New AR Invoice</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onClose} className="px-4 py-1.5 text-sm border border-gray-200 bg-white rounded text-gray-600 hover:bg-gray-50">Clear</button>
          <button onClick={() => mut.mutate()} disabled={mut.isPending || !lineCount || !branchId || hasMarkupErrors}
            title={hasMarkupErrors ? "One or more lines are below the customer's minimum price" : undefined}
            className="px-5 py-1.5 text-sm bg-teal-600 text-white rounded hover:bg-teal-700 disabled:opacity-50 font-medium">
            {mut.isPending ? "Posting…" : "Post invoice"}
          </button>
        </div>
      </div>

      {/* Partner Header */}
      <div className="border-b border-gray-200 px-6 py-4 bg-white">
        <div className="grid grid-cols-12 gap-x-4 gap-y-3">
          <div className="col-span-5">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Customer</label>
            <div className="relative flex gap-2">
              <input
                className="flex-1 border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400"
                placeholder="Code, name or phone"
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
                    onMouseDown={() => { setCustomerId(""); setCustomerQ(""); setShowCustomerDrop(false); }}>— Walk-in customer —</div>
                  {filteredCustomers.map((c: any) => (
                    <div key={c.id} className="px-3 py-2 hover:bg-teal-50 cursor-pointer text-sm border-b border-gray-100 last:border-0"
                      onMouseDown={() => { setCustomerId(c.id); setCustomerQ(c.name); setShowCustomerDrop(false); }}>
                      <span className="font-mono text-xs text-gray-400 mr-2">{c.code}</span><span className="font-medium">{c.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="col-span-4">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Customer name</label>
            <div className="border border-gray-200 rounded px-3 py-1.5 text-sm bg-gray-50 min-h-[34px] font-semibold text-gray-800">
              {selectedCustomer?.name ?? <span className="text-gray-400 font-normal">No customer selected</span>}
            </div>
          </div>
          <div className="col-span-3">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Branch *</label>
            <select value={branchId} onChange={e => setBranchId(e.target.value)}
              className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400 bg-gray-50 font-semibold">
              {(branches ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          {/* Row 2 */}
          <div className="col-span-2">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Date *</label>
            <DatePicker value={date} onChange={setDate} className="w-full" />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Due Date</label>
            <DatePicker value={dueDate} onChange={setDueDate} className="w-full" />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Prescription #</label>
            <input value={prescriptionNo} onChange={e => setPrescriptionNo(e.target.value)}
              className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400" />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Doctor</label>
            <input value={doctorName} onChange={e => setDoctorName(e.target.value)}
              className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400" />
          </div>
          <div className="col-span-4">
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
              {lines.length === 0
                ? <tr><td colSpan={11} className="text-center py-10 text-gray-400 text-sm">Scan or search for an item to add it.</td></tr>
                : lines.map((l, i) => (
                  <ARLineRow key={l._key} lineNum={i + 1} line={l} markup={customerMarkup} flash={l.itemId === flashItemId}
                    onUpdate={updated => setLines(prev => prev.map(x => x._key === updated._key ? updated : x))}
                    onRemove={() => setLines(prev => prev.filter(x => x._key !== l._key))} />
                ))}
              <AddItemRow onAdd={newLine => setLines(prev => [...prev, newLine])} colSpan={11}
                existingLines={lines} onDuplicate={handleDuplicate} markup={customerMarkup} />
            </tbody>
          </table>
        </div>

        {/* Payments + Summary */}
        <div className="mt-4 grid grid-cols-5 gap-6">
          <div className="col-span-2">
            <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">Payments</h4>
            {payments.map((p, i) => (
              <div key={i} className="flex gap-2 mb-2">
                <select value={p.method} onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, method: e.target.value } : pp))}
                  className="border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400">
                  {ALL_PAY_METHODS.map(m => <option key={m}>{m}</option>)}
                </select>
                <input type="number" min="0" step="0.01" placeholder="Amount" value={p.amount}
                  onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, amount: e.target.value } : pp))}
                  className="flex-1 border border-gray-200 rounded px-2 py-1.5 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400" />
                {payments.length > 1 && <button onClick={() => setPayments(prev => prev.filter((_, ii) => ii !== i))} className="text-gray-300 hover:text-red-500"><X size={14} /></button>}
              </div>
            ))}
            <button onClick={() => setPayments(prev => [...prev, { method: "CASH", amount: "", ref: "" }])} className="text-xs text-teal-600 hover:text-teal-700">+ Add payment line</button>
          </div>
          <div className="col-span-3">
            <DocSummaryBar lines={lines} error={mut.isError ? ((mut.error as any)?.response?.data?.error ?? "Error saving") : null}>
              <div className="text-sm text-gray-600 space-y-1 mr-auto">
                <div className="flex gap-8">
                  <span>Total: <strong className="text-gray-900">{grandTotal.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</strong></span>
                  <span>Paid: <strong className="text-green-700">{paidAmt.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</strong></span>
                  <span>Balance: <strong className={balance > 0.01 ? "text-red-600" : "text-gray-400"}>{balance.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</strong></span>
                </div>
              </div>
              <button onClick={onClose} className="px-5 py-2 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button onClick={() => mut.mutate()} disabled={mut.isPending || !lineCount || !branchId}
                className="px-5 py-2 bg-teal-600 text-white rounded hover:bg-teal-700 disabled:opacity-50 text-sm font-medium">
                {mut.isPending ? "Posting…" : "Post invoice"}
              </button>
            </DocSummaryBar>
          </div>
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
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo: string | undefined = (location.state as any)?.returnTo;
  const returnLabel: string = (location.state as any)?.returnLabel ?? "Items";
  const [urlParams] = useSearchParams();
  const openParam = urlParams.get("open") ?? "";
  const [search, setSearch] = useState(() => openParam || "");
  const [dSearch, setDSearch] = useState(() => openParam || "");
  const [status, setStatus] = useState("ALL");
  const [payStatus, setPayStatus] = useState("ALL");
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [viewInv, setViewInv] = useState<Invoice | undefined>();
  const [payInv, setPayInv] = useState<Invoice | undefined>();
  const [showEditor, setShowEditor] = useState(false);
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

  if (showEditor) {
    return <InvoiceEditor onClose={() => setShowEditor(false)} />;
  }

  return (
    <div className="p-6">
      {returnTo && (
        <button onClick={() => navigate(returnTo)} className="flex items-center gap-1 text-sm text-teal-600 hover:text-teal-700 font-medium mb-3">
          <ChevronLeft size={15} /> Back to {returnLabel}
        </button>
      )}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Sales Invoices</h1>
          <p className="text-gray-500 text-sm">{data?.total ?? 0} invoices</p>
        </div>
        <button onClick={() => setShowEditor(true)} className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700">
          <Plus size={15} /> New Invoice
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-gray-400 font-medium uppercase tracking-wide pl-1">Status</span>
          <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
            {STATUS_FILTERS.map(s => (
              <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${status === s ? "bg-white shadow text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>{s}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-gray-400 font-medium uppercase tracking-wide pl-1">Payment</span>
          <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
            {PAY_FILTERS.map(s => (
              <button key={s} onClick={() => setPayStatus(s)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${payStatus === s ? "bg-white shadow text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>{s}</button>
            ))}
          </div>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 w-48" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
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
                  <td className="px-4 py-3 flex items-center gap-2">
                    <button title="View" onClick={() => setViewInv(inv)} className="text-gray-400 hover:text-teal-600"><Eye size={15} /></button>
                    {inv.status === "POSTED" && inv.balance > 0.001 && (
                      <button title="Record Payment" onClick={() => setPayInv(inv)} className="text-teal-500 hover:text-teal-700">
                        <DollarSign size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {viewInv && <InvoiceDetailDialog inv={viewInv} onClose={() => setViewInv(undefined)} onRefresh={() => { refetch(); qc.invalidateQueries({ queryKey: ["invoices"] }); }} />}
      {payInv && <RecordPaymentDialog inv={payInv} onClose={() => setPayInv(undefined)} onSuccess={() => { setPayInv(undefined); refetch(); qc.invalidateQueries({ queryKey: ["invoices"] }); }} />}
    </div>
  );
}
