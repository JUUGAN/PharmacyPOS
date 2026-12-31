import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { TrendingUp, TrendingDown } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";

const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });
const fmtPct = (n: number) => n.toFixed(1) + "%";

export default function SalesTrend() {
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo]     = useState(() => new Date().toISOString().slice(0, 10));
  const [groupBy, setGroupBy]   = useState<"day" | "week" | "month">("day");
  const [fetchTrigger, setFetch] = useState(1);

  const { data, isLoading } = useQuery<any>({
    queryKey: ["sales-trend", dateFrom, dateTo, groupBy, fetchTrigger],
    queryFn: () => api.get(`/reports/sales/trend?dateFrom=${dateFrom}&dateTo=${dateTo}&groupBy=${groupBy}`).then(r => r.data),
    enabled: fetchTrigger > 0,
  });

  const rows: any[] = data?.rows ?? [];
  const totals = data?.totals;

  // Find max revenue for bar scaling
  const maxRev = rows.length ? Math.max(...rows.map((r: any) => r.revenue)) : 1;

  function periodLabel(p: string) {
    if (groupBy === "month") {
      const [y, m] = p.split("-");
      return new Date(+y, +m - 1, 1).toLocaleDateString("en-KE", { month: "short", year: "numeric" });
    }
    if (groupBy === "week") return `Wk ${new Date(p).toLocaleDateString("en-KE", { day: "2-digit", month: "short" })}`;
    return new Date(p + "T00:00:00").toLocaleDateString("en-KE", { day: "2-digit", month: "short" });
  }

  // Simple trend: compare last half vs first half
  let trendPct = 0;
  if (rows.length >= 2) {
    const half = Math.floor(rows.length / 2);
    const first = rows.slice(0, half).reduce((s: number, r: any) => s + r.revenue, 0);
    const second = rows.slice(half).reduce((s: number, r: any) => s + r.revenue, 0);
    trendPct = first > 0 ? ((second - first) / first) * 100 : 0;
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-800">Sales Trend</h1>
        <p className="text-sm text-gray-500">Revenue over time</p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 p-4 mb-5 flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">From</label>
          <DatePicker value={dateFrom} onChange={setDateFrom} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">To</label>
          <DatePicker value={dateTo} onChange={setDateTo} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Group By</label>
          <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
            {(["day", "week", "month"] as const).map(g => (
              <button key={g} onClick={() => setGroupBy(g)}
                className={`px-3 py-1 rounded text-xs font-medium transition-colors capitalize ${groupBy === g ? "bg-white text-teal-700 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>{g}</button>
            ))}
          </div>
        </div>
        <button onClick={() => setFetch(t => t + 1)} className="px-5 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700">
          Generate
        </button>
      </div>

      {isLoading && <div className="text-center py-16 text-gray-400">Loading…</div>}

      {totals && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
            {[
              { label: "Total Revenue", value: totals.revenue, color: "text-teal-700" },
              { label: "Total Collected", value: totals.paid, color: "text-green-700" },
              { label: "Outstanding", value: totals.balance, color: "text-red-600" },
              { label: "Returns", value: totals.refunds, color: "text-orange-600" },
            ].map(c => (
              <div key={c.label} className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="text-xs text-gray-500 mb-1">{c.label}</p>
                <p className={`text-xl font-bold ${c.color}`}>KSh {fmt(c.value)}</p>
              </div>
            ))}
          </div>

          {/* Trend indicator */}
          {rows.length >= 2 && (
            <div className={`flex items-center gap-2 mb-4 text-sm font-medium ${trendPct >= 0 ? "text-green-600" : "text-red-600"}`}>
              {trendPct >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
              {Math.abs(trendPct).toFixed(1)}% {trendPct >= 0 ? "growth" : "decline"} (second half vs first half)
            </div>
          )}

          {/* Bar chart */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 mb-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-4">Revenue by Period</h3>
            <div className="space-y-2">
              {rows.map((r: any) => (
                <div key={r.period} className="flex items-center gap-3">
                  <span className="text-xs text-gray-500 w-24 shrink-0">{periodLabel(r.period)}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-6 relative overflow-hidden">
                    <div
                      className="bg-teal-500 h-6 rounded-full flex items-center justify-end pr-2 transition-all duration-300"
                      style={{ width: `${maxRev > 0 ? (r.revenue / maxRev) * 100 : 0}%`, minWidth: r.revenue > 0 ? "2%" : "0" }}
                    >
                      {r.revenue / maxRev > 0.15 && (
                        <span className="text-white text-xs font-medium">KSh {fmt(r.revenue)}</span>
                      )}
                    </div>
                  </div>
                  <span className="text-xs text-gray-500 w-32 text-right shrink-0">
                    {r.count} inv · {fmtPct(r.revenue > 0 ? (r.paid / r.revenue) * 100 : 0)} coll.
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Period</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Invoices</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Revenue</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Collected</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Outstanding</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Returns</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Coll. %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.period} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-medium text-gray-700">{periodLabel(r.period)}</td>
                    <td className="px-4 py-2.5 text-right text-gray-500">{r.count}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-800">KSh {fmt(r.revenue)}</td>
                    <td className="px-4 py-2.5 text-right text-green-600">KSh {fmt(r.paid)}</td>
                    <td className={`px-4 py-2.5 text-right ${r.balance > 0 ? "text-red-500" : "text-gray-400"}`}>KSh {fmt(r.balance)}</td>
                    <td className="px-4 py-2.5 text-right text-orange-500">{r.refunds > 0 ? `KSh ${fmt(r.refunds)}` : "—"}</td>
                    <td className="px-4 py-2.5 text-right text-gray-500">{fmtPct(r.revenue > 0 ? (r.paid / r.revenue) * 100 : 0)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
                <tr>
                  <td className="px-4 py-3 text-gray-700">Total</td>
                  <td className="px-4 py-3 text-right text-gray-600">{totals.count}</td>
                  <td className="px-4 py-3 text-right text-gray-800">KSh {fmt(totals.revenue)}</td>
                  <td className="px-4 py-3 text-right text-green-600">KSh {fmt(totals.paid)}</td>
                  <td className={`px-4 py-3 text-right ${totals.balance > 0 ? "text-red-500" : "text-gray-400"}`}>KSh {fmt(totals.balance)}</td>
                  <td className="px-4 py-3 text-right text-orange-500">{totals.refunds > 0 ? `KSh ${fmt(totals.refunds)}` : "—"}</td>
                  <td className="px-4 py-3 text-right text-gray-600">{fmtPct(totals.revenue > 0 ? (totals.paid / totals.revenue) * 100 : 0)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
