import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";

const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });
const fmtPct = (n: number) => n.toFixed(1) + "%";

export default function BranchProfitability() {
  const thisYear = new Date().getFullYear();
  const [dateFrom, setDateFrom] = useState(`${thisYear}-01-01`);
  const [dateTo, setDateTo]     = useState(() => new Date().toISOString().slice(0, 10));
  const [fetchTrigger, setFetch] = useState(1);

  const { data, isLoading } = useQuery<any>({
    queryKey: ["branch-profit", dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/reports/finance/branch-profit?dateFrom=${dateFrom}&dateTo=${dateTo}`).then(r => r.data),
    enabled: fetchTrigger > 0,
  });

  const rows: any[] = [...(data?.rows ?? [])].sort((a: any, b: any) => b.grossProfit - a.grossProfit);
  const maxRev = rows.length ? Math.max(...rows.map((r: any) => r.netRevenue)) : 1;
  const totRevenue = rows.reduce((s: number, r: any) => s + r.revenue, 0);
  const totGP = rows.reduce((s: number, r: any) => s + r.grossProfit, 0);
  const totInvoices = rows.reduce((s: number, r: any) => s + r.invoiceCount, 0);

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-800">Branch Profitability</h1>
        <p className="text-sm text-gray-500">Revenue and gross profit broken down by branch</p>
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

      {data && rows.length > 0 && (
        <>
          {/* Summary */}
          <div className="grid grid-cols-3 gap-4 mb-5">
            {[
              { label: "Total Revenue", value: totRevenue, color: "text-gray-800" },
              { label: "Total Gross Profit", value: totGP, color: totGP >= 0 ? "text-green-700" : "text-red-600" },
              { label: "Total Invoices", value: totInvoices, color: "text-gray-700", isMoney: false },
            ].map(c => (
              <div key={c.label} className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="text-xs text-gray-500 mb-1">{c.label}</p>
                <p className={`text-xl font-bold ${c.color}`}>{(c as any).isMoney === false ? c.value : `KSh ${fmt(c.value as number)}`}</p>
              </div>
            ))}
          </div>

          {/* Horizontal bar chart */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 mb-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-4">Net Revenue by Branch</h3>
            <div className="space-y-3">
              {rows.map((r: any) => (
                <div key={r.branch.id} className="flex items-center gap-3">
                  <span className="text-xs text-gray-500 w-32 shrink-0 truncate">{r.branch.name}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-6 relative overflow-hidden">
                    <div
                      className="bg-teal-500 h-6 rounded-full flex items-center justify-end pr-2"
                      style={{ width: `${maxRev > 0 ? (r.netRevenue / maxRev) * 100 : 0}%`, minWidth: r.netRevenue > 0 ? "2%" : "0" }}
                    >
                      {r.netRevenue / maxRev > 0.15 && (
                        <span className="text-white text-xs font-medium">KSh {fmt(r.netRevenue)}</span>
                      )}
                    </div>
                  </div>
                  <span className={`text-xs font-medium w-16 text-right shrink-0 ${r.grossProfit >= 0 ? "text-green-600" : "text-red-500"}`}>GP {fmtPct(r.gpPct)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Invoices</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Revenue</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Returns</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Net Revenue</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">COGS (est.)</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Gross Profit</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">GP %</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Rev Share</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.branch.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-gray-800">{r.branch.name}</span>
                      {r.branch.isHQ && <span className="ml-1 text-xs text-teal-600 font-medium">HQ</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right text-gray-500">{r.invoiceCount}</td>
                    <td className="px-4 py-2.5 text-right text-gray-700">KSh {fmt(r.revenue)}</td>
                    <td className="px-4 py-2.5 text-right text-orange-500">{r.returns > 0 ? `KSh ${fmt(r.returns)}` : "—"}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-800">KSh {fmt(r.netRevenue)}</td>
                    <td className="px-4 py-2.5 text-right text-orange-600">KSh {fmt(r.cogs)}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${r.grossProfit >= 0 ? "text-green-600" : "text-red-500"}`}>KSh {fmt(r.grossProfit)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${r.gpPct >= 20 ? "bg-green-100 text-green-700" : r.gpPct >= 10 ? "bg-yellow-100 text-yellow-700" : "bg-red-100 text-red-700"}`}>
                        {fmtPct(r.gpPct)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-gray-400">{fmtPct(totRevenue > 0 ? (r.revenue / totRevenue) * 100 : 0)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
                <tr>
                  <td className="px-4 py-3 text-gray-700">Total</td>
                  <td className="px-4 py-3 text-right text-gray-600">{totInvoices}</td>
                  <td className="px-4 py-3 text-right text-gray-800">KSh {fmt(totRevenue)}</td>
                  <td colSpan={2} className="px-4 py-3 text-right text-gray-800">KSh {fmt(rows.reduce((s: number, r: any) => s + r.netRevenue, 0))}</td>
                  <td className="px-4 py-3 text-right text-orange-600">KSh {fmt(rows.reduce((s: number, r: any) => s + r.cogs, 0))}</td>
                  <td className={`px-4 py-3 text-right ${totGP >= 0 ? "text-green-700" : "text-red-600"}`}>KSh {fmt(totGP)}</td>
                  <td className="px-4 py-3 text-right text-gray-600">{fmtPct(totRevenue > 0 ? (totGP / totRevenue) * 100 : 0)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-gray-400 mt-2">* COGS uses global average batch cost ratio applied to each branch's revenue. For exact branch COGS, use stock audit by branch.</p>
        </>
      )}
      {data && rows.length === 0 && (
        <div className="text-center py-16 text-gray-400">No sales data for the selected period.</div>
      )}
    </div>
  );
}
