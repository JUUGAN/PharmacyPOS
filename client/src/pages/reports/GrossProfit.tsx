import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";

const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });
const fmtPct = (n: number) => n.toFixed(1) + "%";

function PLRow({ label, value, indent = 0, bold = false, color = "text-gray-800", separator = false }: { label: string; value: number; indent?: number; bold?: boolean; color?: string; separator?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-2.5 px-4 ${separator ? "border-t-2 border-gray-200 mt-1" : "border-b border-gray-50"}`}>
      <span className={`text-sm ${bold ? "font-bold" : "font-medium"} text-gray-${indent > 0 ? "500" : "700"}`} style={{ paddingLeft: indent * 16 }}>{label}</span>
      <span className={`text-sm ${bold ? "font-bold" : ""} ${color}`}>KSh {fmt(value)}</span>
    </div>
  );
}

export default function GrossProfit() {
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo]     = useState(() => new Date().toISOString().slice(0, 10));
  const [fetchTrigger, setFetch] = useState(1);

  const { data, isLoading } = useQuery<any>({
    queryKey: ["gross-profit", dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/reports/sales/gross-profit?dateFrom=${dateFrom}&dateTo=${dateTo}`).then(r => r.data),
    enabled: fetchTrigger > 0,
  });

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-800">Gross Profit</h1>
        <p className="text-sm text-gray-500">Revenue, COGS, and profitability summary</p>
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
          {/* KPI strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
            {[
              { label: "Net Revenue", value: data.netRevenue, color: "text-gray-800" },
              { label: "COGS (est.)", value: data.cogs, color: "text-orange-700" },
              { label: "Gross Profit", value: data.grossProfit, color: data.grossProfit >= 0 ? "text-green-700" : "text-red-600" },
              { label: "Net Profit", value: data.netProfit, color: data.netProfit >= 0 ? "text-teal-700" : "text-red-600" },
            ].map(c => (
              <div key={c.label} className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="text-xs text-gray-500 mb-1">{c.label}</p>
                <p className={`text-xl font-bold ${c.color}`}>KSh {fmt(c.value)}</p>
              </div>
            ))}
          </div>

          {/* GP % gauge */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 mb-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-gray-600">Gross Profit Margin</span>
              <span className={`text-2xl font-bold ${data.gpPct >= 20 ? "text-green-600" : data.gpPct >= 10 ? "text-yellow-600" : "text-red-600"}`}>{fmtPct(data.gpPct)}</span>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-3">
              <div className={`h-3 rounded-full transition-all ${data.gpPct >= 20 ? "bg-green-500" : data.gpPct >= 10 ? "bg-yellow-500" : "bg-red-500"}`}
                style={{ width: `${Math.min(100, Math.max(0, data.gpPct))}%` }} />
            </div>
            <div className="flex justify-between text-xs text-gray-400 mt-1"><span>0%</span><span>50%</span><span>100%</span></div>
          </div>

          {/* P&L Statement */}
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-100">
              <h3 className="font-semibold text-gray-700">Income Statement — {data.dateFrom} to {data.dateTo}</h3>
              <p className="text-xs text-gray-400">{data.invoiceCount} invoices</p>
            </div>
            <PLRow label="Gross Revenue" value={data.revenue} />
            <PLRow label="Returns / Credit Notes" value={-data.returns} indent={1} color={data.returns > 0 ? "text-red-500" : "text-gray-400"} />
            <PLRow label="Net Revenue" value={data.netRevenue} bold color="text-teal-700" separator />
            <PLRow label="Cost of Goods Sold (est.)" value={-data.cogs} indent={1} color="text-orange-600" />
            <PLRow label="Gross Profit" value={data.grossProfit} bold color={data.grossProfit >= 0 ? "text-green-700" : "text-red-600"} separator />
            <PLRow label="Operating Expenses" value={-data.operatingExpenses} indent={1} color={data.operatingExpenses > 0 ? "text-red-500" : "text-gray-400"} />
            <PLRow label="Other Payments Out" value={-data.otherOut} indent={1} color={data.otherOut > 0 ? "text-red-500" : "text-gray-400"} />
            <PLRow label="Net Profit" value={data.netProfit} bold color={data.netProfit >= 0 ? "text-teal-700" : "text-red-600"} separator />
          </div>

          <p className="text-xs text-gray-400 mt-3">* COGS estimated using weighted average batch cost per item. For exact COGS use stock audit.</p>
        </>
      )}
    </div>
  );
}
