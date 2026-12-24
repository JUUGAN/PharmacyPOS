import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer, AlertTriangle } from "lucide-react";
import api from "../../lib/api";

function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }
function fmtDate(d: string) { return new Date(d).toLocaleDateString("en-KE"); }

export default function CustomerStatement() {
  const [customerId, setCustomerId] = useState("");
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); d.setMonth(0); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [fetchTrigger, setFetchTrigger] = useState(0);

  const { data: customers = [] } = useQuery<any[]>({
    queryKey: ["customers-select"],
    queryFn: () => api.get("/business-partners?type=CUSTOMER&limit=500").then(r => r.data),
  });

  const { data: statement, isLoading } = useQuery<any>({
    queryKey: ["customer-statement", customerId, dateFrom, dateTo, fetchTrigger],
    queryFn: () => api.get(`/sales/statement/${customerId}?dateFrom=${dateFrom}&dateTo=${dateTo}`).then(r => r.data),
    enabled: !!customerId && fetchTrigger > 0,
  });

  function handlePrint() {
    if (!statement) return;
    const { customer, invoices, totalBalance, aging } = statement;
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) return;
    const html = `<!DOCTYPE html><html><head><title>Statement - ${customer.name}</title>
<style>body{font-family:sans-serif;padding:24px;font-size:13px;color:#111}h1{font-size:18px}h2{font-size:14px;color:#666}
table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border-bottom:1px solid #eee;padding:7px 10px;text-align:left}
th{background:#f5f5f5;font-size:11px;text-transform:uppercase}.right{text-align:right}.red{color:#dc2626}.green{color:#16a34a}
.aging{display:flex;gap:16px;margin-top:16px}.aging-box{flex:1;border:1px solid #eee;border-radius:8px;padding:12px;text-align:center}
.aging-label{font-size:11px;color:#666;text-transform:uppercase;margin-bottom:4px}.aging-value{font-size:16px;font-weight:bold}
.overdue{color:#dc2626}</style></head><body>
<h1>Customer Statement</h1>
<h2>${customer.name} (${customer.code ?? ""})</h2>
<p>Period: ${fmtDate(dateFrom)} — ${fmtDate(dateTo)}</p>
${customer.phone ? `<p>Phone: ${customer.phone}</p>` : ""}
<table><thead><tr><th>Invoice</th><th>Date</th><th>Due Date</th><th class="right">Total</th><th class="right">Paid</th><th class="right">Balance</th><th>Status</th></tr></thead>
<tbody>${invoices.map((inv: any) => `<tr>
  <td>${inv.invoiceNo}</td>
  <td>${fmtDate(inv.date)}</td>
  <td${inv.daysPastDue !== null && inv.daysPastDue > 0 ? ' class="overdue"' : ''}>${inv.dueDate ? fmtDate(inv.dueDate) + (inv.daysPastDue > 0 ? ` (${inv.daysPastDue}d overdue)` : "") : "—"}</td>
  <td class="right">KSh ${fmt(inv.total)}</td>
  <td class="right green">KSh ${fmt(inv.paid)}</td>
  <td class="right${inv.balance > 0 ? " red" : ""}">KSh ${fmt(inv.balance)}</td>
  <td>${inv.paymentStatus}</td>
</tr>`).join("")}</tbody>
<tfoot><tr style="font-weight:bold;border-top:2px solid #333"><td colspan="5">Total Outstanding</td><td class="right red">KSh ${fmt(totalBalance)}</td><td></td></tr></tfoot>
</table>
<div class="aging">
<div class="aging-box"><div class="aging-label">Current</div><div class="aging-value">KSh ${fmt(aging.current)}</div></div>
<div class="aging-box"><div class="aging-label">1-30 Days</div><div class="aging-value" style="color:#f59e0b">KSh ${fmt(aging.days30)}</div></div>
<div class="aging-box"><div class="aging-label">31-60 Days</div><div class="aging-value" style="color:#f97316">KSh ${fmt(aging.days60)}</div></div>
<div class="aging-box"><div class="aging-label">60+ Days</div><div class="aging-value" style="color:#dc2626">KSh ${fmt(aging.days90plus)}</div></div>
</div>
</body></html>`;
    w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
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
          <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">To</label>
          <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
        </div>
        <button onClick={() => setFetchTrigger(t => t + 1)} disabled={!customerId}
          className="px-5 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700 disabled:opacity-40">
          Generate Statement
        </button>
      </div>

      {isLoading && <div className="text-center py-16 text-gray-400">Generating statement…</div>}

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

            {/* Aging buckets */}
            <div className="grid grid-cols-4 gap-3">
              {[
                { label: "Current", value: statement.aging.current, color: "bg-green-50 text-green-700 border-green-100" },
                { label: "1–30 Days", value: statement.aging.days30, color: "bg-yellow-50 text-yellow-700 border-yellow-100" },
                { label: "31–60 Days", value: statement.aging.days60, color: "bg-orange-50 text-orange-700 border-orange-100" },
                { label: "60+ Days", value: statement.aging.days90plus, color: "bg-red-50 text-red-700 border-red-100" },
              ].map(b => (
                <div key={b.label} className={`rounded-xl border p-3 text-center ${b.color}`}>
                  <p className="text-xs font-medium opacity-70 mb-1">{b.label}</p>
                  <p className="text-sm font-bold">KSh {fmt(b.value)}</p>
                </div>
              ))}
            </div>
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
