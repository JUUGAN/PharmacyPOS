import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Edit2, Trash2, Layers, Printer } from "lucide-react";
import api from "../../lib/api";
import { usePrintSettings } from "../../hooks/usePrintSettings";

function fmt(n: number) { return n.toLocaleString("en-KE", { minimumFractionDigits: 2 }); }
function fmtDate(d: string | Date) { return new Date(d).toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" }); }

const CATEGORIES = ["Equipment", "Furniture", "Vehicles", "Buildings & Land", "IT Hardware", "Software", "Other"];
const DEP_METHODS = [
  { value: "STRAIGHT_LINE", label: "Straight Line" },
  { value: "DECLINING_BALANCE", label: "Declining Balance" },
  { value: "NONE", label: "None / Not Depreciated" },
];
const STATUSES = ["ACTIVE", "DISPOSED", "WRITTEN_OFF"];

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-700",
  DISPOSED: "bg-gray-100 text-gray-600",
  WRITTEN_OFF: "bg-red-100 text-red-700",
};

function computeNetBookValue(asset: any): number {
  if (asset.depreciationMethod === "NONE") return asset.purchaseCost;
  const years = (new Date().getTime() - new Date(asset.purchaseDate).getTime()) / (365.25 * 24 * 3600 * 1000);
  const depPerYear = (asset.purchaseCost - asset.salvageValue) / (asset.usefulLifeYears || 1);
  if (asset.depreciationMethod === "STRAIGHT_LINE") {
    return Math.max(asset.salvageValue, asset.purchaseCost - depPerYear * years);
  }
  // Declining balance: approximate
  const rate = 1 - Math.pow(asset.salvageValue / Math.max(1, asset.purchaseCost), 1 / (asset.usefulLifeYears || 5));
  return asset.purchaseCost * Math.pow(1 - rate, years);
}

interface Asset {
  id: string;
  code: string;
  name: string;
  description?: string;
  category: string;
  purchaseDate: string;
  purchaseCost: number;
  usefulLifeYears: number;
  depreciationMethod: string;
  salvageValue: number;
  location?: string;
  serialNo?: string;
  supplier?: string;
  status: string;
  disposalDate?: string;
  disposalValue?: number;
  notes?: string;
}

const EMPTY_FORM: Partial<Asset> = {
  code: "", name: "", category: "Equipment", purchaseDate: new Date().toISOString().slice(0, 10),
  purchaseCost: 0, usefulLifeYears: 5, depreciationMethod: "STRAIGHT_LINE", salvageValue: 0,
  status: "ACTIVE", location: "", serialNo: "", supplier: "", description: "", notes: "",
};

const inp = "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400";
const sel = inp + " bg-white";

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      {children}
    </div>
  );
}

