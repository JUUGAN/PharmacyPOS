import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";

const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });
const fmtPct = (n: number) => n.toFixed(1) + "%";

export default function ItemwiseSales() {
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo]     = useState(() => new Date().toISOString().slice(0, 10));
  const [sortBy, setSortBy]     = useState<"revenue" | "qty" | "gp" | "gpPct">("revenue");
  const [fetchTrigger, setFetch] = useState(1);

  const { data, isLoading } = useQuery<any>({
    queryKey: ["itemwise-sales", dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/reports/sales/itemwise?dateFrom=${dateFrom}&dateTo=${dateTo}&limit=500`).then(r => r.data),
    enabled: fetchTrigger > 0,
  });

  const rows: any[] = [...(data?.rows ?? [])].sort((a, b) => b[sortBy] - a[sortBy]);

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-800">Itemwise Sales</h1>
        <p className="text-sm text-gray-500">Sales, quantities, and gross profit by item</p>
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
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Sort By</label>
          <select value={sortBy} onChange={e => setSortBy(e.target.value as any)}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
            <option value="revenue">Revenue</option>
            <option value="qty">Quantity</option>
            <option value="gp">Gross Profit</option>
            <option value="gpPct">GP %</option>
          </select>
        </div>
        <button onClick={() => setFetch(t => t + 1)} className="px-5 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700">Generate</button>
      </div>

      {isLoading && <div className="text-center py-16 text-gray-400">Loading…</div>}

      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
            {[
              { label: "Items Sold", value: data.rows?.length ?? 0, isMoney: false },
              { label: "Total Revenue", value: data.totalRevenue, isMoney: true },
              { label: "Total COGS (est.)", value: data.totalCOGS, isMoney: true },
              { label: `Total GP (${fmtPct(data.gpPct ?? 0)})`, value: data.totalGP, isMoney: true },
            ].map(c => (
              <div key={c.label} className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="text-xs text-gray-500 mb-1">{c.label}</p>
                <p className="text-xl font-bold text-gray-800">{c.isMoney ? `KSh ${fmt(c.value as number)}` : c.value}</p>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">#</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Item</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Category</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Qty</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Revenue</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Avg Cost</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">COGS</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">GP</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">GP%</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any, i: number) => (
                  <tr key={r.item.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5 text-gray-400 text-xs">{i + 1}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-gray-800 text-xs">{r.item.name}</div>
                      <div className="text-gray-400 text-xs">{r.item.code}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">{r.item.category?.name ?? "—"}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600">{r.qty.toFixed(2)} {r.item.uom?.code ?? ""}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-800">KSh {fmt(r.revenue)}</td>
                    <td className="px-4 py-2.5 text-right text-gray-500">KSh {fmt(r.avgCost)}</td>
                    <td className="px-4 py-2.5 text-right text-orange-600">KSh {fmt(r.cogs)}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${r.gp >= 0 ? "text-green-600" : "text-red-500"}`}>KSh {fmt(r.gp)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${r.gpPct >= 20 ? "bg-green-100 text-green-700" : r.gpPct >= 10 ? "bg-yellow-100 text-yellow-700" : "bg-red-100 text-red-700"}`}>
                        {fmtPct(r.gpPct)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-gray-700">Total</td>
                  <td className="px-4 py-3 text-right text-gray-800">KSh {fmt(data.totalRevenue)}</td>
                  <td></td>
                  <td className="px-4 py-3 text-right text-orange-600">KSh {fmt(data.totalCOGS)}</td>
                  <td className={`px-4 py-3 text-right ${data.totalGP >= 0 ? "text-green-700" : "text-red-600"}`}>KSh {fmt(data.totalGP)}</td>
                  <td className="px-4 py-3 text-right text-gray-600">{fmtPct(data.gpPct ?? 0)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
