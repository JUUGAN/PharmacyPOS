import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Truck, Receipt, Download } from "lucide-react";
import { Button, Input, Select, Field, Spinner, Badge } from "@/components/ui";
import api from "@/lib/api";
import { fmt, fmtDate } from "@/lib/utils";

const statusColors: Record<string, any> = {
  DRAFT: "default", SUBMITTED: "warning", PARTIAL: "warning",
  RECEIVED: "success", CANCELLED: "destructive",
  POSTED: "success", UNPAID: "default", PAID: "success",
};

interface Supplier { id: string; name: string; code: string; }
interface Branch { id: string; name: string; }

function StatCard({ icon: Icon, label, count, total, color }: {
  icon: React.ElementType; label: string; count: number; total: number; color: string;
}) {
  return (
    <div className="bg-white rounded-xl border p-4 flex items-start gap-4">
      <div className={`p-2.5 rounded-lg ${color}`}>
        <Icon className="h-5 w-5 text-white" />
      </div>
      <div>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-xl font-bold">{count}</p>
        <p className="text-sm text-muted-foreground">KES {fmt(total)}</p>
      </div>
    </div>
  );
}

export default function PurchasesReport() {
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);

  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo] = useState(today);
  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [tab, setTab] = useState<"invoices" | "grn" | "po">("invoices");

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ["suppliers"],
    queryFn: () => api.get("/business-partners", { params: { type: "SUPPLIER", limit: 500 } }).then(r => r.data.data),
  });
  const { data: branches = [] } = useQuery<Branch[]>({
    queryKey: ["branches"],
    queryFn: () => api.get("/branches").then(r => r.data),
  });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["purchases-report", from, to, supplierId, branchId],
    queryFn: () => api.get("/reports/purchases", { params: { from, to, supplierId: supplierId || undefined, branchId: branchId || undefined } }).then(r => r.data),
  });

  const summary = data?.summary ?? { poCount: 0, poTotal: 0, grnCount: 0, grnTotal: 0, invoiceCount: 0, invoiceTotal: 0 };
  const pos = data?.pos ?? [];
  const grns = data?.grns ?? [];
  const invoices = data?.invoices ?? [];

  function exportCSV() {
    const rows = [["Type", "No.", "Date", "Supplier", "Branch", "Items", "Total", "Status"]];
    pos.forEach((p: any) => {
      const total = p.items.reduce((s: number, i: any) => s + i.quantity * i.unitCost, 0);
      rows.push(["PO", p.poNo, fmtDate(p.date), p.supplier?.name ?? "", p.branch?.name ?? "", p.items.length, total.toFixed(2), p.status]);
    });
    grns.forEach((g: any) => {
      const total = g.items.reduce((s: number, i: any) => s + i.quantity * i.unitCost, 0);
      rows.push(["GRN", g.grnNo, fmtDate(g.date), g.supplier?.name ?? "", g.branch?.name ?? "", g.items.length, total.toFixed(2), g.status]);
    });
    invoices.forEach((i: any) => {
      rows.push(["Invoice", i.invoiceNo, fmtDate(i.date), i.supplier?.name ?? "", i.branch?.name ?? "", i.items.length, (i.total ?? 0).toFixed(2), i.status]);
    });
    const csv = rows.map(r => r.map(c => `"${c}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = "data:text/csv," + encodeURIComponent(csv);
    a.download = `purchases-${from}-to-${to}.csv`;
    a.click();
  }

  return (
    <div className="space-y-5 max-w-7xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Purchases Report</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Purchase orders, GRNs and supplier invoices</p>
        </div>
        <Button variant="outline" onClick={exportCSV} disabled={!data}>
          <Download className="h-4 w-4 mr-2" /> Export CSV
        </Button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border p-4 grid grid-cols-4 gap-4">
        <Field label="From">
          <Input type="date" value={from} onChange={e => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <Input type="date" value={to} onChange={e => setTo(e.target.value)} />
        </Field>
        <Field label="Supplier">
          <Select value={supplierId} onChange={e => setSupplierId(e.target.value)}>
            <option value="">All Suppliers</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Branch">
          <Select value={branchId} onChange={e => setBranchId(e.target.value)}>
            <option value="">All Branches</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-3 gap-4">
            <StatCard icon={FileText} label="Purchase Orders" count={summary.poCount} total={summary.poTotal} color="bg-blue-500" />
            <StatCard icon={Truck} label="Goods Received (GRN)" count={summary.grnCount} total={summary.grnTotal} color="bg-teal-500" />
            <StatCard icon={Receipt} label="Supplier Invoices" count={summary.invoiceCount} total={summary.invoiceTotal} color="bg-violet-500" />
          </div>

          {/* Tab switcher */}
          <div className="bg-white rounded-xl border overflow-hidden">
            <div className="flex border-b">
              {(["invoices", "grn", "po"] as const).map(t => (
                <button key={t} onClick={() => setTab(t)}
                  className={`px-5 py-3 text-sm font-medium transition-colors ${tab === t ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-gray-900"}`}>
                  {t === "invoices" ? `Supplier Invoices (${invoices.length})` : t === "grn" ? `GRNs (${grns.length})` : `Purchase Orders (${pos.length})`}
                </button>
              ))}
            </div>

            {/* Supplier Invoices tab */}
            {tab === "invoices" && (
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b">
                  <tr>{["Invoice No.", "Date", "Due Date", "Supplier", "Branch", "Items", "Subtotal", "VAT", "Total", "Status", "Payment"].map(h =>
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
                  )}</tr>
                </thead>
                <tbody className="divide-y">
                  {invoices.length === 0 && <tr><td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">No invoices in this period</td></tr>}
                  {invoices.map((i: any) => (
                    <tr key={i.id} className="hover:bg-gray-50">
                      <td className="px-4 py-2 font-mono font-medium">{i.invoiceNo}</td>
                      <td className="px-4 py-2">{fmtDate(i.date)}</td>
                      <td className="px-4 py-2">{i.dueDate ? fmtDate(i.dueDate) : "—"}</td>
                      <td className="px-4 py-2 font-medium">{i.supplier?.name}</td>
                      <td className="px-4 py-2 text-muted-foreground">{i.branch?.name}</td>
                      <td className="px-4 py-2">{i.items?.length ?? 0}</td>
                      <td className="px-4 py-2">{fmt(i.subTotal ?? 0)}</td>
                      <td className="px-4 py-2">{fmt(i.taxAmount ?? 0)}</td>
                      <td className="px-4 py-2 font-semibold">{fmt(i.total ?? 0)}</td>
                      <td className="px-4 py-2"><Badge variant={statusColors[i.status] ?? "default"}>{i.status}</Badge></td>
                      <td className="px-4 py-2"><Badge variant={statusColors[i.paymentStatus] ?? "default"}>{i.paymentStatus}</Badge></td>
                    </tr>
                  ))}
                </tbody>
                {invoices.length > 0 && (
                  <tfoot className="bg-gray-50 border-t font-semibold">
                    <tr>
                      <td colSpan={6} className="px-4 py-2 text-right text-xs text-muted-foreground">Totals</td>
                      <td className="px-4 py-2">{fmt(invoices.reduce((s: number, i: any) => s + (i.subTotal ?? 0), 0))}</td>
                      <td className="px-4 py-2">{fmt(invoices.reduce((s: number, i: any) => s + (i.taxAmount ?? 0), 0))}</td>
                      <td className="px-4 py-2">{fmt(invoices.reduce((s: number, i: any) => s + (i.total ?? 0), 0))}</td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                )}
              </table>
            )}

            {/* GRNs tab */}
            {tab === "grn" && (
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b">
                  <tr>{["GRN No.", "Date", "Supplier", "Branch", "Invoice Ref", "Items", "Total Value", "Status"].map(h =>
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
                  )}</tr>
                </thead>
                <tbody className="divide-y">
                  {grns.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No GRNs in this period</td></tr>}
                  {grns.map((g: any) => {
                    const total = g.items.reduce((s: number, i: any) => s + i.quantity * i.unitCost, 0);
                    return (
                      <tr key={g.id} className="hover:bg-gray-50">
                        <td className="px-4 py-2 font-mono font-medium">{g.grnNo}</td>
                        <td className="px-4 py-2">{fmtDate(g.date)}</td>
                        <td className="px-4 py-2 font-medium">{g.supplier?.name}</td>
                        <td className="px-4 py-2 text-muted-foreground">{g.branch?.name}</td>
                        <td className="px-4 py-2 text-muted-foreground">{g.invoiceRef ?? "—"}</td>
                        <td className="px-4 py-2">{g.items?.length ?? 0}</td>
                        <td className="px-4 py-2 font-semibold">{fmt(total)}</td>
                        <td className="px-4 py-2"><Badge variant={statusColors[g.status] ?? "default"}>{g.status}</Badge></td>
                      </tr>
                    );
                  })}
                </tbody>
                {grns.length > 0 && (
                  <tfoot className="bg-gray-50 border-t font-semibold">
                    <tr>
                      <td colSpan={6} className="px-4 py-2 text-right text-xs text-muted-foreground">Total Value</td>
                      <td className="px-4 py-2">{fmt(grns.reduce((s: number, g: any) => s + g.items.reduce((si: number, i: any) => si + i.quantity * i.unitCost, 0), 0))}</td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            )}

            {/* POs tab */}
            {tab === "po" && (
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b">
                  <tr>{["PO No.", "Date", "Expected", "Supplier", "Branch", "Items", "Total Value", "Status"].map(h =>
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
                  )}</tr>
                </thead>
                <tbody className="divide-y">
                  {pos.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No purchase orders in this period</td></tr>}
                  {pos.map((p: any) => {
                    const total = p.items.reduce((s: number, i: any) => s + i.quantity * i.unitCost, 0);
                    return (
                      <tr key={p.id} className="hover:bg-gray-50">
                        <td className="px-4 py-2 font-mono font-medium">{p.poNo}</td>
                        <td className="px-4 py-2">{fmtDate(p.date)}</td>
                        <td className="px-4 py-2">{p.expectedDate ? fmtDate(p.expectedDate) : "—"}</td>
                        <td className="px-4 py-2 font-medium">{p.supplier?.name}</td>
                        <td className="px-4 py-2 text-muted-foreground">{p.branch?.name}</td>
                        <td className="px-4 py-2">{p.items?.length ?? 0}</td>
                        <td className="px-4 py-2 font-semibold">{fmt(total)}</td>
                        <td className="px-4 py-2"><Badge variant={statusColors[p.status] ?? "default"}>{p.status}</Badge></td>
                      </tr>
                    );
                  })}
                </tbody>
                {pos.length > 0 && (
                  <tfoot className="bg-gray-50 border-t font-semibold">
                    <tr>
                      <td colSpan={6} className="px-4 py-2 text-right text-xs text-muted-foreground">Total Value</td>
                      <td className="px-4 py-2">{fmt(pos.reduce((s: number, p: any) => s + p.items.reduce((si: number, i: any) => si + i.quantity * i.unitCost, 0), 0))}</td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