function AssetFormDialog({ asset, onClose }: { asset?: Asset; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Partial<Asset>>({ ...EMPTY_FORM, ...asset, purchaseDate: asset?.purchaseDate ? new Date(asset.purchaseDate).toISOString().slice(0, 10) : EMPTY_FORM.purchaseDate });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const set = (k: keyof Asset, v: any) => setForm(f => ({ ...f, [k]: v }));

  async function handleSave() {
    if (!form.code || !form.name || !form.purchaseDate) { setErr("Code, Name and Purchase Date are required."); return; }
    setSaving(true); setErr("");
    try {
      if (asset) await api.put(`/assets/${asset.id}`, form);
      else await api.post("/assets", form);
      qc.invalidateQueries({ queryKey: ["assets"] });
      onClose();
    } catch (e: any) { setErr(e.response?.data?.error ?? e.message); }
    finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold text-gray-800">{asset ? "Edit Asset" : "Add New Asset"}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>
        <div className="p-6 grid grid-cols-2 gap-4">
          <FieldRow label="Asset Code *"><input className={inp} value={form.code ?? ""} onChange={e => set("code", e.target.value)} placeholder="AST-001" /></FieldRow>
          <FieldRow label="Name *"><input className={inp} value={form.name ?? ""} onChange={e => set("name", e.target.value)} placeholder="Computer Monitor" /></FieldRow>
          <FieldRow label="Category">
            <select className={sel} value={form.category ?? "Equipment"} onChange={e => set("category", e.target.value)}>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </FieldRow>
          <FieldRow label="Status">
            <select className={sel} value={form.status ?? "ACTIVE"} onChange={e => set("status", e.target.value)}>
              {STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </FieldRow>
          <FieldRow label="Purchase Date *"><input type="date" className={inp} value={form.purchaseDate ?? ""} onChange={e => set("purchaseDate", e.target.value)} /></FieldRow>
          <FieldRow label="Purchase Cost (KES)"><input type="number" className={inp} value={form.purchaseCost ?? 0} onChange={e => set("purchaseCost", parseFloat(e.target.value) || 0)} /></FieldRow>
          <FieldRow label="Depreciation Method">
            <select className={sel} value={form.depreciationMethod ?? "STRAIGHT_LINE"} onChange={e => set("depreciationMethod", e.target.value)}>
              {DEP_METHODS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </FieldRow>
          <FieldRow label="Useful Life (Years)"><input type="number" className={inp} value={form.usefulLifeYears ?? 5} onChange={e => set("usefulLifeYears", parseInt(e.target.value) || 5)} /></FieldRow>
          <FieldRow label="Salvage Value (KES)"><input type="number" className={inp} value={form.salvageValue ?? 0} onChange={e => set("salvageValue", parseFloat(e.target.value) || 0)} /></FieldRow>
          <FieldRow label="Serial / Tag No."><input className={inp} value={form.serialNo ?? ""} onChange={e => set("serialNo", e.target.value)} /></FieldRow>
          <FieldRow label="Location"><input className={inp} value={form.location ?? ""} onChange={e => set("location", e.target.value)} /></FieldRow>
          <FieldRow label="Supplier / Vendor"><input className={inp} value={form.supplier ?? ""} onChange={e => set("supplier", e.target.value)} /></FieldRow>
          <div className="col-span-2">
            <FieldRow label="Description"><textarea className={inp} rows={2} value={form.description ?? ""} onChange={e => set("description", e.target.value)} /></FieldRow>
          </div>
          <div className="col-span-2">
            <FieldRow label="Notes"><textarea className={inp} rows={2} value={form.notes ?? ""} onChange={e => set("notes", e.target.value)} /></FieldRow>
          </div>
          {form.status !== "ACTIVE" && (
            <>
              <FieldRow label="Disposal Date"><input type="date" className={inp} value={form.disposalDate ?? ""} onChange={e => set("disposalDate", e.target.value)} /></FieldRow>
              <FieldRow label="Disposal Value (KES)"><input type="number" className={inp} value={form.disposalValue ?? 0} onChange={e => set("disposalValue", parseFloat(e.target.value) || 0)} /></FieldRow>
            </>
          )}
        </div>
        {err && <p className="px-6 pb-2 text-sm text-red-600">{err}</p>}
        <div className="px-6 pb-5 flex gap-3 justify-end">
          <button onClick={onClose} className="px-5 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 disabled:opacity-50">
            {saving ? "Saving…" : asset ? "Update Asset" : "Add Asset"}
          </button>
        </div>
      </div>
    </div>
  );
}

function printAssetRegister(assets: Asset[], ps: any) {
  const fmtK = (n: number) => `KES ${n.toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;
  const totalCost = assets.reduce((s, a) => s + a.purchaseCost, 0);
  const totalNBV = assets.reduce((s, a) => s + computeNetBookValue(a), 0);
  const rows = assets.map((a, i) => `
    <tr style="${i % 2 ? "background:#f8fafc;" : ""}">
      <td style="padding:8px 10px;font-family:monospace;font-size:11px;color:#0CB5A5;">${a.code}</td>
      <td style="padding:8px 10px;font-weight:500;">${a.name}</td>
      <td style="padding:8px 10px;font-size:11px;color:#64748b;">${a.category}</td>
      <td style="padding:8px 10px;font-size:11px;">${fmtDate(a.purchaseDate)}</td>
      <td style="padding:8px 10px;text-align:right;">${fmtK(a.purchaseCost)}</td>
      <td style="padding:8px 10px;text-align:right;color:#16a34a;">${fmtK(computeNetBookValue(a))}</td>
      <td style="padding:8px 10px;font-size:11px;">${a.depreciationMethod.replace("_", " ")}</td>
      <td style="padding:8px 10px;font-size:11px;">${a.location ?? ""}</td>
      <td style="padding:8px 10px;"><span style="padding:2px 8px;border-radius:999px;font-size:10px;background:${a.status === "ACTIVE" ? "#d1fae5" : "#fee2e2"};color:${a.status === "ACTIVE" ? "#065f46" : "#991b1b"};">${a.status}</span></td>
    </tr>
  `).join("");
  const logoHtml = ps.logo ? `<img src="${ps.logo}" alt="" style="max-height:60px;max-width:140px;object-fit:contain;" />` : `<div style="font-size:22px;font-weight:800;color:#1E3A5F;">${(ps.pharmacyName || "MP").slice(0, 2).toUpperCase()}</div>`;
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Asset Register</title>
<style>*{margin:0;padding:0;box-sizing:border-box;}body{font-family:'Segoe UI',Arial,sans-serif;color:#1a1a2e;background:#fff;font-size:12px;}.page{max-width:270mm;margin:0 auto;padding:14mm 18mm 10mm;}table{width:100%;border-collapse:collapse;}@media print{@page{size:A4 landscape;margin:0;}body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}.no-print{display:none;}}</style>
</head><body><div class="page">
<div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:14px;border-bottom:3px solid #0CB5A5;margin-bottom:18px;">
  <div style="display:flex;align-items:center;gap:14px;">${logoHtml}<div><div style="font-size:18px;font-weight:800;color:#1E3A5F;">${ps.pharmacyName || "MediFlow Pharmacy"}</div><div style="font-size:11px;color:#64748b;">${ps.address || ""}</div></div></div>
  <div style="text-align:right;"><div style="font-size:22px;font-weight:800;color:#1E3A5F;">ASSET REGISTER</div><div style="font-size:11px;color:#64748b;margin-top:4px;">As at ${new Date().toLocaleDateString("en-KE")}</div></div>
</div>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:16px;">
  <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center;"><div style="font-size:10px;color:#64748b;text-transform:uppercase;">Total Assets</div><div style="font-size:18px;font-weight:700;color:#1E3A5F;">${assets.length}</div></div>
  <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center;"><div style="font-size:10px;color:#64748b;text-transform:uppercase;">Total Cost</div><div style="font-size:15px;font-weight:700;color:#1E3A5F;">${fmtK(totalCost)}</div></div>
  <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center;"><div style="font-size:10px;color:#64748b;text-transform:uppercase;">Net Book Value</div><div style="font-size:15px;font-weight:700;color:#0CB5A5;">${fmtK(totalNBV)}</div></div>
</div>
<table><thead><tr style="background:#1E3A5F;color:#fff;">
  <th style="padding:9px 10px;text-align:left;font-size:11px;">Code</th><th style="padding:9px 10px;text-align:left;font-size:11px;">Name</th><th style="padding:9px 10px;text-align:left;font-size:11px;">Category</th><th style="padding:9px 10px;text-align:left;font-size:11px;">Purchase Date</th><th style="padding:9px 10px;text-align:right;font-size:11px;">Cost</th><th style="padding:9px 10px;text-align:right;font-size:11px;">Net Book Value</th><th style="padding:9px 10px;text-align:left;font-size:11px;">Depreciation</th><th style="padding:9px 10px;text-align:left;font-size:11px;">Location</th><th style="padding:9px 10px;text-align:left;font-size:11px;">Status</th>
</tr></thead><tbody>${rows}</tbody>
<tfoot><tr style="background:#1E3A5F;color:#fff;font-weight:600;"><td colspan="4" style="padding:9px 10px;">TOTAL</td><td style="padding:9px 10px;text-align:right;">${fmtK(totalCost)}</td><td style="padding:9px 10px;text-align:right;">${fmtK(totalNBV)}</td><td colspan="3"></td></tr></tfoot>
</table>
<div style="margin-top:24px;padding-top:10px;border-top:1px solid #e2e8f0;text-align:center;font-size:10px;color:#94a3b8;">${ps.pharmacyName} · Printed ${new Date().toLocaleDateString("en-KE")}</div>
</div>
<div class="no-print" style="text-align:center;padding:12px;background:#f1f5f9;">
  <button onclick="window.print()" style="background:#0CB5A5;color:white;border:none;padding:9px 22px;border-radius:7px;cursor:pointer;font-size:13px;font-weight:600;">🖨 Print</button>
  <button onclick="window.close()" style="margin-left:12px;background:#e2e8f0;color:#374151;border:none;padding:9px 22px;border-radius:7px;cursor:pointer;font-size:13px;">Close</button>
</div>
</body></html>`;
  const w = window.open("", "_blank", "width=1100,height=760");
  if (!w) { alert("Allow pop-ups to print"); return; }
  w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 450);
}

export default function AssetRegister() {
  const qc = useQueryClient();
  const ps = usePrintSettings();
  const [filterStatus, setFilterStatus] = useState("ACTIVE");
  const [filterCategory, setFilterCategory] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editAsset, setEditAsset] = useState<Asset | undefined>();

  const { data: assets = [], isLoading } = useQuery<Asset[]>({
    queryKey: ["assets", filterStatus, filterCategory],
    queryFn: () => api.get(`/assets?${new URLSearchParams({ ...(filterStatus ? { status: filterStatus } : {}), ...(filterCategory ? { category: filterCategory } : {}) })}`).then(r => r.data),
  });

  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/assets/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assets"] }),
  });

  const totalCost = assets.reduce((s, a) => s + a.purchaseCost, 0);
  const totalNBV = assets.reduce((s, a) => s + computeNetBookValue(a), 0);
  const totalAccumDep = totalCost - totalNBV;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-purple-100 rounded-lg"><Layers size={20} className="text-purple-600" /></div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Asset Register</h1>
            <p className="text-sm text-gray-500">Fixed assets with depreciation tracking</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => printAssetRegister(assets, ps)} className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-200">
            <Printer size={15} /> Print Register
          </button>
          <button onClick={() => { setEditAsset(undefined); setShowForm(true); }} className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700">
            <Plus size={16} /> Add Asset
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-4 gap-4 mb-5">
        {[
          { label: "Total Assets", value: assets.length.toString(), color: "text-gray-800", bg: "bg-gray-50" },
          { label: "Total Cost", value: `KES ${fmt(totalCost)}`, color: "text-blue-700", bg: "bg-blue-50" },
          { label: "Accumulated Depreciation", value: `KES ${fmt(totalAccumDep)}`, color: "text-orange-700", bg: "bg-orange-50" },
          { label: "Net Book Value", value: `KES ${fmt(totalNBV)}`, color: "text-teal-700", bg: "bg-teal-50" },
        ].map(c => (
          <div key={c.label} className={`${c.bg} rounded-xl border border-gray-100 p-4`}>
            <p className="text-xs text-gray-500 mb-1">{c.label}</p>
            <p className={`text-lg font-bold ${c.color}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 p-4 mb-5 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400">
            <option value="">All</option>
            {STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Category</label>
          <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400">
            <option value="">All Categories</option>
            {CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        {isLoading ? (
          <div className="text-center py-16 text-gray-400">Loading assets…</div>
        ) : assets.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <Layers size={40} className="mx-auto mb-3 opacity-30" />
            <p>No assets found. Click Add Asset to get started.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Code</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Name</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Category</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Purchase Date</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Cost</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Accum. Dep.</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Net Book Value</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Location</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {assets.map(asset => {
                const nbv = computeNetBookValue(asset);
                const accum = asset.purchaseCost - nbv;
                return (
                  <tr key={asset.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs text-teal-700 font-semibold">{asset.code}</td>
                    <td className="px-4 py-3 font-medium text-gray-800">
                      {asset.name}
                      {asset.serialNo && <div className="text-xs text-gray-400">S/N: {asset.serialNo}</div>}
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{asset.category}</td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{fmtDate(asset.purchaseDate)}</td>
                    <td className="px-4 py-3 text-right font-medium">{fmt(asset.purchaseCost)}</td>
                    <td className="px-4 py-3 text-right text-orange-600">{fmt(accum)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-teal-700">{fmt(nbv)}</td>
                    <td className="px-4 py-3 text-xs text-gray-500">{asset.location ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[asset.status] ?? "bg-gray-100 text-gray-600"}`}>
                        {asset.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button onClick={() => { setEditAsset(asset); setShowForm(true); }} className="p-1.5 text-gray-400 hover:text-teal-600 rounded">
                          <Edit2 size={13} />
                        </button>
                        <button onClick={() => { if (window.confirm(`Delete ${asset.name}?`)) del.mutate(asset.id); }} className="p-1.5 text-gray-400 hover:text-red-600 rounded">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
              <tr>
                <td colSpan={4} className="px-4 py-3 text-xs text-gray-500 text-right">Totals</td>
                <td className="px-4 py-3 text-right">{fmt(totalCost)}</td>
                <td className="px-4 py-3 text-right text-orange-600">{fmt(totalAccumDep)}</td>
                <td className="px-4 py-3 text-right text-teal-700">{fmt(totalNBV)}</td>
                <td colSpan={3}></td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {showForm && <AssetFormDialog asset={editAsset} onClose={() => setShowForm(false)} />}
    </div>
  );
}
