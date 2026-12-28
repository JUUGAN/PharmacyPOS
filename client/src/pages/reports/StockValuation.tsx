import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Package } from "lucide-react";
import api from "@/lib/api";
import { fmt } from "@/lib/utils";

function exportCSV(rows: any[]) {
  const header = ["Item Code", "Item Name", "Category", "UoM", "Qty on Hand", "Avg Cost (KES)", "Stock Value (KES)"];
  const lines = rows.map(r => [
    r.item.code, r.item.name, r.item.category?.name ?? "", r.item.uom?.code ?? "",
    r.qty.toFixed(2), r.avgCost.toFixed(4), r.value.toFixed(2),
  ]);
  const csv = [header, ...lines].map(row => row.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = "stock-valuation.csv"; a.click();
}

export default function StockValuation() {
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery<{ rows: any[]; totalValue: number; itemCount: number }>({
    queryKey: ["stock-valuation"],
    queryFn: () => api.get("/reports/stock-valuation").then(r => r.data),
  });

  const rows = (data?.rows ?? []).filter(r =>
    !search || r.item.name.toLowerCase().includes(search.toLowerCase()) || r.item.code.toLowerCase().includes(search.toLowerCase()) || (r.item.category?.name ?? "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Stock Valuation</h1>
          <p className="text-sm text-gray-500 mt-0.5">Current inventory value at average cost</p>
        </div>
        {data && (
          <button onClick={() => exportCSV(rows)}
            className="flex items-center gap-2 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm">
            <Download size={14} /> Export CSV
          </button>
        )}
      </div>

      {/* Summary Cards */}
      {data && (
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-violet-50 border border-violet-100 rounded-xl p-4">
            <p className="text-xs text-violet-600 font-medium">Total Stock Value</p>
            <p className="text-2xl font-bold text-violet-700 mt-1">KES {fmt(data.totalValue)}</p>
          </div>
          <div className="bg-teal-50 border border-teal-100 rounded-xl p-4">
            <p className="text-xs text-teal-600 font-medium">Items in Stock</p>
            <p className="text-2xl font-bold text-teal-700 mt-1">{data.itemCount}</p>
          </div>
          <div className="bg-sky-50 border border-sky-100 rounded-xl p-4">
            <p className="text-xs text-sky-600 font-medium">Avg Value per Item</p>
            <p className="text-2xl font-bold text-sky-700 mt-1">KES {data.itemCount ? fmt(data.totalValue / data.itemCount) : "0.00"}</p>
          </div>
        </div>
      )}

      {/* Filter */}
      <div className="mb-4">
        <input
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-72 focus:outline-none focus:ring-2 focus:ring-teal-400"
          placeholder="Search item, code or category…"
          value={search} onChange={e => setSearch(e.target.value)}
        />
      </div>

      {isLoading && <div className="flex justify-center py-16 text-gray-400">Loading…</div>}

      {!isLoading && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Code</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Item / Drug</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Category</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Qty on Hand</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">UoM</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Avg Cost</th>
                <th className="text-right px-4 py-3 text-xs text-gray-700 font-semibold">Stock Value</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={7} className="text-center py-12 text-gray-400">No stock found</td></tr>
              )}
              {rows.map((r, i) => (
                <tr key={r.item.id} className={`border-t border-gray-50 hover:bg-teal-50/20 ${i % 2 ? "bg-gray-50/40" : ""}`}>
                  <td className="px-4 py-2.5 font-mono text-xs text-teal-700">{r.item.code}</td>
                  <td className="px-4 py-2.5 font-medium text-gray-800">{r.item.name}</td>
                  <td className="px-4 py-2.5 text-gray-500 text-xs">{r.item.category?.name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-gray-800">{r.qty.toLocaleString("en-KE", { maximumFractionDigits: 2 })}</td>
                  <td className="px-4 py-2.5 text-gray-500 text-xs">{r.item.uom?.code ?? ""}</td>
                  <td className="px-4 py-2.5 text-right text-gray-600">{fmt(r.avgCost)}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-violet-700">{fmt(r.value)}</td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                <tr>
                  <td colSpan={5} className="px-4 py-3 text-sm font-semibold text-gray-700 text-right">Total ({rows.length} items)</td>
                  <td></td>
                  <td className="px-4 py-3 text-right font-bold text-violet-700">KES {fmt(rows.reduce((s, r) => s + r.value, 0))}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
