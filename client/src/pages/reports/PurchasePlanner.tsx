import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import api from "../../lib/api";

const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });

export default function PurchasePlanner() {
  const [fetchTrigger, setFetch] = useState(1);

  const { data, isLoading } = useQuery<any>({
    queryKey: ["purchase-planner", fetchTrigger],
    queryFn: () => api.get("/reports/purchases/planner").then(r => r.data),
    enabled: fetchTrigger > 0,
    staleTime: 60000,
  });

  const rows: any[] = data?.rows ?? [];

  function urgency(r: any) {
    if (r.currentStock <= 0) return { label: "Out of Stock", cls: "bg-red-100 text-red-700" };
    if (r.daysOfStock !== null && r.daysOfStock <= 7) return { label: `${r.daysOfStock}d left`, cls: "bg-orange-100 text-orange-700" };
    if (r.daysOfStock !== null && r.daysOfStock <= 14) return { label: `${r.daysOfStock}d left`, cls: "bg-yellow-100 text-yellow-700" };
    return { label: r.daysOfStock !== null ? `${r.daysOfStock}d left` : "Below reorder", cls: "bg-gray-100 text-gray-600" };
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Purchase Planner</h1>
          <p className="text-sm text-gray-500">Items at or below reorder level, ranked by urgency</p>
        </div>
        <button onClick={() => setFetch(t => t + 1)} className="px-5 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700">Refresh</button>
      </div>

      {isLoading && <div className="text-center py-16 text-gray-400">Loading…</div>}

      {data && (
        <>
          <div className="grid grid-cols-3 gap-4 mb-5">
            <div className="bg-red-50 border border-red-100 rounded-xl p-4">
              <p className="text-xs text-red-600 font-medium">Out of Stock</p>
              <p className="text-2xl font-bold text-red-700">{rows.filter(r => r.currentStock <= 0).length}</p>
            </div>
            <div className="bg-orange-50 border border-orange-100 rounded-xl p-4">
              <p className="text-xs text-orange-600 font-medium">≤ 7 Days of Stock</p>
              <p className="text-2xl font-bold text-orange-700">{rows.filter(r => r.currentStock > 0 && r.daysOfStock !== null && r.daysOfStock <= 7).length}</p>
            </div>
            <div className="bg-yellow-50 border border-yellow-100 rounded-xl p-4">
              <p className="text-xs text-yellow-600 font-medium">Total Items to Order</p>
              <p className="text-2xl font-bold text-yellow-700">{rows.length}</p>
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="bg-green-50 border border-green-100 rounded-xl p-8 text-center">
              <p className="text-green-700 font-medium">All items are above their reorder levels.</p>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Item</th>
                    <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Category</th>
                    <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">In Stock</th>
                    <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Reorder Lvl</th>
                    <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">30d Sales</th>
                    <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Daily Avg</th>
                    <th className="text-center px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
                    <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Suggest Order</th>
                    <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Supplier</th>
                    <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Last Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r: any) => {
                    const { label, cls } = urgency(r);
                    return (
                      <tr key={r.item.id} className={`border-b border-gray-50 ${r.currentStock <= 0 ? "bg-red-50/40" : "hover:bg-gray-50"}`}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-gray-800 text-xs">{r.item.name}</div>
                          <div className="text-gray-400 text-xs">{r.item.code}</div>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-gray-500">{r.item.category?.name ?? "—"}</td>
                        <td className={`px-4 py-2.5 text-right font-semibold ${r.currentStock <= 0 ? "text-red-600" : "text-gray-700"}`}>
                          {r.currentStock.toFixed(2)} {r.item.uom?.code ?? ""}
                        </td>
                        <td className="px-4 py-2.5 text-right text-gray-500">{r.reorderLevel.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right text-gray-600">{r.sold30d.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right text-gray-500">{r.dailyAvg > 0 ? r.dailyAvg.toFixed(2) : "—"}</td>
                        <td className="px-4 py-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>{label}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-teal-700">{r.suggestedQty > 0 ? r.suggestedQty : "—"}</td>
                        <td className="px-4 py-2.5 text-xs text-gray-600">{r.preferredSupplier?.name ?? <span className="text-gray-300">—</span>}</td>
                        <td className="px-4 py-2.5 text-right text-gray-500">
                          {r.preferredSupplier?.lastCost != null ? `KSh ${fmt(r.preferredSupplier.lastCost)}` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-gray-400 mt-2">30-day consumption window · Suggested order = (2× reorder level − current stock) · As of {data.asOf ? new Date(data.asOf).toLocaleString() : "—"}</p>
        </>
      )}
    </div>
  );
}
