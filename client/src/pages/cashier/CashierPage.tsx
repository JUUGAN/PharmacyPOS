import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Plus, X, LogIn, LogOut, Trash2, TrendingUp, TrendingDown, AlertCircle, DollarSign, ChevronRight, CheckCircle, XCircle, Clock } from "lucide-react";
import { DateRangeFilter } from "../../components/DateRangeFilter";
import api from "../../lib/api";
import { useAuthStore } from "../../stores/authStore";

// ─── Types ───────────────────────────────────────────────────────────────────

interface CashierShift {
  id: string; status: string; branchId: string;
  branch?: { name: string }; openedById?: string;
  openingBalance: number; closingBalance?: number;
  openedAt: string; closedAt?: string; notes?: string;
  entries?: CashierEntry[];
}

interface CashierEntry {
  id: string; shiftId: string; type: string; method: string;
  amount: number; reference?: string; description?: string; createdAt: string;
  isReversal?: boolean; isReversed?: boolean; reversalOf?: string;
  createdBy?: { name: string };
}

interface Summary {
  payIn: number; manualPayIn: number; posTotal: number;
  posCash: number; posMpesa: number; posOther: number; posByMethod: Record<string, number>;
  payOut: number; expenses: number; floatAmt: number; net: number;
  openingBalance: number; entries: CashierEntry[];
}

interface Branch { id: string; name: string; }

interface OpenInvoice {
  id: string; invoiceNo: string; paymentStatus: string;
  customerId?: string; customer?: { name: string; code: string };
  branch?: { name: string }; user?: { name: string; username: string };
  date: string; total: number; paid: number; balance: number;
}

// ─── Summary Cards ────────────────────────────────────────────────────────────

