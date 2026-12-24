import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import api from "../../lib/api";

const METHODS = ["ALL", "CASH", "MPESA", "CREDIT", "CHEQUE", "CARD", "INSURANCE"];

function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }
function fmtDate(d: string) { return new Date(d).toLocaleDateString("en-KE"); }

const METHOD_COLORS: Record<string, string> = {
  CASH: "bg-green-100 text-green-700",
  MPESA: "bg-teal-100 text-teal-700",
  CREDIT: "bg-orange-100 text-orange-700",
  CHEQUE: "bg-blue-100 text-blue-700",
  CARD: "bg-purple-100 text-purple-700",
  INSURANCE: "bg-pink-100 text-pink-700",
};

export default function Payments() {
  const [method, setMethod] = useState("ALL");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const qparams = new URLSearchParams();
  if (method !== "ALL") qparams.set("method", method);
  if (search) qparams.set("search", search);
  if (dateFrom) qparams.set("dateFrom", dateFrom);
  if (dateTo) qparams.set("dateTo", dateTo);
  qparams.set("limit", "100");

  const { data, isLoading } = useQuery<{ data: any[]; total: number }>({
    queryKey: ["payments", method, search, dateFrom, dateTo],
    queryFn: () => api.get(`/sales/payments?${qparams.toString()}`).then(r => r.data),
  });

  const totalAmt = (data?.data ?? []).reduce((s: number, p: any) => s + p.amount, 0);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Payments Register</h1>
          <p className="text-gray-500 text-sm">{data?.total ?? 0} payments · KSh {fmt(totalAmt)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {METHODS.map(m => (
            <button key={m} onClick={() => setMethod(m)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition ${method === m ? "bg-white shadow text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>
              {m}
            </button>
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

      {/* Summary tiles */}
      {data && data.data.length > 0 && (
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3 mb-4">
          {["CASH", "MPESA", "CREDIT", "CHEQUE", "CARD", "INSURANCE"].map(m => {
            const sum = data.data.filter((p: any) => p.method === m).reduce((s: number, p: any) => s + p.amount, 0);
            if (sum === 0) return null;
            return (
              <div key={m} className={`rounded-xl px-4 py-3 text-center ${METHOD_COLORS[m] ?? "bg-gray-100 text-gray-700"}`}>
                <div className="text-xs font-medium opacity-70">{m}</div>
                <div className="text-sm font-bold mt-0.5">KSh {fmt(sum)}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Payment #</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Invoice</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Customer</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Method</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Reference</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} className="text-center py-12 text-gray-400">Loading…</td></tr>
            ) : data?.data.length === 0 ? (
              <tr><td colSpan={7} className="text-center py-12 text-gray-400">No payments found</td></tr>
            ) : data?.data.map((p: any) => (
              <tr key={p.id} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{p.paymentNo}</td>
                <td className="px-4 py-3 font-mono text-xs text-gray-600">{p.invoice?.invoiceNo}</td>
                <td className="px-4 py-3 text-gray-700">{p.customer?.name ?? <span className="text-gray-400 italic">Walk-in</span>}</td>
                <td className="px-4 py-3 text-gray-500">{fmtDate(p.date)}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${METHOD_COLORS[p.method] ?? "bg-gray-100 text-gray-600"}`}>{p.method}</span>
                </td>
                <td className="px-4 py-3 text-gray-400 text-xs font-mono">{p.mpesaRef ?? p.chequeNo ?? p.claimNo ?? "—"}</td>
                <td className="px-4 py-3 text-right font-semibold text-gray-800">KSh {fmt(p.amount)}</td>
              </tr>
            ))}
          </tbody>
          {(data?.data ?? []).length > 0 && (
            <tfoot className="bg-gray-50 border-t-2 border-gray-200">
              <tr>
                <td colSpan={6} className="px-4 py-3 text-xs font-semibold text-gray-500 text-right">Total</td>
                <td className="px-4 py-3 text-right font-bold text-gray-800">KSh {fmt(totalAmt)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
