import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import api from "@/lib/api";
import { fmt } from "@/lib/utils";

function ageBadge(days: number) {
  if (days < 30) return "bg-green-100 text-green-700";
  if (days < 90) return "bg-amber-100 text-amber-700";
  return "bg-red-100 text-red-700";
}

function ageLabel(days: number) {
  if (days < 30) return "Fresh";
  if (days < 90) return "Aging";
  return "Slow";
}

export default function StockAging() {
  const [minDays, setMinDays] = useState("");
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery<{ rows: any[]; totalValue: number }>({
    queryKey: ["stock-aging", minDays],
    queryFn: () => api.get("/reports/stock-aging", { params: minDays ? { minDays } : {} }).then(r => r.data),
  });

  const rows = (data?.rows ?? []).filter(r =>
    !search || r.item.name.toLowerCase().includes(search.toLowerCase()) || r.item.code.toLowerCase().includes(search.toLowerCase())
  );

  function exportCSV() {
    const header = ["Item Code", "Item Name", "Batch No", "Warehouse", "Qty", "Days on Hand", "Age Category", "Cost Price", "Value", "Expiry Date"];
    const lines = rows.map(r => [
      r.item.code, r.item.name, r.batchNo ?? "", r.warehouse?.name ?? "", r.qty, r.daysOnHand, ageLabel(r.daysOnHand),
      r.costPrice, r.value, r.expiryDate ? new Date(r.expiryDate).toLocaleDateString() : "",
    ]);
    const csv = [header, ...lines].map(row => row.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "stock-aging.csv"; a.click();
  }

  const slow = rows.filter(r => r.daysOnHand >= 90).length;
  const aging = rows.filter(r => r.daysOnHand >= 30 && r.daysOnHand < 90).length;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Stock Aging</h1>
          <p className="text-sm text-gray-500 mt-0.5">Identify slow-moving and aging stock</p>
        </div>
        {data && (
          <button onClick={exportCSV} className="flex items-center gap-2 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm">
            <Download size={14} /> Export CSV
          </button>
        )}
      </div>

      {data && (
        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-green-50 border border-green-100 rounded-xl p-4">
            <p className="text-xs text-green-600 font-medium">Fresh (&lt; 30 days)</p>
            <p className="text-2xl font-bold text-green-700 mt-1">{rows.filter(r => r.daysOnHand < 30).length}</p>
            <p className="text-xs text-green-500 mt-0.5">batches</p>
          </div>
          <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
            <p className="text-xs text-amber-600 font-medium">Aging (30–90 days)</p>
            <p className="text-2xl font-bold text-amber-700 mt-1">{aging}</p>
            <p className="text-xs text-amber-500 mt-0.5">batches</p>
          </div>
          <div className="bg-red-50 border border-red-100 rounded-xl p-4">
            <p className="text-xs text-red-600 font-medium">Slow (&gt; 90 days)</p>
            <p className="text-2xl font-bold text-red-700 mt-1">{slow}</p>
            <p className="text-xs text-red-500 mt-0.5">batches</p>
          </div>
          <div className="bg-violet-50 border border-violet-100 rounded-xl p-4">
            <p className="text-xs text-violet-600 font-medium">Total Value</p>
            <p className="text-2xl font-bold text-violet-700 mt-1">KES {fmt(data.totalValue)}</p>
          </div>
        </div>
      )}

      <div className="flex gap-3 mb-4">
        <input
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-64 focus:outline-none focus:ring-2 focus:ring-teal-400"
          placeholder="Search item or code…"
          value={search} onChange={e => setSearch(e.target.value)}
        />
        <select
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
          value={minDays} onChange={e => setMinDays(e.target.value)}
        >
          <option value="">All ages</option>
          <option value="30">30+ days (aging)</option>
          <option value="60">60+ days</option>
          <option value="90">90+ days (slow)</option>
          <option value="180">180+ days</option>
        </select>
      </div>

      {isLoading && <div className="flex justify-center py-16 text-gray-400">Loading…</div>}

      {!isLoading && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Item</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Batch No</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Warehouse</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Qty</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Days on Hand</th>
                <th className="text-center px-4 py-3 text-xs text-gray-500 font-medium">Age</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Cost/Unit</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Value</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Expiry</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={9} className="text-center py-12 text-gray-400">No batches found</td></tr>}
              {rows.map((r, i) => (
                <tr key={r.id} className={`border-t border-gray-50 hover:bg-gray-50 ${i % 2 ? "bg-gray-50/40" : ""}`}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-gray-800 text-xs">{r.item.name}</div>
                    <div className="text-gray-400 text-xs">{r.item.code}</div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-500">{r.batchNo ?? "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-500">{r.warehouse?.name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-right text-gray-800 font-semibold">{r.qty.toLocaleString("en-KE", { maximumFractionDigits: 2 })}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-gray-700">{r.daysOnHand}</td>
                  <td className="px-4 py-2.5 text-center">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ageBadge(r.daysOnHand)}`}>{ageLabel(r.daysOnHand)}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right text-gray-600">{fmt(r.costPrice)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-violet-700">{fmt(r.value)}</td>
                  <td className="px-4 py-2.5 text-xs">{r.expiryDate ? (
                    <span className={new Date(r.expiryDate) < new Date() ? "text-red-600 font-semibold" : "text-gray-500"}>
                      {new Date(r.expiryDate).toLocaleDateString("en-KE")}
                    </span>
                  ) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
