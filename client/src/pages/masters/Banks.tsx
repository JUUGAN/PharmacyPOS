import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Building2, CheckCircle2, XCircle } from "lucide-react";
import api from "../../lib/api";

// ── types ──────────────────────────────────────────────────────────────────────
interface Bank { id: string; name: string; shortCode: string; swiftCode?: string; isActive: boolean; _count: { accounts: number }; }
interface GLAccount { id: string; code: string; name: string; type: string; }
interface BankAccount { id: string; bankId: string; bank: Bank; accountName: string; accountNumber: string; branch?: string; currency: string; glAccountId?: string; glAccount?: GLAccount; isActive: boolean; isDefault: boolean; notes?: string; _count: { payments: number }; }

const COMMON_BANKS = [
  { name: "Equity Bank",         shortCode: "EQT",  swiftCode: "EQBLKENA" },
  { name: "KCB Bank",            shortCode: "KCB",  swiftCode: "KCBLKENX" },
  { name: "Co-operative Bank",   shortCode: "COOP", swiftCode: "COOPKENA" },
  { name: "NCBA Bank",           shortCode: "NCBA", swiftCode: "CBAFKENX" },
  { name: "DTB Bank",            shortCode: "DTB",  swiftCode: "DTKEKENA" },
  { name: "Family Bank",         shortCode: "FAMB", swiftCode: "FABLKENA" },
  { name: "Absa Bank Kenya",     shortCode: "ABSA", swiftCode: "BARCKENX" },
  { name: "Standard Chartered",  shortCode: "SCB",  swiftCode: "SCBLKENX" },
  { name: "I&M Bank",            shortCode: "INM",  swiftCode: "IMBLKENA" },
  { name: "Stanbic Bank",        shortCode: "STAN", swiftCode: "SBICKENX" },
];

function Badge({ active }: { active: boolean }) {
  return active
    ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700"><CheckCircle2 className="h-3 w-3" />Active</span>
    : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-500"><XCircle className="h-3 w-3" />Inactive</span>;
}

