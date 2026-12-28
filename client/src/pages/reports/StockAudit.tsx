import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import api from "@/lib/api";

const today = new Date().toISOString().slice(0, 10);
const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);

export default function StockAudit() {
  const [dateFrom, setDateFrom] = useState(firstOfMonth);
  const [dateTo, setDateTo] = useState(today);
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const { data, isLoading, refetch } = useQuery<{ rows: any[] }>({
    queryKey: ["stock-audit", dateFrom, dateTo],
    queryFn: () => api.get("/reports/stock-audit", { params: { dateFrom, dateTo } }).then(r => r.data),
    enabled: submitted,
  });

  const rows = (data?.rows ?? []).filter(r =>
    !search || r.item.name.toLowerCase().includes(search.toLowerCase()) || r.item.code.toLowerCase().includes(search.toLowerCase())
  );

  function exportCSV() {
    const header = ["Item Code", "Item Name", "Category", "Opening", "Received/In", "Sold/Out", "Expected Closing", "Actual On Hand", "Variance"];
    const lines = rows.map(r => [
      r.item.code, r.item.name, r.item.category?.name ?? "",
      r.opening, r.inQty, r.outQty, r.closing, r.actual, r.variance,
    ]);
    const csv = [header, ...lines].map(row => row.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "stock-audit.csv"; a.click();
  }

  const withVariance = rows.filter(r => r.variance !== 0).length;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Stock Audit</h1>
          <p className="text-sm text-gray-500 mt-0.5">Reconcile opening, in, out, closing vs actual stock for a period</p>
        </div>
        {submitted && data && (
          <button onClick={exportCSV} className="flex items-center gap-2 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm">
            <Download size={14} /> Export CSV
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-gray-100 rounded-xl p-4 mb-6 flex flex-wrap gap-4 items-end">
        <div>
          <label className="block text-xs text-gray-500 mb-1">From Date</label>
          <input type="date" className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
            value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">To Date</label>
          <input type="date" className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
            value={dateTo} onChange={e => setDateTo(e.target.value)} />
        </div>
        <button
          onClick={() => { setSubmitted(true); refetch(); }}
          className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
        >
          <Search size={14} /> Generate Audit
        </button>
      </div>

      {!submitted && (
        <div className="text-center py-16 text-gray-400">Select a date range and click Generate Audit</div>
      )}

      {submitted && isLoading && <div className="flex justify-center py-16 text-gray-400">Loading…</div>}

      {submitted && !isLoading && data && (
        <>
          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="bg-teal-50 border border-teal-100 rounded-xl p-4">
              <p className="text-xs text-teal-600 font-medium">Items Audited</p>
              <p className="text-2xl font-bold text-teal-700 mt-1">{rows.length}</p>
            </div>
            <div className={`border rounded-xl p-4 ${withVariance > 0 ? "bg-red-50 border-red-100" : "bg-green-50 border-green-100"}`}>
              <p className={`text-xs font-medium ${withVariance > 0 ? "text-red-600" : "text-green-600"}`}>Items with Variance</p>
              <p className={`text-2xl font-bold mt-1 ${withVariance > 0 ? "text-red-700" : "text-green-700"}`}>{withVariance}</p>
            </div>
            <div className="bg-sky-50 border border-sky-100 rounded-xl p-4">
              <p className="text-xs text-sky-600 font-medium">Period</p>
              <p className="text-sm font-bold text-sky-700 mt-1">{dateFrom} → {dateTo}</p>
            </div>
          </div>

          <div className="mb-4">
            <input
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-64 focus:outline-none focus:ring-2 focus:ring-teal-400"
              placeholder="Search item or code…"
              value={search} onChange={e => setSearch(e.target.value)}
            />
          </div>

          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Item</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">UoM</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Opening</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">In (Received)</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Out (Sold/Issued)</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-700 font-semibold">Expected Closing</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-700 font-semibold">Actual on Hand</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-700 font-semibold">Variance</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={8} className="text-center py-12 text-gray-400">No data found for this period</td></tr>}
                {rows.map((r, i) => (
                  <tr key={r.item.id} className={`border-t border-gray-50 hover:bg-gray-50 ${i % 2 ? "bg-gray-50/40" : ""}`}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-gray-800 text-xs">{r.item.name}</div>
                      <div className="text-gray-400 text-xs">{r.item.code}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-400">{r.item.uom?.code ?? ""}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600">{r.opening.toLocaleString("en-KE", { maximumFractionDigits: 2 })}</td>
                    <td className="px-4 py-2.5 text-right text-green-700 font-medium">+{r.inQty.toLocaleString("en-KE", { maximumFractionDigits: 2 })}</td>
                    <td className="px-4 py-2.5 text-right text-red-600 font-medium">{r.outQty > 0 ? `-${r.outQty.toLocaleString("en-KE", { maximumFractionDigits: 2 })}` : "0"}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-800">{r.closing.toLocaleString("en-KE", { maximumFractionDigits: 2 })}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-800">{r.actual.toLocaleString("en-KE", { maximumFractionDigits: 2 })}</td>
                    <td className={`px-4 py-2.5 text-right font-bold ${r.variance === 0 ? "text-gray-400" : r.variance > 0 ? "text-green-600" : "text-red-600"}`}>
                      {r.variance > 0 ? `+${r.variance.toLocaleString("en-KE", { maximumFractionDigits: 2 })}` : r.variance.toLocaleString("en-KE", { maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
