import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer, BookOpen } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";
import { printGeneralLedgerA4 } from "../../lib/printTemplates";
import { usePrintSettings } from "../../hooks/usePrintSettings";

function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }
function fmtDate(d: string | Date) { return new Date(d).toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" }); }

const TYPE_COLORS: Record<string, string> = {
  ASSET:     "bg-blue-100 text-blue-700",
  LIABILITY: "bg-red-100 text-red-700",
  EQUITY:    "bg-purple-100 text-purple-700",
  REVENUE:   "bg-green-100 text-green-700",
  EXPENSE:   "bg-orange-100 text-orange-700",
};

export default function GeneralLedger() {
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); d.setMonth(0); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [fetchTrigger, setFetchTrigger] = useState(0);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const ps = usePrintSettings();

  const { data, isLoading } = useQuery<any>({
    queryKey: ["general-ledger", dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/reports/general-ledger?dateFrom=${dateFrom}&dateTo=${dateTo}`).then(r => r.data),
    enabled: fetchTrigger > 0,
  });

  const result: any[] = data?.result ?? [];

  function toggleExpand(id: string) {
    setExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  }

  const totalDebit = result.reduce((s, r) => s + r.periodDebit, 0);
  const totalCredit = result.reduce((s, r) => s + r.periodCredit, 0);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-100 rounded-lg"><BookOpen size={20} className="text-indigo-600" /></div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">General Ledger</h1>
            <p className="text-sm text-gray-500">Journal entries by account for selected period</p>
          </div>
        </div>
        {data && (
          <button onClick={() => printGeneralLedgerA4(data, ps, dateFrom, dateTo)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700">
            <Printer size={15} /> Print Report
          </button>
        )}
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
        <button onClick={() => setFetchTrigger(t => t + 1)} className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700">
          Generate Ledger
        </button>
      </div>

      {isLoading && <div className="text-center py-16 text-gray-400">Generating ledger…</div>}

      {data && result.length === 0 && (
        <div className="text-center py-16 text-gray-400">
          <BookOpen size={40} className="mx-auto mb-3 opacity-30" />
          <p>No journal entries found for this period.</p>
        </div>
      )}

      {result.length > 0 && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-3 gap-4 mb-5">
            <div className="bg-white rounded-xl border border-gray-100 p-4 text-center">
              <p className="text-xs text-gray-500 mb-1">Total Debit</p>
              <p className="text-xl font-bold text-green-600">KES {fmt(totalDebit)}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-100 p-4 text-center">
              <p className="text-xs text-gray-500 mb-1">Total Credit</p>
              <p className="text-xl font-bold text-red-600">KES {fmt(totalCredit)}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-100 p-4 text-center">
              <p className="text-xs text-gray-500 mb-1">Accounts</p>
              <p className="text-xl font-bold text-indigo-600">{result.length}</p>
            </div>
          </div>

          {/* Account blocks */}
          {result.map((acc: any) => {
            const isOpen = expanded[acc.account.id] ?? false;
            return (
              <div key={acc.account.id} className="bg-white rounded-xl border border-gray-100 mb-3 overflow-hidden">
                {/* Account header row */}
                <button
                  className="w-full flex items-center justify-between px-5 py-3 hover:bg-gray-50 transition-colors"
                  onClick={() => toggleExpand(acc.account.id)}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-teal-600 font-semibold w-20 text-left">{acc.account.code}</span>
                    <span className="font-medium text-gray-800">{acc.account.name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${TYPE_COLORS[acc.account.type] ?? "bg-gray-100 text-gray-600"}`}>
                      {acc.account.type}
                    </span>
                  </div>
                  <div className="flex items-center gap-6 text-sm">
                    <div className="text-right">
                      <p className="text-xs text-gray-400">Opening</p>
                      <p className={`font-medium ${acc.opening >= 0 ? "text-gray-700" : "text-red-600"}`}>{fmt(acc.opening)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-400">Debit</p>
                      <p className="font-medium text-green-600">{fmt(acc.periodDebit)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-400">Credit</p>
                      <p className="font-medium text-red-600">{fmt(acc.periodCredit)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-400">Closing</p>
                      <p className={`font-semibold ${acc.closing >= 0 ? "text-indigo-700" : "text-red-600"}`}>{fmt(acc.closing)}</p>
                    </div>
                    <span className="text-gray-400 text-xs ml-2">{isOpen ? "▲" : "▼"}</span>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-gray-100 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium w-28">Date</th>
                          <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium w-28">Entry No</th>
                          <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Description</th>
                          <th className="text-right px-4 py-2 text-xs text-gray-500 font-medium w-32">Debit</th>
                          <th className="text-right px-4 py-2 text-xs text-gray-500 font-medium w-32">Credit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {acc.lines.length === 0 ? (
                          <tr><td colSpan={5} className="px-4 py-4 text-center text-gray-400 text-xs">No transactions</td></tr>
                        ) : acc.lines.map((l: any, i: number) => (
                          <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                            <td className="px-4 py-2 text-gray-500 text-xs">{fmtDate(l.date)}</td>
                            <td className="px-4 py-2 font-mono text-xs text-teal-600">{l.entryNo}</td>
                            <td className="px-4 py-2 text-gray-700">
                              {l.description}
                              {l.reference && <span className="text-gray-400 text-xs ml-1">· {l.reference}</span>}
                            </td>
                            <td className="px-4 py-2 text-right text-green-600">{l.debit > 0 ? fmt(l.debit) : "—"}</td>
                            <td className="px-4 py-2 text-right text-red-600">{l.credit > 0 ? fmt(l.credit) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {!data && fetchTrigger === 0 && (
        <div className="text-center py-16 text-gray-400">
          <BookOpen size={48} className="mx-auto mb-3 opacity-20" />
          <p className="text-lg">Select a date range and click Generate Ledger</p>
        </div>
      )}
    </div>
  );
}
