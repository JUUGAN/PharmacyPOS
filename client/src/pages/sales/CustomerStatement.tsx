import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer, AlertTriangle, Clock, Wallet } from "lucide-react";
import { DatePicker } from "../../components/ui/DatePicker";
import api from "../../lib/api";
import { printCustomerStatementA4 } from "../../lib/printTemplates";
import { usePrintSettings } from "../../hooks/usePrintSettings";

function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }
function fmtDate(d: string) { return new Date(d).toLocaleDateString("en-KE"); }

type AgingMode = "days" | "months";

export default function CustomerStatement() {
  const [customerId, setCustomerId] = useState("");
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); d.setMonth(0); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [fetchTrigger, setFetchTrigger] = useState(0);
  const [agingMode, setAgingMode] = useState<AgingMode>("days");
  const ps = usePrintSettings();

  const { data: customers = [] } = useQuery<any[]>({
    queryKey: ["customers-select"],
    queryFn: () => api.get("/business-partners?type=CUSTOMER&limit=500").then(r => r.data?.data ?? r.data),
  });

  const { data: statement, isLoading, isError, error } = useQuery<any>({
    queryKey: ["customer-statement", customerId, dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/sales/statement/${customerId}?dateFrom=${dateFrom}&dateTo=${dateTo}`).then(r => r.data),
    enabled: !!customerId && fetchTrigger > 0,
    retry: false,
  });

  function handlePrint() {
    if (!statement) return;
    printCustomerStatementA4(statement, ps, dateFrom, dateTo);
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Customer Statement</h1>
          <p className="text-gray-500 text-sm">Outstanding balances and aging</p>
        </div>
        {statement && (
          <button onClick={handlePrint} className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-200">
            <Printer size={15} /> Print Statement
          </button>
        )}
      </div>

      {/* Selector */}
      <div className="bg-white rounded-xl border border-gray-100 p-4 mb-5 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-48">
          <label className="block text-xs font-medium text-gray-600 mb-1">Customer</label>
          <select value={customerId} onChange={e => setCustomerId(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
            <option value="">Select customer…</option>
            {customers.map((c: any) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">From</label>
          <DatePicker value={dateFrom} onChange={setDateFrom} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">To</label>
          <DatePicker value={dateTo} onChange={setDateTo} />
        </div>
        <button onClick={() => setFetchTrigger(t => t + 1)} disabled={!customerId}
          className="px-5 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700 disabled:opacity-40">
          Generate Statement
        </button>
      </div>

      {isLoading && <div className="text-center py-16 text-gray-400">Generating statement…</div>}
      {isError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          <strong>Error:</strong> {(error as any)?.response?.data?.error ?? (error as any)?.message ?? "Could not load statement. Please try again."}
        </div>
      )}

      {statement && (
        <>
          {/* Customer info + summary */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 mb-4">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-gray-800">{statement.customer.name}</h2>
                <p className="text-sm text-gray-500">{statement.customer.code}{statement.customer.phone ? ` · ${statement.customer.phone}` : ""}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-400">Total Outstanding</p>
                <p className={`text-2xl font-bold ${statement.totalBalance > 0 ? "text-red-600" : "text-green-600"}`}>KSh {fmt(statement.totalBalance)}</p>
              </div>
            </div>

            {/* Aging mode toggle */}
            <div className="flex items-center gap-2 mb-3">
              <span className="text-xs text-gray-400 font-medium">Aging by:</span>
              {(["days", "months"] as AgingMode[]).map(m => (
                <button key={m} onClick={() => setAgingMode(m)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${agingMode === m ? "bg-teal-600 text-white border-teal-600" : "bg-white text-gray-500 border-gray-200 hover:border-teal-300"}`}>
                  {m === "days" ? "Days" : "Months"}
                </button>
              ))}
            </div>

            {/* Aging by days */}
            {agingMode === "days" && (
              <div className="grid grid-cols-5 gap-2">
                {[
                  { label: "Current", value: statement.aging.current, color: "bg-green-50 text-green-700 border-green-100" },
                  { label: "1–30 Days", value: statement.aging.days30, color: "bg-yellow-50 text-yellow-700 border-yellow-100" },
                  { label: "31–60 Days", value: statement.aging.days60, color: "bg-orange-50 text-orange-700 border-orange-100" },
                  { label: "61–90 Days", value: statement.aging.days90, color: "bg-orange-100 text-orange-800 border-orange-200" },
                  { label: "90+ Days", value: statement.aging.days90plus, color: "bg-red-50 text-red-700 border-red-100" },
                ].map(b => (
                  <div key={b.label} className={`rounded-xl border p-3 text-center ${b.color}`}>
                    <p className="text-xs font-medium opacity-70 mb-1">{b.label}</p>
                    <p className="text-sm font-bold">KSh {fmt(b.value)}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Aging by months */}
            {agingMode === "months" && (
              <div className="grid grid-cols-4 gap-3">
                {[
                  { label: "Current Month", value: statement.agingMonths?.current ?? 0, color: "bg-green-50 text-green-700 border-green-100" },
                  { label: "1 Month Ago", value: statement.agingMonths?.m1 ?? 0, color: "bg-yellow-50 text-yellow-700 border-yellow-100" },
                  { label: "2 Months Ago", value: statement.agingMonths?.m2 ?? 0, color: "bg-orange-50 text-orange-700 border-orange-100" },
                  { label: "3+ Months", value: statement.agingMonths?.m3plus ?? 0, color: "bg-red-50 text-red-700 border-red-100" },
                ].map(b => (
                  <div key={b.label} className={`rounded-xl border p-3 text-center ${b.color}`}>
                    <p className="text-xs font-medium opacity-70 mb-1">{b.label}</p>
                    <p className="text-sm font-bold">KSh {fmt(b.value)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Invoice table */}
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Invoice #</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Due Date</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Total</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Paid</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Balance</th>
                  <th className="px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {statement.invoices.map((inv: any) => {
                  const overdue = inv.daysPastDue !== null && inv.daysPastDue > 0 && inv.balance > 0;
                  return (
                    <tr key={inv.id} className={`border-b border-gray-50 ${overdue ? "bg-red-50/40" : "hover:bg-gray-50"}`}>
                      <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{inv.invoiceNo}</td>
                      <td className="px-4 py-3 text-gray-500">{fmtDate(inv.date)}</td>
                      <td className="px-4 py-3">
                        {inv.dueDate ? (
                          <span className={overdue ? "text-red-600 font-medium flex items-center gap-1" : "text-gray-500"}>
                            {overdue && <AlertTriangle size={11} />}{fmtDate(inv.dueDate)}
                            {overdue && <span className="text-red-400 text-xs ml-1">({inv.daysPastDue}d)</span>}
                          </span>
                        ) : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-gray-800">KSh {fmt(inv.total)}</td>
                      <td className="px-4 py-3 text-right text-green-600">KSh {fmt(inv.paid)}</td>
                      <td className={`px-4 py-3 text-right font-medium ${inv.balance > 0 ? "text-red-600" : "text-gray-400"}`}>KSh {fmt(inv.balance)}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${inv.paymentStatus === "PAID" ? "bg-green-100 text-green-700" : inv.paymentStatus === "PARTIAL" ? "bg-yellow-100 text-yellow-700" : "bg-red-100 text-red-700"}`}>
                          {inv.paymentStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-gray-50 border-t-2 border-gray-200">
                <tr>
                  <td colSpan={5} className="px-4 py-3 text-xs font-semibold text-gray-500 text-right">Total Outstanding</td>
                  <td className={`px-4 py-3 text-right font-bold ${statement.totalBalance > 0 ? "text-red-600" : "text-gray-400"}`}>KSh {fmt(statement.totalBalance)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* PD Cheques */}
          {statement.pdCheques?.length > 0 && (
            <div className="bg-white rounded-xl border border-amber-100 overflow-hidden mt-4">
              <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 border-b border-amber-100">
                <Clock size={14} className="text-amber-600" />
                <h3 className="text-sm font-semibold text-amber-800">Post-Dated Cheques</h3>
                <span className="ml-auto text-xs text-amber-600 font-medium">Pending: KSh {fmt(statement.pdTotal ?? 0)}</span>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-amber-50/50 border-b border-amber-50">
                  <tr>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Ref</th>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Cheque Date</th>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Bank / No.</th>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Invoice</th>
                    <th className="text-right px-4 py-2 text-xs text-gray-500 font-medium">Amount</th>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.pdCheques.map((c: any) => (
                    <tr key={c.id} className="border-b border-gray-50">
                      <td className="px-4 py-2 font-mono text-xs text-teal-700">{c.chequeRef}</td>
                      <td className="px-4 py-2 text-gray-600">{fmtDate(c.chequeDate)}</td>
                      <td className="px-4 py-2 text-gray-500 text-xs">{[c.bank, c.chequeNo].filter(Boolean).join(" / ") || "—"}</td>
                      <td className="px-4 py-2 text-xs text-gray-500">{c.invoice?.invoiceNo ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-medium text-gray-700">KSh {fmt(c.amount)}</td>
                      <td className="px-4 py-2">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${c.status === "APPROVED" ? "bg-green-100 text-green-700" : c.status === "PENDING" ? "bg-yellow-100 text-yellow-700" : c.status === "BOUNCED" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-500"}`}>{c.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Payments on Account */}
          {statement.paymentsOnAccount?.length > 0 && (
            <div className="bg-white rounded-xl border border-teal-100 overflow-hidden mt-4">
              <div className="flex items-center gap-2 px-4 py-3 bg-teal-50 border-b border-teal-100">
                <Wallet size={14} className="text-teal-600" />
                <h3 className="text-sm font-semibold text-teal-800">Payments on Account (Unapplied)</h3>
                <span className="ml-auto text-xs text-teal-700 font-medium">Available: KSh {fmt(statement.poaTotal ?? 0)}</span>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-teal-50/50 border-b border-teal-50">
                  <tr>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Ref</th>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Date</th>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Method</th>
                    <th className="text-right px-4 py-2 text-xs text-gray-500 font-medium">Amount</th>
                    <th className="text-right px-4 py-2 text-xs text-gray-500 font-medium">Remaining</th>
                    <th className="text-left px-4 py-2 text-xs text-gray-500 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.paymentsOnAccount.map((p: any) => (
                    <tr key={p.id} className="border-b border-gray-50">
                      <td className="px-4 py-2 font-mono text-xs text-teal-700">{p.refNo}</td>
                      <td className="px-4 py-2 text-gray-600">{fmtDate(p.date)}</td>
                      <td className="px-4 py-2 text-xs text-gray-500">{p.method}</td>
                      <td className="px-4 py-2 text-right font-medium text-gray-700">KSh {fmt(p.amount)}</td>
                      <td className="px-4 py-2 text-right font-semibold text-teal-700">KSh {fmt(p.remaining)}</td>
                      <td className="px-4 py-2">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${p.status === "AVAILABLE" ? "bg-green-100 text-green-700" : p.status === "PARTIAL" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-500"}`}>{p.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {!statement && fetchTrigger === 0 && (
        <div className="text-center py-16 text-gray-400">
          <p className="text-lg">Select a customer and click Generate Statement</p>
        </div>
      )}
    </div>
  );
}
