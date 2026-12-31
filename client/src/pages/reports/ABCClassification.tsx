import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";

const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });
const fmtPct = (n: number) => n.toFixed(1) + "%";

const CLASS_COLORS: Record<string, string> = {
  A: "bg-green-100 text-green-800 border-green-200",
  B: "bg-blue-100 text-blue-800 border-blue-200",
  C: "bg-yellow-100 text-yellow-700 border-yellow-200",
  D: "bg-gray-100 text-gray-500 border-gray-200",
};

export default function ABCClassification() {
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); d.setMonth(0); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo]     = useState(() => new Date().toISOString().slice(0, 10));
  const [filter, setFilter]     = useState<"ALL" | "A" | "B" | "C" | "D">("ALL");
  const [fetchTrigger, setFetch] = useState(1);

  const { data, isLoading } = useQuery<any>({
    queryKey: ["abc-classification", dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/reports/purchases/abc?dateFrom=${dateFrom}&dateTo=${dateTo}`).then(r => r.data),
    enabled: fetchTrigger > 0,
  });

  const rows: any[] = (data?.rows ?? []).filter((r: any) => filter === "ALL" || r.cls === filter);

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-800">ABC-D Classification</h1>
        <p className="text-sm text-gray-500">Items ranked by sales value contribution — A: top 70% · B: next 20% · C: last 10% · D: no sales</p>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 p-4 mb-5 flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">From</label>
          <DatePicker value={dateFrom} onChange={setDateFrom} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">To</label>
          <DatePicker value={dateTo} onChange={setDateTo} />
        </div>
        <button onClick={() => setFetch(t => t + 1)} className="px-5 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700">Generate</button>
      </div>

      {isLoading && <div className="text-center py-16 text-gray-400">Loading…</div>}

      {data && (
        <>
          {/* Class summary */}
          <div className="grid grid-cols-4 gap-4 mb-5">
            {[
              { cls: "A", label: "Class A", desc: "Top 70% revenue", count: data.aCount, color: "border-green-200 bg-green-50" },
              { cls: "B", label: "Class B", desc: "Next 20% revenue", count: data.bCount, color: "border-blue-200 bg-blue-50" },
              { cls: "C", label: "Class C", desc: "Last 10% revenue", count: data.cCount, color: "border-yellow-200 bg-yellow-50" },
              { cls: "D", label: "Class D", desc: "No sales in period", count: data.dCount, color: "border-gray-200 bg-gray-50" },
            ].map(c => (
              <button key={c.cls} onClick={() => setFilter(filter === c.cls as any ? "ALL" : c.cls as any)}
                className={`rounded-xl border p-4 text-left transition-all ${c.color} ${filter === c.cls ? "ring-2 ring-teal-400" : ""}`}>
                <span className={`inline-block px-2 py-0.5 rounded text-xs font-bold mb-2 border ${CLASS_COLORS[c.cls]}`}>{c.cls}</span>
                <p className="text-xs text-gray-500">{c.desc}</p>
                <p className="text-xl font-bold text-gray-800 mt-1">{c.count} items</p>
              </button>
            ))}
          </div>

          {filter !== "ALL" && (
            <div className="flex items-center gap-2 mb-3">
              <span className="text-sm text-gray-600">Showing Class {filter} items</span>
              <button onClick={() => setFilter("ALL")} className="text-xs text-teal-600 underline">Clear filter</button>
            </div>
          )}

          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">#</th>
                  <th className="text-center px-4 py-3 text-xs text-gray-500 font-medium">Class</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Item</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Category</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Qty Sold</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Sales Value</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">% of Total</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Cumulative %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any, i: number) => (
                  <tr key={r.item.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5 text-gray-400 text-xs">{i + 1}</td>
                    <td className="px-4 py-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded text-xs font-bold border ${CLASS_COLORS[r.cls]}`}>{r.cls}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-gray-800 text-xs">{r.item.name}</div>
                      <div className="text-gray-400 text-xs">{r.item.code}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">{r.item.category?.name ?? "—"}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600">{r.qty > 0 ? `${r.qty.toFixed(2)} ${r.item.uom?.code ?? ""}` : "—"}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-gray-800">{r.value > 0 ? `KSh ${fmt(r.value)}` : "—"}</td>
                    <td className="px-4 py-2.5 text-right text-gray-500">{fmtPct(r.pct)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 bg-gray-100 rounded-full h-1.5">
                          <div className="h-1.5 rounded-full bg-teal-500" style={{ width: `${Math.min(100, r.cumPct)}%` }} />
                        </div>
                        <span className="text-xs text-gray-500">{fmtPct(r.cumPct)}</span>
                      </div>
                    </td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={8} className="text-center py-8 text-gray-400">No data</td></tr>}
              </tbody>
              <tfoot className="bg-gray-50 border-t-2 border-gray-200">
                <tr>
                  <td colSpan={5} className="px-4 py-3 text-xs font-semibold text-gray-500 text-right">Total Revenue</td>
                  <td className="px-4 py-3 text-right font-bold text-gray-800">KSh {fmt(data.totalValue)}</td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
