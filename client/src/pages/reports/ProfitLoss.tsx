import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";

const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });
const fmtPct = (n: number) => n.toFixed(1) + "%";

function Row({ label, value, sub = false, bold = false, color = "", highlight = false }: {
  label: string; value: number; sub?: boolean; bold?: boolean; color?: string; highlight?: boolean;
}) {
  return (
    <div className={`flex justify-between items-center px-5 py-2.5 ${highlight ? "border-t-2 border-gray-200 mt-1 bg-gray-50" : "border-b border-gray-50"}`}>
      <span className={`text-sm ${sub ? "text-gray-500 pl-4" : bold ? "font-bold text-gray-800" : "font-medium text-gray-700"}`}>{label}</span>
      <span className={`text-sm tabular-nums ${bold ? "font-bold" : ""} ${color || (value < 0 ? "text-red-600" : value > 0 ? "text-gray-800" : "text-gray-400")}`}>
        KSh {fmt(value)}
      </span>
    </div>
  );
}

export default function ProfitLoss() {
  const thisYear = new Date().getFullYear();
  const [dateFrom, setDateFrom] = useState(`${thisYear}-01-01`);
  const [dateTo, setDateTo]     = useState(() => new Date().toISOString().slice(0, 10));
  const [fetchTrigger, setFetch] = useState(1);

  const { data, isLoading } = useQuery<any>({
    queryKey: ["finance-pl", dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/reports/finance/pl?dateFrom=${dateFrom}&dateTo=${dateTo}`).then(r => r.data),
    enabled: fetchTrigger > 0,
  });

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-800">Profit & Loss</h1>
        <p className="text-sm text-gray-500">Income statement for a selected period</p>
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
          <div className="grid grid-cols-3 gap-4 mb-5">
            {[
              { label: "Gross Profit", value: data.grossProfit, sub: `GP margin: ${fmtPct(data.gpPct)}`, color: data.grossProfit >= 0 ? "text-green-700" : "text-red-600" },
              { label: "Total Expenses", value: data.totalExpenses, sub: "Operating + other", color: "text-orange-700" },
              { label: "Net Profit", value: data.netProfit, sub: `Net margin: ${fmtPct(data.netProfitPct)}`, color: data.netProfit >= 0 ? "text-teal-700" : "text-red-700" },
            ].map(c => (
              <div key={c.label} className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="text-xs text-gray-500 mb-0.5">{c.label}</p>
                <p className={`text-xl font-bold ${c.color}`}>KSh {fmt(c.value)}</p>
                <p className="text-xs text-gray-400 mt-0.5">{c.sub}</p>
              </div>
            ))}
          </div>

          {/* P&L Statement */}
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <div className="px-5 py-3 bg-gray-50 border-b border-gray-100">
              <h3 className="font-semibold text-gray-800 text-sm">Income Statement</h3>
              <p className="text-xs text-gray-400">{data.dateFrom} to {data.dateTo}</p>
            </div>

            <div>
              <div className="px-5 py-2 bg-teal-50/50 text-xs font-semibold text-teal-700 uppercase tracking-wide border-b border-teal-100">Revenue</div>
              <Row label="Gross Revenue" value={data.grossRevenue} />
              <Row label="Discounts Given" value={-data.discounts} sub color={data.discounts > 0 ? "text-red-500" : "text-gray-400"} />
              <Row label="Returns / Credit Notes" value={-data.returns} sub color={data.returns > 0 ? "text-red-500" : "text-gray-400"} />
              <Row label="Net Revenue" value={data.netRevenue} bold highlight />

              <div className="px-5 py-2 bg-orange-50/50 text-xs font-semibold text-orange-700 uppercase tracking-wide border-b border-orange-100 mt-2">Cost of Goods</div>
              <Row label="COGS (estimated)" value={-data.cogs} sub color="text-orange-600" />
              <Row label="Gross Profit" value={data.grossProfit} bold highlight color={data.grossProfit >= 0 ? "text-green-700" : "text-red-600"} />

              <div className="px-5 py-2 bg-red-50/50 text-xs font-semibold text-red-700 uppercase tracking-wide border-b border-red-100 mt-2">Operating Expenses</div>
              <Row label="Cashier Expenses" value={-data.operatingExpenses} sub color={data.operatingExpenses > 0 ? "text-red-500" : "text-gray-400"} />
              <Row label="Other Payments Out" value={-data.otherOut} sub color={data.otherOut > 0 ? "text-red-500" : "text-gray-400"} />
              <Row label="Total Expenses" value={-data.totalExpenses} bold color="text-red-600" highlight />

              <div className="px-5 py-3.5 flex justify-between items-center border-t-2 border-gray-300 mt-1 bg-gray-50">
                <span className="font-bold text-gray-800">Net Profit / (Loss)</span>
                <div className="text-right">
                  <span className={`text-xl font-bold ${data.netProfit >= 0 ? "text-teal-700" : "text-red-700"}`}>KSh {fmt(data.netProfit)}</span>
                  <p className="text-xs text-gray-400">{fmtPct(data.netProfitPct)} margin</p>
                </div>
              </div>
            </div>
          </div>

          {/* Purchase context */}
          {data.purchaseValue > 0 && (
            <div className="mt-4 bg-blue-50 border border-blue-100 rounded-xl p-4">
              <p className="text-xs text-blue-700 font-medium">Goods Received (GRN) in Period</p>
              <p className="text-lg font-bold text-blue-800">KSh {fmt(data.purchaseValue)}</p>
              <p className="text-xs text-blue-500 mt-0.5">Purchase input value — not deducted above (COGS uses avg batch cost)</p>
            </div>
          )}
          <p className="text-xs text-gray-400 mt-3">* COGS estimated using weighted average batch cost per item. Discounts: invoice-level discounts applied to sold lines.</p>
        </>
      )}
    </div>
  );
}
