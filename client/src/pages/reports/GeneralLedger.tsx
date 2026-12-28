import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer, BookOpen, Search, ChevronDown, ChevronRight, Users } from "lucide-react";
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

interface BP { id: string; code: string; name: string; type: string; }
interface Account { id: string; code: string; name: string; type: string; }

function AccountSelector({ accounts, value, onChange }: { accounts: Account[]; value: string; onChange: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const selected = accounts.find(a => a.id === value);
  const filtered = accounts.filter(a =>
    a.name.toLowerCase().includes(search.toLowerCase()) ||
    a.code.toLowerCase().includes(search.toLowerCase())
  );
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(o => !o)}
        className="flex items-center justify-between gap-2 min-w-56 border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white hover:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 text-left">
        <span className={!selected ? "text-gray-400" : "text-gray-800 font-medium"}>
          {selected ? `${selected.code} · ${selected.name}` : "All accounts"}
        </span>
        <ChevronDown size={14} className={`text-gray-400 transition-transform shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-xl shadow-xl w-80">
            <div className="p-2 border-b border-gray-100">
              <div className="flex items-center gap-2 px-2 py-1.5 bg-gray-50 rounded-lg">
                <Search size={13} className="text-gray-400 shrink-0" />
                <input autoFocus value={search} onChange={e => setSearch(e.target.value)}
                  placeholder="Search account…"
                  className="bg-transparent text-sm outline-none flex-1 text-gray-700" />
              </div>
            </div>
            <div className="p-1 border-b border-gray-100">
              <button onClick={() => { onChange(""); setOpen(false); }}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm ${!value ? "bg-indigo-50 text-indigo-700 font-medium" : "text-gray-600 hover:bg-gray-50"}`}>
                All accounts
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto p-1">
              {filtered.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-4">No matches</p>
              ) : filtered.map(a => (
                <button key={a.id} onClick={() => { onChange(a.id); setOpen(false); }}
                  className={`w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 ${value === a.id ? "bg-indigo-50" : ""}`}>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-indigo-600 font-semibold">{a.code}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${TYPE_COLORS[a.type] ?? "bg-gray-100 text-gray-600"}`}>{a.type}</span>
                  </div>
                  <div className="text-sm text-gray-800">{a.name}</div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function BPSelector({ bps, value, onChange }: { bps: BP[]; value: string; onChange: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const selected = bps.find(b => b.id === value);
  const filtered = bps.filter(b =>
    b.name.toLowerCase().includes(search.toLowerCase()) ||
    b.code.toLowerCase().includes(search.toLowerCase())
  );
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex items-center justify-between gap-2 min-w-56 border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white hover:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-400 text-left"
      >
        <span className={!selected ? "text-gray-400" : "text-gray-800 font-medium"}>
          {selected ? `${selected.name}` : "All (no BP filter)"}
        </span>
        <ChevronDown size={14} className={`text-gray-400 transition-transform shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-xl shadow-xl w-80">
            <div className="p-2 border-b border-gray-100">
              <div className="flex items-center gap-2 px-2 py-1.5 bg-gray-50 rounded-lg">
                <Search size={13} className="text-gray-400 shrink-0" />
                <input autoFocus value={search} onChange={e => setSearch(e.target.value)}
                  placeholder="Search customer or supplier…"
                  className="bg-transparent text-sm outline-none flex-1 text-gray-700" />
              </div>
            </div>
            <div className="p-1 border-b border-gray-100">
              <button onClick={() => { onChange(""); setOpen(false); }}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm ${!value ? "bg-teal-50 text-teal-700 font-medium" : "text-gray-600 hover:bg-gray-50"}`}>
                All transactions (no BP filter)
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto p-1">
              {filtered.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-4">No matches</p>
              ) : filtered.map(b => (
                <button key={b.id} onClick={() => { onChange(b.id); setOpen(false); }}
                  className={`w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 ${value === b.id ? "bg-teal-50" : ""}`}>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-teal-600 font-semibold">{b.code}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${b.type === "CUSTOMER" ? "bg-blue-100 text-blue-700" : b.type === "SUPPLIER" ? "bg-orange-100 text-orange-700" : "bg-gray-100 text-gray-600"}`}>{b.type}</span>
                  </div>
                  <div className="text-sm text-gray-800">{b.name}</div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function GeneralLedger() {
  const [dateFrom, setDateFrom] = useState(() => { const d = new Date(); d.setDate(1); d.setMonth(0); return d.toISOString().slice(0, 10); });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [glMode, setGlMode] = useState<"transactions" | "accounts">("transactions");
  const [bpId, setBpId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [fetchTrigger, setFetchTrigger] = useState(0);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const ps = usePrintSettings();

  const { data: allBPs = [] } = useQuery<BP[]>({
    queryKey: ["bps-gl"],
    queryFn: () => api.get("/business-partners?limit=500").then((r: any) => r.data?.data ?? r.data),
  });

  const { data: allAccounts = [] } = useQuery<Account[]>({
    queryKey: ["accounts-gl"],
    queryFn: () => api.get("/accounts").then((r: any) => r.data),
    enabled: glMode === "accounts",
  });

  const params = new URLSearchParams({ dateFrom, dateTo });
  if (glMode === "accounts") {
    params.set("mode", "accounts");
    if (accountId) params.set("accountId", accountId);
  } else {
    if (bpId) params.set("bpId", bpId);
  }

  const { data, isLoading, isError, error } = useQuery<any>({
    queryKey: ["general-ledger", glMode, dateFrom, dateTo, bpId, accountId, fetchTrigger],
    queryFn: () => api.get(`/reports/general-ledger?${params}`).then((r: any) => r.data),
    enabled: fetchTrigger > 0,
    retry: false,
  });

  const result: any[] = data?.result ?? [];

  const toggleExpand = (id: string) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  const expandAll = () => {
    const all: Record<string, boolean> = {};
    result.forEach(r => { all[r.account.id] = true; });
    setExpanded(all);
  };
  const collapseAll = () => setExpanded({});

  const totalDebit = result.reduce((s: number, r: any) => s + r.periodDebit, 0);
  const totalCredit = result.reduce((s: number, r: any) => s + r.periodCredit, 0);
  const totalLines = result.reduce((s: number, r: any) => s + r.lines.length, 0);

  const printData = { ...data, result };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-100 rounded-lg"><BookOpen size={20} className="text-indigo-600" /></div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">General Ledger</h1>
            <p className="text-sm text-gray-500">Journal entries by account for selected period</p>
          </div>
        </div>
        {data && result.length > 0 && (
          <button
            onClick={() => printGeneralLedgerA4(printData, ps, dateFrom, dateTo)}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700"
          >
            <Printer size={15} /> Print Report
          </button>
        )}
      </div>

      {/* Mode Tabs */}
      <div className="flex gap-1 mb-4 bg-white border border-gray-100 rounded-xl p-1 w-fit">
        {([
          { key: "transactions", label: "Transaction Ledger", desc: "Cash, MPESA, AR, AP" },
          { key: "accounts",     label: "Account Ledger",     desc: "Journal entries by account" },
        ] as const).map(tab => (
          <button key={tab.key}
            onClick={() => { setGlMode(tab.key); setFetchTrigger(0); setExpanded({}); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${glMode === tab.key ? "bg-indigo-600 text-white shadow-sm" : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"}`}
          >
            {tab.label}
            <span className={`block text-[10px] font-normal ${glMode === tab.key ? "text-indigo-200" : "text-gray-400"}`}>{tab.desc}</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 p-4 mb-5">
        <div className="flex flex-wrap items-end gap-4">
          {glMode === "transactions" ? (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Business Partner</label>
              <BPSelector bps={allBPs} value={bpId} onChange={setBpId} />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Account</label>
              <AccountSelector accounts={allAccounts} value={accountId} onChange={setAccountId} />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">From</label>
            <DatePicker value={dateFrom} onChange={setDateFrom} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">To</label>
            <DatePicker value={dateTo} onChange={setDateTo} />
          </div>
          <button
            onClick={() => { setFetchTrigger(t => t + 1); setExpanded({}); }}
            className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700"
          >
            Run Report
          </button>
        </div>
        {glMode === "transactions" && bpId && data?.bp && (
          <div className="mt-3 flex items-center gap-2">
            <Users size={12} className="text-indigo-400" />
            <span className="text-xs text-indigo-700 font-medium">{data.bp.name}</span>
            <span className="text-xs text-gray-400">({data.bp.type})</span>
            <button onClick={() => setBpId("")} className="text-xs text-gray-400 hover:text-gray-600 ml-1">× Clear</button>
          </div>
        )}
      </div>

      {/* Loading / Error */}
      {isLoading && <div className="text-center py-16 text-gray-400">Generating ledger…</div>}
      {isError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-sm text-red-700">
          <strong>Error loading General Ledger.</strong> {(error as any)?.response?.data?.error ?? (error as any)?.message ?? "Please try again."}
        </div>
      )}

      {/* Empty */}
      {data && result.length === 0 && !isLoading && (
        <div className="text-center py-16 text-gray-400 bg-white rounded-xl border border-gray-100">
          <BookOpen size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium">No journal entries found for this period.</p>
          <p className="text-xs mt-1">Post journal entries via the Chart of Accounts or accounting workflows.</p>
        </div>
      )}

      {/* Results */}
      {result.length > 0 && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-4 gap-4 mb-4">
            {[
              { label: "Accounts", value: result.length.toString(), color: "text-indigo-700" },
              { label: "Transactions", value: totalLines.toString(), color: "text-gray-700" },
              { label: "Total Debit", value: `KES ${fmt(totalDebit)}`, color: "text-green-600" },
              { label: "Total Credit", value: `KES ${fmt(totalCredit)}`, color: "text-red-600" },
            ].map(c => (
              <div key={c.label} className="bg-white rounded-xl border border-gray-100 p-4 text-center">
                <p className="text-xs text-gray-500 mb-1">{c.label}</p>
                <p className={`text-lg font-bold ${c.color}`}>{c.value}</p>
              </div>
            ))}
          </div>

          {/* Expand/collapse controls */}
          <div className="flex items-center gap-3 mb-3">
            <span className="text-sm text-gray-500">{result.length} account{result.length !== 1 ? "s" : ""}</span>
            <button onClick={expandAll} className="text-xs text-indigo-600 hover:underline">Expand all</button>
            <button onClick={collapseAll} className="text-xs text-gray-400 hover:underline">Collapse all</button>
          </div>

          {/* Account blocks */}
          {result.map((acc: any) => {
            const isOpen = expanded[acc.account.id] ?? false;
            return (
              <div key={acc.account.id} className="bg-white rounded-xl border border-gray-100 mb-3 overflow-hidden">
                <button
                  className="w-full flex items-center gap-3 px-5 py-3 hover:bg-gray-50 transition-colors text-left"
                  onClick={() => toggleExpand(acc.account.id)}
                >
                  <span className="text-gray-400 shrink-0">
                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </span>
                  <span className="font-mono text-xs text-teal-600 font-semibold w-20">{acc.account.code}</span>
                  <span className="font-medium text-gray-800 flex-1 text-left">{acc.account.name}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${TYPE_COLORS[acc.account.type] ?? "bg-gray-100 text-gray-600"}`}>
                    {acc.account.type}
                  </span>
                  <div className="flex items-center gap-6 text-sm ml-4">
                    <div className="text-right w-32">
                      <p className="text-xs text-gray-400">Opening</p>
                      <p className={`font-medium ${acc.opening >= 0 ? "text-gray-700" : "text-red-600"}`}>
                        {acc.opening >= 0 ? "" : "-"}KES {fmt(Math.abs(acc.opening))}
                      </p>
                    </div>
                    <div className="text-right w-32">
                      <p className="text-xs text-gray-400">Debit</p>
                      <p className="font-medium text-green-600">KES {fmt(acc.periodDebit)}</p>
                    </div>
                    <div className="text-right w-32">
                      <p className="text-xs text-gray-400">Credit</p>
                      <p className="font-medium text-red-600">KES {fmt(acc.periodCredit)}</p>
                    </div>
                    <div className="text-right w-36">
                      <p className="text-xs text-gray-400">Closing</p>
                      <p className={`font-semibold ${acc.closing >= 0 ? "text-indigo-700" : "text-red-600"}`}>
                        {acc.closing >= 0 ? "" : "-"}KES {fmt(Math.abs(acc.closing))}
                      </p>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-gray-100 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-indigo-50">
                        <tr>
                          <th className="text-left px-4 py-2 text-xs text-indigo-700 font-semibold w-28">Date</th>
                          <th className="text-left px-4 py-2 text-xs text-indigo-700 font-semibold w-28">Entry No</th>
                          <th className="text-left px-4 py-2 text-xs text-indigo-700 font-semibold">Description</th>
                          <th className="text-right px-4 py-2 text-xs text-indigo-700 font-semibold w-36">Debit</th>
                          <th className="text-right px-4 py-2 text-xs text-indigo-700 font-semibold w-36">Credit</th>
                          <th className="text-right px-4 py-2 text-xs text-indigo-700 font-semibold w-36">Running Bal.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {/* Opening balance row */}
                        <tr className="bg-amber-50/60 border-b border-amber-100">
                          <td colSpan={2} className="px-4 py-2 text-xs text-amber-700 italic">Opening Balance</td>
                          <td className="px-4 py-2"></td>
                          <td className="px-4 py-2"></td>
                          <td className="px-4 py-2"></td>
                          <td className="px-4 py-2 text-right font-semibold text-amber-700 text-xs">
                            KES {fmt(acc.opening)}
                          </td>
                        </tr>

                        {acc.lines.length === 0 ? (
                          <tr><td colSpan={6} className="px-4 py-4 text-center text-gray-400 text-xs">No transactions in this period</td></tr>
                        ) : (() => {
                          let runBal = acc.opening;
                          return acc.lines.map((l: any, i: number) => {
                            runBal += l.debit - l.credit;
                            return (
                              <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                                <td className="px-4 py-2 text-gray-500 text-xs">{fmtDate(l.date)}</td>
                                <td className="px-4 py-2 font-mono text-xs text-teal-600 font-medium">{l.entryNo}</td>
                                <td className="px-4 py-2 text-gray-700">
                                  {l.description}
                                  {l.reference && <span className="text-gray-400 text-xs ml-1">· {l.reference}</span>}
                                </td>
                                <td className="px-4 py-2 text-right text-green-600 font-medium">
                                  {l.debit > 0 ? `KES ${fmt(l.debit)}` : <span className="text-gray-200">—</span>}
                                </td>
                                <td className="px-4 py-2 text-right text-red-600 font-medium">
                                  {l.credit > 0 ? `KES ${fmt(l.credit)}` : <span className="text-gray-200">—</span>}
                                </td>
                                <td className={`px-4 py-2 text-right font-semibold text-xs ${runBal >= 0 ? "text-indigo-700" : "text-red-600"}`}>
                                  {runBal < 0 ? "-" : ""}KES {fmt(Math.abs(runBal))}
                                </td>
                              </tr>
                            );
                          });
                        })()}

                        {/* Closing balance row */}
                        <tr className="bg-indigo-50/60">
                          <td colSpan={3} className="px-4 py-2.5 text-xs font-semibold text-indigo-700">
                            Closing Balance
                          </td>
                          <td className="px-4 py-2.5 text-right text-xs font-semibold text-green-700">
                            KES {fmt(acc.periodDebit)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-xs font-semibold text-red-700">
                            KES {fmt(acc.periodCredit)}
                          </td>
                          <td className={`px-4 py-2.5 text-right font-bold text-sm ${acc.closing >= 0 ? "text-indigo-700" : "text-red-700"}`}>
                            {acc.closing < 0 ? "-" : ""}KES {fmt(Math.abs(acc.closing))}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {/* Initial state */}
      {!data && fetchTrigger === 0 && (
        <div className="text-center py-20 text-gray-400 bg-white rounded-xl border border-gray-100">
          <BookOpen size={48} className="mx-auto mb-4 opacity-20" />
          <p className="text-lg font-medium text-gray-500">Select accounts and date range, then click Run Report</p>
          <p className="text-sm mt-1">Leave account selection blank to show all accounts</p>
        </div>
      )}
    </div>
  );
}