function SummaryCard({ label, amount, color, icon }: { label: string; amount: number; color: string; icon: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 flex items-center gap-4">
      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${color}`}>{icon}</div>
      <div>
        <p className="text-xs text-gray-500 font-medium">{label}</p>
        <p className="text-lg font-bold text-gray-800">KSh {amount.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
      </div>
    </div>
  );
}

// ─── Payment Collection Dialog (split payment) ────────────────────────────────

const PAY_METHODS = ["CASH", "MPESA", "CARD", "BANK", "INSURANCE", "CREDIT", "CHEQUE"] as const;

interface PayRow { method: string; amount: string; reference: string; }

function CollectDialog({ invoice, onClose }: { invoice: OpenInvoice; onClose: () => void }) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<PayRow[]>([{ method: "CASH", amount: invoice.balance.toFixed(2), reference: "" }]);

  const totalEntered = rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
  const remaining = +(invoice.balance - totalEntered).toFixed(2);
  const change = remaining < 0 ? +Math.abs(remaining).toFixed(2) : 0;

  // Rows that need a reference but don't have one
  const refErrors = rows.filter(r => {
    const amt = parseFloat(r.amount) || 0;
    return amt > 0 && (r.method === "MPESA" || r.method === "CARD") && !r.reference.trim();
  });

  const collect = useMutation({
    mutationFn: (payments: { method: string; amount: number; reference?: string }[]) =>
      api.post(`/cashier/invoices/${invoice.id}/collect`, { payments }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["cashier-open-invoices"] }); qc.invalidateQueries({ queryKey: ["cashier-summary"] }); qc.invalidateQueries({ queryKey: ["cashier-current"] }); onClose(); },
  });

  function updateRow(i: number, patch: Partial<PayRow>) {
    setRows(prev => prev.map((r, idx) => idx === i ? { ...r, ...patch } : r));
  }

  function addRow() {
    const rem = Math.max(0, remaining);
    setRows(prev => [...prev, { method: "CASH", amount: rem > 0 ? rem.toFixed(2) : "", reference: "" }]);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payments = rows
      .map(r => ({ method: r.method, amount: parseFloat(r.amount) || 0, reference: r.reference || undefined }))
      .filter(p => p.amount > 0);
    if (!payments.length) return;
    if (refErrors.length) return;
    collect.mutate(payments);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <h2 className="font-semibold text-gray-800">Collect Payment</h2>
            <p className="text-xs text-gray-500">{invoice.invoiceNo} · {invoice.customer?.name ?? "Walk-in"} · Balance KSh {invoice.balance.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {/* Payment rows */}
          <div className="space-y-2">
            {rows.map((row, i) => {
              const needsRef = (row.method === "MPESA" || row.method === "CARD") && (parseFloat(row.amount) || 0) > 0;
              const missingRef = needsRef && !row.reference.trim();
              return (
              <div key={i} className="flex gap-2 items-start">
                <select
                  value={row.method}
                  onChange={e => updateRow(i, { method: e.target.value })}
                  className="border border-gray-200 rounded-lg px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 w-28 shrink-0 mt-0.5">
                  {PAY_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
                <input
                  type="number" min="0.01" step="any" placeholder="Amount"
                  value={row.amount}
                  onChange={e => updateRow(i, { amount: e.target.value })}
                  className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 w-32 text-right shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <input
                    placeholder={needsRef ? `${row.method === "MPESA" ? "M-Pesa" : "Card"} ref required *` : "Ref / notes"}
                    value={row.reference}
                    onChange={e => updateRow(i, { reference: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 ${missingRef ? "border-red-400 focus:ring-red-400 bg-red-50" : "border-gray-200 focus:ring-teal-400"}`} />
                  {missingRef && <p className="text-xs text-red-500 mt-0.5">{row.method === "MPESA" ? "M-Pesa" : "Card"} reference is required</p>}
                </div>
                {rows.length > 1 && (
                  <button type="button" onClick={() => setRows(prev => prev.filter((_, idx) => idx !== i))}
                    className="text-gray-300 hover:text-red-500 shrink-0 mt-2.5"><Trash2 size={15} /></button>
                )}
              </div>
              );
            })}
          </div>

          {/* Add method */}
          <button type="button" onClick={addRow}
            className="flex items-center gap-1 text-xs text-teal-600 hover:text-teal-800 font-medium">
            <Plus size={12} /> Add payment method
          </button>

          {/* Summary */}
          <div className="bg-gray-50 rounded-lg p-3 space-y-1 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>Balance due</span>
              <span className="font-semibold">KSh {invoice.balance.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Total entered</span>
              <span className={`font-semibold ${totalEntered < invoice.balance ? "text-red-500" : "text-green-600"}`}>
                KSh {totalEntered.toLocaleString("en-KE", { minimumFractionDigits: 2 })}
              </span>
            </div>
            {remaining > 0 && (
              <div className="flex justify-between text-red-600 font-medium border-t border-gray-200 pt-1">
                <span>Still remaining</span>
                <span>KSh {remaining.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
              </div>
            )}
            {change > 0 && (
              <div className="flex justify-between text-amber-600 font-medium border-t border-gray-200 pt-1">
                <span>Change to give</span>
                <span>KSh {change.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
              </div>
            )}
          </div>

          {collect.isError && <p className="text-red-500 text-sm">{(collect.error as any)?.response?.data?.error ?? "Error"}</p>}

          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={collect.isPending || totalEntered <= 0 || refErrors.length > 0}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50">
              {collect.isPending ? "Processing…" : <><ChevronRight size={14} /> {remaining > 0 ? "Collect Partial" : "Collect Payment"}</>}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Open Invoices Panel ──────────────────────────────────────────────────────

const PAY_COLORS: Record<string, string> = {
  PAID: "bg-green-100 text-green-700",
  PARTIAL: "bg-yellow-100 text-yellow-700",
  UNPAID: "bg-red-100 text-red-700",
};

function OpenInvoicesPanel({ isAdmin }: { isAdmin: boolean }) {
  const [collectInv, setCollectInv] = useState<OpenInvoice | undefined>();
  const [dateFrom, setDateFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));

  const invParams = new URLSearchParams();
  if (dateFrom) invParams.set("dateFrom", dateFrom);
  if (dateTo) invParams.set("dateTo", dateTo);

  const { data: invoices = [], isLoading } = useQuery<OpenInvoice[]>({
    queryKey: ["cashier-open-invoices", dateFrom, dateTo],
    queryFn: () => api.get(`/cashier/open-invoices?${invParams.toString()}`).then(r => r.data),
    refetchInterval: 30000,
  });

  if (isLoading) return <div className="py-8 text-center text-gray-400 text-sm">Loading…</div>;

  return (
    <div>
      <div className="mb-4">
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
      </div>
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm text-gray-500">{invoices.length} open invoice{invoices.length !== 1 ? "s" : ""}</p>
        {!isAdmin && (
          <div className="flex items-center gap-1.5 text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded-lg">
            <AlertCircle size={12} /> Payment collection requires Admin role
          </div>
        )}
      </div>

      {invoices.length === 0 ? (
        <div className="py-12 text-center text-gray-400 text-sm">No open invoices — all paid up!</div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Invoice #</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Customer</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Posted By</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Total</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Paid</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Balance</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
                {isAdmin && <th className="px-4 py-3"></th>}
              </tr>
            </thead>
            <tbody>
              {invoices.map(inv => (
                <tr key={inv.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{inv.invoiceNo}</td>
                  <td className="px-4 py-3 text-gray-700">{inv.customer?.name ?? <span className="text-gray-400">Walk-in</span>}</td>
                  <td className="px-4 py-3">
                    <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">{inv.user?.name ?? "—"}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{inv.branch?.name}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{new Date(inv.date).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right font-medium text-gray-800">{inv.total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                  <td className="px-4 py-3 text-right text-green-600">{inv.paid.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                  <td className="px-4 py-3 text-right text-red-600 font-medium">{inv.balance.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PAY_COLORS[inv.paymentStatus] ?? "bg-gray-100 text-gray-600"}`}>{inv.paymentStatus}</span>
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3">
                      <button onClick={() => setCollectInv(inv)} className="flex items-center gap-1 text-xs font-medium text-teal-600 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 px-2 py-1 rounded-lg transition">
                        <DollarSign size={12} /> Collect
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {collectInv && <CollectDialog invoice={collectInv} onClose={() => setCollectInv(undefined)} />}
    </div>
  );
}

// ─── Entry Form ───────────────────────────────────────────────────────────────

type EntryType = "PAYMENT_IN" | "PAYMENT_OUT" | "EXPENSE" | "FLOAT";

const ENTRY_TYPES: { value: EntryType; label: string }[] = [
  { value: "PAYMENT_IN", label: "Payment In" },
  { value: "PAYMENT_OUT", label: "Payment Out" },
  { value: "EXPENSE", label: "Expense" },
  { value: "FLOAT", label: "Float" },
];

function EntryDialog({ shiftId, defaultType, onClose }: { shiftId: string; defaultType: EntryType; onClose: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit } = useForm({ defaultValues: { type: defaultType, method: "CASH", amount: "", reference: "", description: "" } });

  const add = useMutation({
    mutationFn: (body: any) => api.post(`/cashier/shifts/${shiftId}/entries`, { ...body, amount: Number(body.amount) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["cashier-current"] }); qc.invalidateQueries({ queryKey: ["cashier-summary", shiftId] }); onClose(); },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Add Entry</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
        </div>
        <form onSubmit={handleSubmit(d => add.mutate(d))} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Type</label>
            <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("type", { required: true })}>
              {ENTRY_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Method</label>
            <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("method")}>
              {["CASH", "MPESA", "CARD", "BANK"].map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Amount (KSh) *</label>
            <input type="number" min="0.01" step="any" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("amount", { required: true })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Reference</label>
            <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="e.g. M-Pesa ref" {...register("reference")} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Description</label>
            <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="What is this for?" {...register("description")} />
          </div>
          {add.isError && <p className="text-red-500 text-sm">{(add.error as any)?.response?.data?.error ?? "Error"}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={add.isPending} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50">{add.isPending ? "Adding…" : "Add"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Open Shift Dialog ────────────────────────────────────────────────────────

function OpenShiftDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit } = useForm({ defaultValues: { branchId: "", openingBalance: "0", notes: "" } });
  const { data: branches } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data), staleTime: 0 });

  const open = useMutation({
    mutationFn: (body: any) => api.post("/cashier/shifts/open", { ...body, openingBalance: Number(body.openingBalance) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["cashier-current"] }); onClose(); },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Open Shift</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
        </div>
        <form onSubmit={handleSubmit(d => open.mutate(d))} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Branch *</label>
            <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("branchId", { required: true })}>
              <option value="">Select branch…</option>
              {branches?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Opening Balance (KSh)</label>
            <input type="number" min="0" step="any" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("openingBalance")} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Notes</label>
            <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("notes")} />
          </div>
          {open.isError && <p className="text-red-500 text-sm">{(open.error as any)?.response?.data?.error ?? "Error"}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={open.isPending} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50">{open.isPending ? "Opening…" : "Open Shift"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Close Shift Dialog ───────────────────────────────────────────────────────

function CloseShiftDialog({ shift, onClose }: { shift: CashierShift; onClose: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit } = useForm({ defaultValues: { closingBalance: "", notes: "" } });
  const close = useMutation({
    mutationFn: (body: any) => api.put(`/cashier/shifts/${shift.id}/close`, { ...body, closingBalance: Number(body.closingBalance) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["cashier-current"] }); qc.invalidateQueries({ queryKey: ["cashier-shifts"] }); onClose(); },
  });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Close Shift</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
        </div>
        <form onSubmit={handleSubmit(d => close.mutate(d))} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Closing Balance (KSh) *</label>
            <input type="number" min="0" step="any" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("closingBalance", { required: true })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Notes</label>
            <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("notes")} />
          </div>
          {close.isError && <p className="text-red-500 text-sm">{(close.error as any)?.response?.data?.error ?? "Error"}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={close.isPending} className="px-5 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50">{close.isPending ? "Closing…" : "Close Shift"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Entries List ─────────────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  PAYMENT_IN: "bg-green-100 text-green-700",
  PAYMENT_OUT: "bg-orange-100 text-orange-700",
  EXPENSE: "bg-red-100 text-red-700",
  FLOAT: "bg-blue-100 text-blue-700",
};

function EntryRow({ entry, shiftOpen }: { entry: CashierEntry; shiftOpen: boolean }) {
  const qc = useQueryClient();
  const reverse = useMutation({
    mutationFn: () => api.post(`/cashier/entries/${entry.id}/reverse`, {}),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["cashier-current"] }); qc.invalidateQueries({ queryKey: ["cashier-summary", entry.shiftId] }); },
  });
  const isNeg = entry.amount < 0 || entry.isReversal;
  return (
    <div className={`flex items-center gap-3 py-2.5 px-4 border-b border-gray-50 hover:bg-gray-50 ${entry.isReversed ? "opacity-50" : ""} ${entry.isReversal ? "bg-red-50" : ""}`}>
      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_COLORS[entry.type] ?? "bg-gray-100 text-gray-600"}`}>
        {entry.isReversal ? "REVERSAL" : entry.type.replace("_", " ")}
      </span>
      <span className="text-xs text-gray-400 w-14">{entry.method}</span>
      <div className="flex-1 min-w-0">
        <span className="text-sm text-gray-600 truncate block">{entry.description || entry.reference || "—"}</span>
        {entry.createdBy?.name && <span className="text-xs text-gray-400">by {entry.createdBy.name}</span>}
      </div>
      <span className={`font-semibold text-sm ${isNeg ? "text-red-600" : "text-green-600"}`}>
        {isNeg ? "" : "+"}KSh {entry.amount.toLocaleString("en-KE", { minimumFractionDigits: 2 })}
      </span>
      <span className="text-xs text-gray-400">{new Date(entry.createdAt).toLocaleTimeString()}</span>
      {shiftOpen && !entry.isReversed && !entry.isReversal && (
        <button
          onClick={() => { if (confirm("Reverse this entry? A cancelling entry will be created.")) reverse.mutate(); }}
          className="text-gray-300 hover:text-red-500 ml-1 text-xs font-medium"
          title="Reverse entry"
        >
          Rev
        </button>
      )}
      {entry.isReversed && <span className="text-xs text-gray-400 ml-1">reversed</span>}
    </div>
  );
}

// ─── PD Cheques Tab ───────────────────────────────────────────────────────────

interface Customer { id: string; name: string; code: string; }
interface PDCheque {
  id: string; chequeRef: string; amount: number; chequeDate: string;
  bank?: string; chequeNo?: string; status: string; notes?: string;
  customer: Customer; invoice?: { invoiceNo: string };
  createdBy?: { name: string }; approvedBy?: { name: string };
}

function PDChequesTab() {
  const qc = useQueryClient();
  const user = useAuthStore(s => s.user);
  const [showForm, setShowForm] = useState(false);
  const { register, handleSubmit, reset, watch } = useForm({
    defaultValues: { customerId: "", branchId: "", invoiceId: "", amount: "", chequeDate: "", bank: "", chequeNo: "", notes: "" }
  });
  const { data: branches } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data), staleTime: 60000 });
  const { data: customers } = useQuery<Customer[]>({
    queryKey: ["customers"],
    queryFn: () => api.get("/business-partners?type=CUSTOMER").then(r => r.data),
    staleTime: 60000,
  });
  const selectedCustomerId = watch("customerId");
  const { data: invoices } = useQuery({
    queryKey: ["open-invoices", selectedCustomerId],
    queryFn: () => api.get(`/sales?customerId=${selectedCustomerId}&paymentStatus=UNPAID,PARTIAL&limit=50`).then(r => r.data?.items ?? r.data),
    enabled: !!selectedCustomerId,
  });
  const { data: cheques, isLoading } = useQuery<PDCheque[]>({
    queryKey: ["pd-cheques"],
    queryFn: () => api.get("/pd-cheques").then(r => r.data),
    refetchInterval: 30000,
  });

  const create = useMutation({
    mutationFn: (body: any) => api.post("/pd-cheques", { ...body, amount: parseFloat(body.amount) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["pd-cheques"] }); reset(); setShowForm(false); },
  });
  const approve = useMutation({
    mutationFn: (id: string) => api.post(`/pd-cheques/${id}/approve`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pd-cheques"] }),
  });
  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.post(`/pd-cheques/${id}/status`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pd-cheques"] }),
  });

  const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });
  const fmtDate = (s: string) => new Date(s).toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" });
  const today = new Date(); today.setHours(0, 0, 0, 0);

  const statusBadge = (s: string) => {
    const cls = s === "APPROVED" ? "bg-green-100 text-green-700" : s === "PENDING" ? "bg-yellow-100 text-yellow-700" : s === "BOUNCED" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-500";
    return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>{s}</span>;
  };

  const isDue = (c: PDCheque) => c.status === "PENDING" && new Date(c.chequeDate) <= today;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-800">Post-Dated Cheques</h2>
        <button onClick={() => setShowForm(v => !v)} className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={14} /> Register Cheque
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-gray-100 rounded-xl p-5 mb-5 shadow-sm">
          <h3 className="font-medium text-gray-700 mb-4">New PD Cheque</h3>
          <form onSubmit={handleSubmit(d => create.mutate(d))} className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Customer *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("customerId", { required: true })}>
                <option value="">Select customer…</option>
                {customers?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Branch *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("branchId", { required: true })}>
                <option value="">Select branch…</option>
                {branches?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Link to Invoice</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("invoiceId")}>
                <option value="">— none —</option>
                {(invoices as any[])?.map((inv: any) => <option key={inv.id} value={inv.id}>{inv.invoiceNo} (KSh {fmt(inv.balance)})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Amount (KSh) *</label>
              <input type="number" min="0.01" step="any" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("amount", { required: true })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Cheque Date *</label>
              <input type="date" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("chequeDate", { required: true })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Bank</label>
              <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" placeholder="e.g. KCB, Equity" {...register("bank")} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Cheque No.</label>
              <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("chequeNo")} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Notes</label>
              <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("notes")} />
            </div>
            {create.isError && <p className="col-span-2 text-red-500 text-sm">{(create.error as any)?.response?.data?.error ?? "Error saving"}</p>}
            <div className="col-span-2 flex justify-end gap-3">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button type="submit" disabled={create.isPending} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50">{create.isPending ? "Saving…" : "Register"}</button>
            </div>
          </form>
        </div>
      )}

      {isLoading ? <p className="text-gray-400 text-sm">Loading…</p> : (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Ref</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Customer</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Cheque Date</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Bank / No.</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Amount</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Invoice</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {!cheques?.length && (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">No PD cheques recorded</td></tr>
              )}
              {cheques?.map(c => (
                <tr key={c.id} className={`border-b border-gray-50 ${isDue(c) ? "bg-amber-50" : "hover:bg-gray-50"}`}>
                  <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{c.chequeRef}</td>
                  <td className="px-4 py-3 text-gray-700">{c.customer.name}</td>
                  <td className="px-4 py-3">
                    <span className={isDue(c) ? "text-amber-700 font-semibold flex items-center gap-1" : "text-gray-600"}>
                      {isDue(c) && <Clock size={12} />}{fmtDate(c.chequeDate)}
                      {isDue(c) && <span className="text-xs text-amber-500 ml-1">DUE</span>}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{[c.bank, c.chequeNo].filter(Boolean).join(" / ") || "—"}</td>
                  <td className="px-4 py-3 text-right font-semibold text-gray-800">KSh {fmt(c.amount)}</td>
                  <td className="px-4 py-3 text-xs text-gray-500">{c.invoice?.invoiceNo ?? "—"}</td>
                  <td className="px-4 py-3">{statusBadge(c.status)}</td>
                  <td className="px-4 py-3">
                    {c.status === "PENDING" && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => { if (confirm(`Approve PD cheque ${c.chequeRef} for KSh ${fmt(c.amount)}? This will create a payment record.`)) approve.mutate(c.id); }}
                          className="text-xs px-2 py-1 rounded bg-green-100 text-green-700 hover:bg-green-200 flex items-center gap-1"
                        ><CheckCircle size={11} /> Approve</button>
                        <button
                          onClick={() => { if (confirm("Mark as bounced?")) updateStatus.mutate({ id: c.id, status: "BOUNCED" }); }}
                          className="text-xs px-2 py-1 rounded bg-red-100 text-red-700 hover:bg-red-200 flex items-center gap-1"
                        ><XCircle size={11} /> Bounce</button>
                        <button
                          onClick={() => { if (confirm("Cancel this cheque?")) updateStatus.mutate({ id: c.id, status: "CANCELLED" }); }}
                          className="text-xs px-2 py-1 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"
                        >Cancel</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Payments on Account Tab ─────────────────────────────────────────────────

interface PaymentOnAccount {
  id: string; refNo: string; amount: number; remaining: number;
  method: string; date: string; mpesaRef?: string; notes?: string; status: string;
  customer: Customer;
  applications?: { invoiceId: string; amount: number; invoice?: { invoiceNo: string } }[];
}

function PaymentsOnAccountTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [applyTarget, setApplyTarget] = useState<PaymentOnAccount | null>(null);
  const { register, handleSubmit, reset, watch } = useForm({
    defaultValues: { customerId: "", branchId: "", amount: "", method: "CASH", date: "", mpesaRef: "", notes: "" }
  });
  const { register: regApply, handleSubmit: handleApply, reset: resetApply } = useForm({
    defaultValues: { invoiceId: "", amount: "" }
  });
  const { data: branches } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data), staleTime: 60000 });
  const { data: customers } = useQuery<Customer[]>({
    queryKey: ["customers"],
    queryFn: () => api.get("/business-partners?type=CUSTOMER").then(r => r.data),
    staleTime: 60000,
  });
  const selectedCustomerId = applyTarget?.customer?.id ?? "";
  const { data: invoices } = useQuery({
    queryKey: ["open-invoices", selectedCustomerId],
    queryFn: () => api.get(`/sales?customerId=${selectedCustomerId}&paymentStatus=UNPAID,PARTIAL&limit=50`).then(r => r.data?.items ?? r.data),
    enabled: !!selectedCustomerId,
  });
  const { data: poas, isLoading } = useQuery<PaymentOnAccount[]>({
    queryKey: ["payments-on-account"],
    queryFn: () => api.get("/payments-on-account").then(r => r.data),
    refetchInterval: 30000,
  });

  const create = useMutation({
    mutationFn: (body: any) => api.post("/payments-on-account", { ...body, amount: parseFloat(body.amount) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["payments-on-account"] }); reset(); setShowForm(false); },
  });
  const apply = useMutation({
    mutationFn: ({ id, ...body }: any) => api.post(`/payments-on-account/${id}/apply`, { ...body, amount: parseFloat(body.amount) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["payments-on-account"] }); resetApply(); setApplyTarget(null); },
  });

  const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });
  const fmtDate = (s: string) => new Date(s).toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" });

  const statusBadge = (s: string) => {
    const cls = s === "AVAILABLE" ? "bg-green-100 text-green-700" : s === "PARTIAL" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-500";
    return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>{s}</span>;
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-800">Payments on Account</h2>
        <button onClick={() => setShowForm(v => !v)} className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={14} /> Register Payment
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-gray-100 rounded-xl p-5 mb-5 shadow-sm">
          <h3 className="font-medium text-gray-700 mb-4">New Payment on Account</h3>
          <form onSubmit={handleSubmit(d => create.mutate(d))} className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Customer *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("customerId", { required: true })}>
                <option value="">Select customer…</option>
                {customers?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Branch *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("branchId", { required: true })}>
                <option value="">Select branch…</option>
                {branches?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Amount (KSh) *</label>
              <input type="number" min="0.01" step="any" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("amount", { required: true })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Payment Method *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("method")}>
                {["CASH", "MPESA", "CARD", "BANK", "CHEQUE"].map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Date</label>
              <input type="date" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("date")} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">M-Pesa Ref / Reference</label>
              <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("mpesaRef")} />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-gray-500 mb-1">Notes</label>
              <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...register("notes")} />
            </div>
            {create.isError && <p className="col-span-2 text-red-500 text-sm">{(create.error as any)?.response?.data?.error ?? "Error saving"}</p>}
            <div className="col-span-2 flex justify-end gap-3">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button type="submit" disabled={create.isPending} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50">{create.isPending ? "Saving…" : "Register"}</button>
            </div>
          </form>
        </div>
      )}

      {/* Apply to invoice dialog */}
      {applyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <div>
                <h2 className="font-semibold text-gray-800">Apply to Invoice</h2>
                <p className="text-xs text-gray-500">{applyTarget.refNo} · Available: KSh {fmt(applyTarget.remaining)}</p>
              </div>
              <button onClick={() => setApplyTarget(null)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
            </div>
            <form onSubmit={handleApply(d => apply.mutate({ id: applyTarget.id, ...d }))} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Invoice *</label>
                <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...regApply("invoiceId", { required: true })}>
                  <option value="">Select invoice…</option>
                  {(invoices as any[])?.map((inv: any) => <option key={inv.id} value={inv.id}>{inv.invoiceNo} — balance KSh {fmt(inv.balance)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Amount to Apply (KSh) *</label>
                <input type="number" min="0.01" step="any" max={applyTarget.remaining} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" {...regApply("amount", { required: true })} defaultValue={applyTarget.remaining.toFixed(2)} />
              </div>
              {apply.isError && <p className="text-red-500 text-sm">{(apply.error as any)?.response?.data?.error ?? "Error"}</p>}
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setApplyTarget(null)} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={apply.isPending} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50">{apply.isPending ? "Applying…" : "Apply"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isLoading ? <p className="text-gray-400 text-sm">Loading…</p> : (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Ref</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Customer</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Method</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Amount</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Remaining</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {!poas?.length && (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">No payments on account recorded</td></tr>
              )}
              {poas?.map(p => (
                <tr key={p.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{p.refNo}</td>
                  <td className="px-4 py-3 text-gray-700">{p.customer.name}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{fmtDate(p.date)}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{p.method}{p.mpesaRef ? ` · ${p.mpesaRef}` : ""}</td>
                  <td className="px-4 py-3 text-right font-medium text-gray-700">KSh {fmt(p.amount)}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${p.remaining > 0 ? "text-teal-700" : "text-gray-400"}`}>KSh {fmt(p.remaining)}</td>
                  <td className="px-4 py-3">{statusBadge(p.status)}</td>
                  <td className="px-4 py-3">
                    {p.remaining > 0 && (
                      <button onClick={() => setApplyTarget(p)} className="text-xs px-2 py-1 rounded bg-teal-100 text-teal-700 hover:bg-teal-200">Apply</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type ActiveTab = "all" | "payments" | "expenses" | "invoices";
type MainTab = "shift" | "pd-cheques" | "poa";

export default function CashierPage() {
  const qc = useQueryClient();
  const user = useAuthStore(s => s.user);
  const isAdmin = user?.role === "ADMIN";

  const [showOpen, setShowOpen] = useState(false);
  const [showClose, setShowClose] = useState(false);
  const [showEntry, setShowEntry] = useState<EntryType | null>(null);
  const [tab, setTab] = useState<ActiveTab>("invoices");
  const [mainTab, setMainTab] = useState<MainTab>("shift");

  const { data: shift, isLoading } = useQuery<CashierShift | null>({
    queryKey: ["cashier-current"],
    queryFn: () => api.get("/cashier/shifts/current").then(r => r.data),
    refetchInterval: 15000,
  });

  const { data: summary } = useQuery<Summary>({
    queryKey: ["cashier-summary", shift?.id],
    queryFn: () => api.get(`/cashier/shifts/${shift!.id}/summary`).then(r => r.data),
    enabled: !!shift?.id,
  });

  const shiftOpen = shift?.status === "OPEN";
  const entries = summary?.entries ?? [];

  const filtered = entries.filter(e => {
    if (tab === "payments") return e.type === "PAYMENT_IN" || e.type === "PAYMENT_OUT";
    if (tab === "expenses") return e.type === "EXPENSE" || e.type === "FLOAT";
    return true;
  });

  if (isLoading) return <div className="p-6 text-gray-400">Loading…</div>;

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Main tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-5 w-fit">
        {([["shift", "Cashier Shift"], ["pd-cheques", "PD Cheques"], ["poa", "Payments on Account"]] as [MainTab, string][]).map(([t, label]) => (
          <button key={t} onClick={() => setMainTab(t)} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${mainTab === t ? "bg-white text-teal-700 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>{label}</button>
        ))}
      </div>

      {mainTab === "pd-cheques" && <PDChequesTab />}
      {mainTab === "poa" && <PaymentsOnAccountTab />}

      {mainTab === "shift" && <>
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Cashier</h1>
          {shift ? (
            <p className="text-sm text-gray-500">
              {shift.branch?.name} · Opened {new Date(shift.openedAt).toLocaleString()}
              <span className={`ml-2 px-1.5 py-0.5 rounded text-xs font-medium ${shiftOpen ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}`}>{shift.status}</span>
            </p>
          ) : (
            <p className="text-sm text-gray-400">No active shift</p>
          )}
        </div>
        <div className="flex gap-3">
          {!shiftOpen ? (
            <button onClick={() => setShowOpen(true)} className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
              <LogIn size={15} /> Open Shift
            </button>
          ) : (
            <>
              <button onClick={() => setShowEntry("PAYMENT_IN")} className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-3 py-2 rounded-lg text-sm font-medium">
                <Plus size={14} /> Add Entry
              </button>
              <button onClick={() => setShowClose(true)} className="flex items-center gap-2 border border-red-300 text-red-600 hover:bg-red-50 px-4 py-2 rounded-lg text-sm font-medium">
                <LogOut size={15} /> Close Shift
              </button>
            </>
          )}
        </div>
      </div>

      {/* No shift prompt */}
      {!shift && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 flex items-center gap-4 mb-6">
          <AlertCircle size={24} className="text-amber-500 flex-shrink-0" />
          <div>
            <p className="font-medium text-amber-800">No active shift</p>
            <p className="text-sm text-amber-600 mt-0.5">Open a shift to start recording payments and expenses.</p>
          </div>
          <button onClick={() => setShowOpen(true)} className="ml-auto bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-lg text-sm font-medium">Open Shift</button>
        </div>
      )}

      {/* Summary cards */}
      {summary && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-3">
            <SummaryCard label="Opening Balance" amount={summary.openingBalance} color="bg-gray-100" icon={<TrendingUp size={18} className="text-gray-500" />} />
            <SummaryCard label="Money In" amount={summary.payIn} color="bg-green-100" icon={<TrendingUp size={18} className="text-green-600" />} />
            <SummaryCard label="Money Out" amount={summary.payOut + summary.expenses} color="bg-red-100" icon={<TrendingDown size={18} className="text-red-600" />} />
            <SummaryCard label="Cash Balance" amount={summary.net} color={summary.net >= 0 ? "bg-teal-100" : "bg-orange-100"} icon={<TrendingUp size={18} className={summary.net >= 0 ? "text-teal-600" : "text-orange-600"} />} />
          </div>
          {summary.posTotal > 0 && (
            <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 mb-6 flex flex-wrap gap-6 text-sm">
              <span className="text-gray-400 text-xs font-medium self-center">POS Sales This Shift:</span>
              {Object.entries(summary.posByMethod).map(([method, amt]) => (
                <span key={method} className="flex items-center gap-1.5">
                  <span className="font-medium text-gray-700">{method}</span>
                  <span className="text-gray-500">KSh {amt.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
                </span>
              ))}
              <span className="ml-auto font-semibold text-teal-700">Total: KSh {summary.posTotal.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
            </div>
          )}
          {summary.posTotal === 0 && <div className="mb-6" />}
        </>
      )}

      {/* Tabs */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="flex items-center justify-between border-b border-gray-100 px-4">
          <div className="flex gap-1 py-2">
            {([
              { key: "invoices", label: "Open Invoices" },
              { key: "all", label: "All Entries" },
              { key: "payments", label: "Payments" },
              { key: "expenses", label: "Expenses" },
            ] as const).map(t => (
              <button key={t.key} onClick={() => setTab(t.key)} className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${tab === t.key ? "bg-teal-50 text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>{t.label}</button>
            ))}
          </div>
          {shiftOpen && tab !== "invoices" && (
            <div className="flex gap-2">
              <button onClick={() => setShowEntry("PAYMENT_IN")} className="flex items-center gap-1 text-green-600 hover:text-green-800 text-xs font-medium"><Plus size={12} /> Payment In</button>
              <button onClick={() => setShowEntry("PAYMENT_OUT")} className="flex items-center gap-1 text-orange-600 hover:text-orange-800 text-xs font-medium"><Plus size={12} /> Payment Out</button>
              <button onClick={() => setShowEntry("EXPENSE")} className="flex items-center gap-1 text-red-600 hover:text-red-800 text-xs font-medium"><Plus size={12} /> Expense</button>
            </div>
          )}
        </div>

        <div className="p-4">
          {tab === "invoices" ? (
            <OpenInvoicesPanel isAdmin={isAdmin} />
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm">No entries yet</div>
          ) : (
            filtered.map(e => <EntryRow key={e.id} entry={e} shiftOpen={shiftOpen} />)
          )}
        </div>
      </div>

      {showOpen && <OpenShiftDialog onClose={() => setShowOpen(false)} />}
      {showClose && shift && <CloseShiftDialog shift={shift} onClose={() => setShowClose(false)} />}
      {showEntry && shift && <EntryDialog shiftId={shift.id} defaultType={showEntry} onClose={() => setShowEntry(null)} />}
      </>}
    </div>
  );
}
