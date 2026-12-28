import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Package } from "lucide-react";
import api from "@/lib/api";
import { fmt } from "@/lib/utils";

function expiryClass(date: string | null) {
  if (!date) return "";
  const d = new Date(date);
  const now = new Date();
  const days = Math.floor((d.getTime() - now.getTime()) / 86400000);
  if (days < 0) return "text-red-600 font-semibold";
  if (days < 90) return "text-amber-600 font-semibold";
  return "text-gray-600";
}

export default function BatchDetails() {
  const [search, setSearch] = useState("");
  const [expiryBefore, setExpiryBefore] = useState("");
  const [includeEmpty, setIncludeEmpty] = useState(false);

  const { data, isLoading, refetch } = useQuery<{ batches: any[]; count: number }>({
    queryKey: ["batch-details", expiryBefore, includeEmpty],
    queryFn: () => api.get("/reports/batch-details", {
      params: {
        ...(expiryBefore ? { expiryBefore } : {}),
        ...(includeEmpty ? { includeEmpty: "1" } : {}),
      },
    }).then(r => r.data),
  });

  const batches = (data?.batches ?? []).filter(b =>
    !search || b.item.name.toLowerCase().includes(search.toLowerCase()) ||
    b.item.code.toLowerCase().includes(search.toLowerCase()) ||
    (b.batchNo ?? "").toLowerCase().includes(search.toLowerCase())
  );

  function exportCSV() {
    const header = ["Item Code", "Item Name", "Category", "Batch No", "Warehouse", "Qty", "Cost Price", "Value", "Manufacture Date", "Expiry Date", "Received Date"];
    const lines = batches.map(b => [
      b.item.code, b.item.name, b.item.category?.name ?? "", b.batchNo ?? "", b.warehouse?.name ?? "",
      b.quantity, b.costPrice, (b.quantity * b.costPrice).toFixed(2),
      b.manufactureDate ? new Date(b.manufactureDate).toLocaleDateString() : "",
      b.expiryDate ? new Date(b.expiryDate).toLocaleDateString() : "",
      b.createdAt ? new Date(b.createdAt).toLocaleDateString() : "",
    ]);
    const csv = [header, ...lines].map(row => row.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "batch-details.csv"; a.click();
  }

  const totalValue = batches.reduce((s, b) => s + b.quantity * b.costPrice, 0);
  const expiredCount = batches.filter(b => b.expiryDate && new Date(b.expiryDate) < new Date()).length;
  const expiringCount = batches.filter(b => {
    if (!b.expiryDate) return false;
    const d = new Date(b.expiryDate);
    const now = new Date();
    const days = (d.getTime() - now.getTime()) / 86400000;
    return days >= 0 && days < 90;
  }).length;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Batch Details</h1>
          <p className="text-sm text-gray-500 mt-0.5">All stock batches with batch numbers, expiry and cost</p>
        </div>
        {data && (
          <button onClick={exportCSV} className="flex items-center gap-2 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm">
            <Download size={14} /> Export CSV
          </button>
        )}
      </div>

      {data && (
        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-teal-50 border border-teal-100 rounded-xl p-4">
            <p className="text-xs text-teal-600 font-medium">Total Batches</p>
            <p className="text-2xl font-bold text-teal-700 mt-1">{batches.length}</p>
          </div>
          <div className="bg-red-50 border border-red-100 rounded-xl p-4">
            <p className="text-xs text-red-600 font-medium">Expired</p>
            <p className="text-2xl font-bold text-red-700 mt-1">{expiredCount}</p>
          </div>
          <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
            <p className="text-xs text-amber-600 font-medium">Expiring &lt; 90 days</p>
            <p className="text-2xl font-bold text-amber-700 mt-1">{expiringCount}</p>
          </div>
          <div className="bg-violet-50 border border-violet-100 rounded-xl p-4">
            <p className="text-xs text-violet-600 font-medium">Total Value</p>
            <p className="text-2xl font-bold text-violet-700 mt-1">KES {fmt(totalValue)}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <input
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-64 focus:outline-none focus:ring-2 focus:ring-teal-400"
          placeholder="Search item, code, or batch no…"
          value={search} onChange={e => setSearch(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500">Expiry before:</label>
          <input type="date" className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
            value={expiryBefore} onChange={e => setExpiryBefore(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
          <input type="checkbox" checked={includeEmpty} onChange={e => setIncludeEmpty(e.target.checked)} className="rounded" />
          Include empty batches
        </label>
      </div>

      {isLoading && <div className="flex justify-center py-16 text-gray-400">Loading…</div>}

      {!isLoading && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Item</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Batch No</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Warehouse</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Qty</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">UoM</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Cost/Unit</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Batch Value</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Mfg Date</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Expiry Date</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Received</th>
              </tr>
            </thead>
            <tbody>
              {batches.length === 0 && <tr><td colSpan={10} className="text-center py-12 text-gray-400">No batches found</td></tr>}
              {batches.map((b, i) => (
                <tr key={b.id} className={`border-t border-gray-50 hover:bg-teal-50/20 ${i % 2 ? "bg-gray-50/40" : ""}`}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-gray-800 text-xs leading-tight">{b.item.name}</div>
                    <div className="text-gray-400 text-xs">{b.item.code}</div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-teal-700">{b.batchNo ?? "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-500">{b.warehouse?.name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-gray-800">{b.quantity.toLocaleString("en-KE", { maximumFractionDigits: 2 })}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-400">{b.item.uom?.code ?? ""}</td>
                  <td className="px-4 py-2.5 text-right text-gray-600">{fmt(b.costPrice)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-violet-700">{fmt(b.quantity * b.costPrice)}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-500">{b.manufactureDate ? new Date(b.manufactureDate).toLocaleDateString("en-KE") : "—"}</td>
                  <td className={`px-4 py-2.5 text-xs ${expiryClass(b.expiryDate)}`}>{b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("en-KE") : "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-400">{b.createdAt ? new Date(b.createdAt).toLocaleDateString("en-KE") : "—"}</td>
                </tr>
              ))}
            </tbody>
            {batches.length > 0 && (
              <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                <tr>
                  <td colSpan={5} className="px-4 py-3 text-sm font-semibold text-gray-700 text-right">Total ({batches.length} batches)</td>
                  <td></td>
                  <td className="px-4 py-3 text-right font-bold text-violet-700">KES {fmt(totalValue)}</td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