export default function Banks() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"banks" | "accounts">("banks");

  // ── Banks ────────────────────────────────────────────────────────────────────
  const { data: banks = [] } = useQuery<Bank[]>({ queryKey: ["banks"], queryFn: () => api.get("/banks").then(r => r.data) });
  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({ queryKey: ["bank-accounts"], queryFn: () => api.get("/banks/accounts").then(r => r.data) });
  const { data: glAccounts = [] } = useQuery<GLAccount[]>({ queryKey: ["accounts"], queryFn: () => api.get("/accounts").then(r => r.data) });

  // Bank form state
  const [bankForm, setBankForm] = useState<Partial<Bank> & { _edit?: string }>({});
  const [bankModal, setBankModal] = useState(false);

  const saveBank = useMutation({
    mutationFn: (d: any) => d._edit ? api.patch(`/banks/${d._edit}`, d) : api.post("/banks", d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["banks"] }); setBankModal(false); setBankForm({}); },
  });
  const deleteBank = useMutation({
    mutationFn: (id: string) => api.delete(`/banks/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["banks"] }),
    onError: (e: any) => alert(e.response?.data?.error ?? "Cannot delete"),
  });

  // Bank Account form state
  const [acctForm, setAcctForm] = useState<Partial<BankAccount> & { _edit?: string }>({});
  const [acctModal, setAcctModal] = useState(false);

  const saveAcct = useMutation({
    mutationFn: (d: any) => d._edit ? api.patch(`/banks/accounts/${d._edit}`, d) : api.post("/banks/accounts", d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["bank-accounts"] }); setAcctModal(false); setAcctForm({}); },
  });
  const deleteAcct = useMutation({
    mutationFn: (id: string) => api.delete(`/banks/accounts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bank-accounts"] }),
    onError: (e: any) => alert(e.response?.data?.error ?? "Cannot delete"),
  });

  const activeBanks = banks.filter(b => b.isActive);

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Banks & Bank Accounts</h1>
          <p className="text-sm text-gray-500">Manage banks and the company's bank accounts for receiving/making payments</p>
        </div>
        <button
          onClick={() => { if (tab === "banks") { setBankForm({}); setBankModal(true); } else { setAcctForm({ currency: "KES" }); setAcctModal(true); } }}
          className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          {tab === "banks" ? "Add Bank" : "Add Account"}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-5 w-fit">
        {(["banks", "accounts"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all capitalize ${tab === t ? "bg-white shadow text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>
            {t === "accounts" ? "Company Bank Accounts" : "Banks"}
          </button>
        ))}
      </div>

      {/* ── Banks table ──────────────────────────────────────────────────────── */}
      {tab === "banks" && (
        <>
          {/* Quick-add common banks */}
          {banks.length === 0 && (
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 mb-5">
              <p className="text-sm font-medium text-blue-800 mb-2">Quick-add common Kenyan banks:</p>
              <div className="flex flex-wrap gap-2">
                {COMMON_BANKS.map(b => (
                  <button key={b.shortCode} onClick={() => saveBank.mutate(b)}
                    className="px-3 py-1 bg-white border border-blue-200 rounded-lg text-xs text-blue-700 hover:bg-blue-50">
                    + {b.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Bank Name</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Code</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">SWIFT</th>
                  <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
                  <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Accounts</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {banks.map(b => (
                  <tr key={b.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-medium text-gray-800">{b.name}</td>
                    <td className="px-4 py-2.5"><span className="font-mono text-xs bg-gray-100 px-1.5 py-0.5 rounded">{b.shortCode}</span></td>
                    <td className="px-4 py-2.5 text-gray-500 text-xs">{b.swiftCode ?? "—"}</td>
                    <td className="px-4 py-2.5"><Badge active={b.isActive} /></td>
                    <td className="px-4 py-2.5 text-right text-gray-500">{b._count.accounts}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => { setBankForm({ ...b, _edit: b.id }); setBankModal(true); }} className="p-1.5 text-gray-400 hover:text-teal-600 rounded-lg hover:bg-teal-50"><Pencil className="h-3.5 w-3.5" /></button>
                        <button onClick={() => { if (window.confirm("Delete bank?")) deleteBank.mutate(b.id); }} className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {banks.length === 0 && <tr><td colSpan={6} className="text-center py-8 text-gray-400">No banks added yet</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Company Bank Accounts table ──────────────────────────────────────── */}
      {tab === "accounts" && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Account Name</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Bank</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Account No.</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Currency</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">GL Account</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Payments</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {bankAccounts.map(a => (
                <tr key={a.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-gray-800">{a.accountName}</span>
                      {a.isDefault && <span className="px-1.5 py-0.5 bg-teal-100 text-teal-700 text-xs rounded font-medium">Default</span>}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">{a.bank.name}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-700">{a.accountNumber}</td>
                  <td className="px-4 py-2.5 text-gray-500 text-xs">{a.branch ?? "—"}</td>
                  <td className="px-4 py-2.5 text-gray-500 text-xs">{a.currency}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-500">{a.glAccount ? `${a.glAccount.code} · ${a.glAccount.name}` : "—"}</td>
                  <td className="px-4 py-2.5"><Badge active={a.isActive} /></td>
                  <td className="px-4 py-2.5 text-right text-gray-500">{a._count.payments}</td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => { setAcctForm({ ...a, _edit: a.id }); setAcctModal(true); }} className="p-1.5 text-gray-400 hover:text-teal-600 rounded-lg hover:bg-teal-50"><Pencil className="h-3.5 w-3.5" /></button>
                      <button onClick={() => { if (window.confirm("Delete account?")) deleteAcct.mutate(a.id); }} className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {bankAccounts.length === 0 && <tr><td colSpan={9} className="text-center py-8 text-gray-400">No bank accounts set up yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Bank modal ───────────────────────────────────────────────────────── */}
      {bankModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md">
            <h2 className="text-lg font-bold text-gray-800 mb-4">{bankForm._edit ? "Edit Bank" : "Add Bank"}</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Bank Name *</label>
                <input value={bankForm.name ?? ""} onChange={e => setBankForm(f => ({ ...f, name: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="e.g. Equity Bank" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Short Code *</label>
                  <input value={bankForm.shortCode ?? ""} onChange={e => setBankForm(f => ({ ...f, shortCode: e.target.value.toUpperCase() }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="EQT" maxLength={8} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">SWIFT Code</label>
                  <input value={bankForm.swiftCode ?? ""} onChange={e => setBankForm(f => ({ ...f, swiftCode: e.target.value.toUpperCase() }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="EQBLKENA" />
                </div>
              </div>
              {bankForm._edit && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={bankForm.isActive ?? true} onChange={e => setBankForm(f => ({ ...f, isActive: e.target.checked }))} />
                  <span className="text-sm text-gray-700">Active</span>
                </label>
              )}
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => { setBankModal(false); setBankForm({}); }} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button onClick={() => saveBank.mutate(bankForm)} disabled={!bankForm.name || !bankForm.shortCode}
                className="flex-1 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 disabled:opacity-40">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bank Account modal ───────────────────────────────────────────────── */}
      {acctModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-lg">
            <h2 className="text-lg font-bold text-gray-800 mb-4">{acctForm._edit ? "Edit Bank Account" : "Add Bank Account"}</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Bank *</label>
                <select value={acctForm.bankId ?? ""} onChange={e => setAcctForm(f => ({ ...f, bankId: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                  <option value="">Select bank…</option>
                  {activeBanks.map(b => <option key={b.id} value={b.id}>{b.name} ({b.shortCode})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Account Name *</label>
                <input value={acctForm.accountName ?? ""} onChange={e => setAcctForm(f => ({ ...f, accountName: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="e.g. Rangechem Pharmacy Main" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Account Number *</label>
                  <input value={acctForm.accountNumber ?? ""} onChange={e => setAcctForm(f => ({ ...f, accountNumber: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-400" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Branch</label>
                  <input value={acctForm.branch ?? ""} onChange={e => setAcctForm(f => ({ ...f, branch: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="e.g. Westlands" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Currency</label>
                  <select value={acctForm.currency ?? "KES"} onChange={e => setAcctForm(f => ({ ...f, currency: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                    <option value="KES">KES — Kenyan Shilling</option>
                    <option value="USD">USD — US Dollar</option>
                    <option value="EUR">EUR — Euro</option>
                    <option value="GBP">GBP — Pound Sterling</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">GL Account (Chart of Accounts)</label>
                  <select value={acctForm.glAccountId ?? ""} onChange={e => setAcctForm(f => ({ ...f, glAccountId: e.target.value || undefined }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                    <option value="">None</option>
                    {glAccounts.filter((a: GLAccount) => a.type === "ASSET").map((a: GLAccount) => (
                      <option key={a.id} value={a.id}>{a.code} · {a.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Notes</label>
                <input value={acctForm.notes ?? ""} onChange={e => setAcctForm(f => ({ ...f, notes: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="Optional notes" />
              </div>
              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={acctForm.isDefault ?? false} onChange={e => setAcctForm(f => ({ ...f, isDefault: e.target.checked }))} />
                  <span className="text-sm text-gray-700">Set as default account</span>
                </label>
                {acctForm._edit && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={acctForm.isActive ?? true} onChange={e => setAcctForm(f => ({ ...f, isActive: e.target.checked }))} />
                    <span className="text-sm text-gray-700">Active</span>
                  </label>
                )}
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => { setAcctModal(false); setAcctForm({}); }} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button onClick={() => saveAcct.mutate(acctForm)} disabled={!acctForm.bankId || !acctForm.accountName || !acctForm.accountNumber}
                className="flex-1 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 disabled:opacity-40">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
