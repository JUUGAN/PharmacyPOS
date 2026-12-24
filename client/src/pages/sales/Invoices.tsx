import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Search, Eye, X } from "lucide-react";
import api from "../../lib/api";

interface Invoice {
  id: string;
  invoiceNo: string;
  status: string;
  paymentStatus: string;
  customerId?: string;
  customer?: { name: string; code: string };
  branch?: { name: string };
  date: string;
  total: number;
  paid: number;
  balance: number;
  quotationId?: string;
  quotation?: { id: string; quotNo: string; status: string; createdAt: string };
  baseInvoice?: { id: string; invoiceNo: string; type: string };
  creditMemos?: Array<{ id: string; invoiceNo: string; total: number; date: string; status: string }>;
  items?: Array<{
    id: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    item?: { name: string; code: string; uom?: { code: string } };
  }>;
  payments?: Array<{ id: string; paymentNo?: string; method: string; amount: number; date: string }>;
}

const PAY_COLORS: Record<string, string> = {
  PAID: "bg-green-100 text-green-700",
  PARTIAL: "bg-yellow-100 text-yellow-700",
  UNPAID: "bg-red-100 text-red-700",
};
const STATUS_COLORS: Record<string, string> = {
  POSTED: "bg-blue-100 text-blue-700",
  DRAFT: "bg-gray-100 text-gray-600",
  CANCELLED: "bg-red-100 text-red-700",
};

function Badge({ label, colors }: { label: string; colors: Record<string, string> }) {
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${colors[label] ?? "bg-gray-100 text-gray-600"}`}>{label}</span>;
}

function InvoiceDetailDialog({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const navigate = useNavigate();
  const { data } = useQuery<Invoice>({
    queryKey: ["invoice", inv.id],
    queryFn: () => api.get(`/sales/${inv.id}`).then(r => r.data),
  });
  const full = data ?? inv;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">{full.invoiceNo}</h2>
            <div className="flex gap-2 mt-1">
              <Badge label={full.status} colors={STATUS_COLORS} />
              <Badge label={full.paymentStatus} colors={PAY_COLORS} />
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-2 gap-3 mb-5 text-sm">
            <div><span className="text-gray-500">Customer: </span><span className="font-medium">{full.customer?.name ?? "Walk-in"}</span></div>
            <div><span className="text-gray-500">Branch: </span><span className="font-medium">{full.branch?.name}</span></div>
            <div><span className="text-gray-500">Date: </span><span className="font-medium">{new Date(full.date).toLocaleDateString()}</span></div>
            {full.quotationId && <div><span className="text-gray-500">From Quotation: </span><span className="font-medium text-teal-600">{full.quotationId.slice(-6)}</span></div>}
          </div>

          {/* Items */}
          <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Items</h3>
          <table className="w-full text-sm border-collapse mb-4">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Item</th>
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
                  <td className="px-3 py-2 text-gray-500">{it.item?.uom?.code}</td>
                  <td className="px-3 py-2 text-right">{it.quantity}</td>
                  <td className="px-3 py-2 text-right">{it.unitPrice.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                  <td className="px-3 py-2 text-right font-medium">{it.lineTotal.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-end mb-4">
            <div className="w-64 space-y-1 text-sm">
              <div className="flex justify-between font-semibold border-t pt-2"><span>Total</span><span>KSh {full.total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between text-green-600"><span>Paid</span><span>KSh {full.paid.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between text-red-600 font-medium"><span>Balance</span><span>KSh {full.balance.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
            </div>
          </div>

          {/* Payments */}
          {(full.payments ?? []).length > 0 && (
            <>
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Payments</h3>
              <div className="space-y-1 mb-4">
                {full.payments!.map(p => (
                  <div key={p.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2 text-sm">
                    <span className="text-gray-600">{p.method}</span>
                    <span className="text-gray-400 text-xs">{p.paymentNo}</span>
                    <span className="font-medium">KSh {p.amount.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Document Chain */}
          {(full.quotation || full.baseInvoice || (full.creditMemos ?? []).length > 0) && (
            <>
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2 mt-4">Document Chain</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {full.quotation && (
                  <button onClick={() => { onClose(); navigate(`/sales/quotations?open=${full.quotation!.quotNo}`); }}
                    className="bg-purple-50 border border-purple-200 text-purple-700 rounded-lg px-3 py-2 font-mono hover:bg-purple-100 transition">
                    📄 Quotation: {full.quotation.quotNo}
                    <span className="ml-1 text-purple-400">{full.quotation.status}</span>
                  </button>
                )}
                {full.quotation && <span className="text-gray-300 font-bold">→</span>}
                {full.baseInvoice ? (
                  <>
                    <button onClick={() => { onClose(); navigate(`/sales/invoices?open=${full.baseInvoice!.invoiceNo}`); }}
                      className="bg-blue-50 border border-blue-200 text-blue-700 rounded-lg px-3 py-2 font-mono hover:bg-blue-100 transition">
                      🧾 Base: {full.baseInvoice.invoiceNo}
                    </button>
                    <span className="text-gray-300 font-bold">→</span>
                    <span className="bg-teal-50 border border-teal-200 text-teal-700 rounded-lg px-3 py-2 font-mono font-semibold">
                      📝 This Memo: {full.invoiceNo}
                    </span>
                  </>
                ) : (
                  <span className="bg-blue-50 border border-blue-200 text-blue-700 rounded-lg px-3 py-2 font-mono font-semibold">
                    🧾 This Invoice: {full.invoiceNo}
                  </span>
                )}
                {(full.payments ?? []).length > 0 && (
                  <>
                    <span className="text-gray-300 font-bold">→</span>
                    <span className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-3 py-2">
                      💳 {full.payments!.length} Payment{full.payments!.length !== 1 ? "s" : ""}
                    </span>
                  </>
                )}
                {(full.creditMemos ?? []).map(cm => (
                  <span key={cm.id} className="flex items-center gap-2">
                    <span className="text-gray-300 font-bold">→</span>
                    <button onClick={() => { onClose(); navigate(`/sales/ar-credit-memos?open=${cm.invoiceNo}`); }}
                      className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 font-mono hover:bg-red-100 transition">
                      📋 Memo: {cm.invoiceNo} · KSh {Math.abs(cm.total).toLocaleString("en-KE", { minimumFractionDigits: 2 })}
                    </button>
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const STATUS_FILTERS = ["ALL", "POSTED", "DRAFT", "CANCELLED"];
const PAY_FILTERS = ["ALL", "UNPAID", "PARTIAL", "PAID"];

export default function Invoices() {
  const [urlParams] = useSearchParams();
  const openParam = urlParams.get("open") ?? "";
  const [search, setSearch] = useState(() => openParam || "");
  const [dSearch, setDSearch] = useState(() => openParam || "");
  const [status, setStatus] = useState("ALL");
  const [payStatus, setPayStatus] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [viewInv, setViewInv] = useState<Invoice | undefined>();
  const [autoOpened, setAutoOpened] = useState(false);

  useEffect(() => { const t = setTimeout(() => setDSearch(search), 300); return () => clearTimeout(t); }, [search]);

  const params = new URLSearchParams();
  if (status !== "ALL") params.set("status", status);
  if (dSearch) params.set("search", dSearch);
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);
  params.set("limit", "100");

  const { data, isLoading } = useQuery<{ data: Invoice[]; total: number }>({
    queryKey: ["invoices", status, payStatus, dSearch, dateFrom, dateTo],
    queryFn: () => api.get(`/sales?${params.toString()}`).then(r => {
      let d = r.data;
      if (payStatus !== "ALL") d = { ...d, data: d.data.filter((i: Invoice) => i.paymentStatus === payStatus) };
      return d;
    }),
  });

  // Auto-open from URL ?open= param
  useEffect(() => {
    if (openParam && !autoOpened && data?.data?.length === 1) {
      setViewInv(data.data[0]);
      setAutoOpened(true);
    }
  }, [openParam, data, autoOpened]);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Sales Invoices</h1>
          <p className="text-gray-500 text-sm">{data?.total ?? 0} invoices</p>
        </div>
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
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Total</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Paid</th>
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
            ) : data?.data.map(inv => (
              <tr key={inv.id} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{inv.invoiceNo}</td>
                <td className="px-4 py-3 text-gray-700">{inv.customer?.name ?? <span className="text-gray-400">Walk-in</span>}</td>
                <td className="px-4 py-3 text-gray-500">{inv.branch?.name}</td>
                <td className="px-4 py-3 text-gray-500">{new Date(inv.date).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-right font-medium text-gray-800">KSh {inv.total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                <td className="px-4 py-3 text-right text-green-600">{inv.paid.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                <td className="px-4 py-3 text-right text-red-600">{inv.balance.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                <td className="px-4 py-3"><Badge label={inv.status} colors={STATUS_COLORS} /></td>
                <td className="px-4 py-3"><Badge label={inv.paymentStatus} colors={PAY_COLORS} /></td>
                <td className="px-4 py-3">
                  <button title="View" onClick={() => setViewInv(inv)} className="text-gray-400 hover:text-teal-600"><Eye size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {viewInv && <InvoiceDetailDialog inv={viewInv} onClose={() => setViewInv(undefined)} />}
    </div>
  );
}
