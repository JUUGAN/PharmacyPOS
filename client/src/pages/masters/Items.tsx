import { useState, useEffect } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Edit2, Package, AlertCircle, Trash2,
  Tag, Boxes, Receipt, Users, ArrowLeftRight, Star, X, Check,
  BarChart3, TrendingUp, TrendingDown, Warehouse, ChevronLeft, ChevronRight,
} from "lucide-react";
import {
  Button, Input, Field, Select, Dialog, Table, TableHeader, TableBody,
  TableRow, TableHead, TableCell, Badge, EmptyState, Spinner, useToast,
} from "@/components/ui";
import api from "@/lib/api";
import { DatePicker } from "@/components/ui/DatePicker";
import type { Item, ItemCategory, UOM, TaxGroup } from "@/lib/api";
import { useForm, useFieldArray } from "react-hook-form";
import { fmt } from "@/lib/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

interface ItemGroup { id: string; code: string; name: string; categoryId?: string; category?: ItemCategory; isActive: boolean; }
interface Pricelist { id: string; code: string; name: string; description?: string; isDefault: boolean; currency: string; }
interface PricelistEntry { id: string; pricelistId: string; itemId: string; uomId: string; unitPrice: number; uom: UOM; pricelist?: Pricelist; }
interface ItemSupplier { id: string; businessPartnerId: string; businessPartner: { id: string; name: string; code: string }; isPreferred: boolean; supplierCode?: string; leadTimeDays?: number; lastCost?: number; notes?: string; }
interface UomConversion { id: string; fromUomId: string; toUomId: string; factor: number; itemId?: string; fromUom: UOM; toUom: UOM; }
interface UomGroupLine { id: string; uomGroupId: string; uomId: string; factor: number; uom: UOM; }
interface UomGroup { id: string; code: string; name: string; baseUomId: string; baseUom: UOM; lines: UomGroupLine[]; isActive: boolean; }
interface BusinessPartner { id: string; code: string; name: string; }

// ─── Stock Audit Modal ───────────────────────────────────────────────────────

const MOVE_TYPE_LABEL: Record<string, { label: string; color: string }> = {
  GRN:            { label: "GRN",        color: "bg-emerald-100 text-emerald-700" },
  PURCHASE:       { label: "Purchase",   color: "bg-emerald-100 text-emerald-700" },
  RECEIPT:        { label: "Receipt",    color: "bg-teal-100 text-teal-700" },
  SALE:           { label: "Sale",       color: "bg-blue-100 text-blue-700" },
  RETURN:         { label: "Return",     color: "bg-orange-100 text-orange-700" },
  ISSUE:          { label: "Issue",      color: "bg-red-100 text-red-700" },
  ADJUSTMENT:     { label: "Adjustment", color: "bg-amber-100 text-amber-700" },
  COUNT_VARIANCE: { label: "Count",      color: "bg-purple-100 text-purple-700" },
  OPENING:        { label: "Opening",    color: "bg-slate-100 text-slate-700" },
  WRITEOFF:       { label: "Write-off",  color: "bg-red-100 text-red-700" },
  TRANSFER:       { label: "Transfer",   color: "bg-cyan-100 text-cyan-700" },
  VOID:           { label: "Void",       color: "bg-gray-100 text-gray-600" },
};

function refDocUrl(ref: string): string | null {
  if (ref.startsWith("SINV-") || ref.startsWith("APCM-")) return `/purchasing/supplier-invoices?open=${ref}`;
  if (ref.startsWith("INV-") || ref.startsWith("CM-")) return `/sales/invoices?open=${ref}`;
  if (ref.startsWith("GRN-")) return `/inventory/grn?open=${ref}`;
  if (ref.startsWith("PO-")) return `/purchasing/purchase-orders?open=${ref}`;
  if (ref.startsWith("ADJ-")) return `/inventory/adjustments?open=${ref}`;
  if (ref.startsWith("QT-")) return `/sales/quotations?open=${ref}`;
  if (ref.startsWith("RCP-")) return `/inventory/goods-receipt?open=${ref}`;
  if (ref.startsWith("ISS-")) return `/inventory/goods-issue?open=${ref}`;
  return null;
}

function StockAuditModal({ item, onClose }: { item: { id: string; code: string; name: string; uom?: { code: string } }; onClose: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [page, setPage] = useState(1);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const PAGE_SIZE = 30;

  const { data: stockData } = useQuery({
    queryKey: ["item-stock", item.id],
    queryFn: () => api.get(`/items/${item.id}/stock`).then(r => r.data as { total: number; batches: any[] }),
  });

  const { data: movData, isLoading } = useQuery({
    queryKey: ["item-movements", item.id, page, dateFrom, dateTo],
    queryFn: () => api.get(`/items/${item.id}/movements`, {
      params: { page, limit: PAGE_SIZE, dateFrom: dateFrom || undefined, dateTo: dateTo || undefined },
    }).then(r => r.data as { data: any[]; total: number; page: number }),
  });

  const totalPages = Math.ceil((movData?.total ?? 0) / PAGE_SIZE);

  return (
    <Dialog open onClose={onClose} title={`Stock Audit — ${item.code} · ${item.name}`} className="w-full max-w-4xl">
      <div className="space-y-4">
        <div className="flex justify-end -mt-2">
          <button onClick={() => { onClose(); navigate(`/reports/stock-ledger?item=${item.id}`); }} className="text-xs text-teal-600 hover:text-teal-700 font-medium underline-offset-2 hover:underline">
            Open in Item Ledger →
          </button>
        </div>
        {/* Stock summary */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3">
            <div className="text-xs text-emerald-600 font-medium mb-1">Total Stock on Hand</div>
            <div className="text-2xl font-bold text-emerald-700">{stockData?.total?.toLocaleString() ?? "—"}</div>
            <div className="text-xs text-emerald-600">{item.uom?.code ?? "units"}</div>
          </div>
          <div className="col-span-2 rounded-lg border bg-muted/20 px-4 py-3">
            <div className="text-xs text-muted-foreground font-medium mb-2">By Batch / Warehouse</div>
            <div className="space-y-1 max-h-24 overflow-y-auto">
              {!stockData?.batches?.length && <div className="text-xs text-muted-foreground">No stock batches found</div>}
              {stockData?.batches?.map((b: any) => (
                <div key={b.id} className="flex items-center justify-between text-xs">
                  <span className="font-mono">{b.batchNo}</span>
                  <span className="text-muted-foreground">{b.warehouse?.name}</span>
                  {b.expiryDate && <span className={`${new Date(b.expiryDate) < new Date() ? "text-red-600 font-medium" : "text-muted-foreground"}`}>exp {b.expiryDate.slice(0, 10)}</span>}
                  <span className="font-semibold">{b.quantity.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex gap-3 items-end">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">From</span>
            <DatePicker value={dateFrom} onChange={v => { setDateFrom(v); setPage(1); }} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">To</span>
            <DatePicker value={dateTo} onChange={v => { setDateTo(v); setPage(1); }} />
          </div>
          {(dateFrom || dateTo) && (
            <button onClick={() => { setDateFrom(""); setDateTo(""); setPage(1); }} className="text-xs text-muted-foreground hover:text-foreground h-9 px-2 border rounded-md">Clear</button>
          )}
          <div className="ml-auto text-xs text-muted-foreground self-end pb-2">{movData?.total ?? 0} movements</div>
        </div>

        {/* Movements table */}
        <div className="rounded-xl border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead>Warehouse</TableHead>
                <TableHead className="text-right text-emerald-600">In</TableHead>
                <TableHead className="text-right text-red-500">Out</TableHead>
                <TableHead className="text-right font-semibold">Balance</TableHead>
                <TableHead>By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={9}><div className="py-6 text-center text-muted-foreground text-sm">Loading…</div></TableCell></TableRow>}
              {!isLoading && !movData?.data?.length && (
                <TableRow><TableCell colSpan={9}><EmptyState title="No movements" icon={BarChart3} description="Stock movements will appear here after GRN, sales, or adjustments" /></TableCell></TableRow>
              )}
              {movData?.data?.map((m: any) => {
                const cfg = MOVE_TYPE_LABEL[m.type] ?? { label: m.type, color: "bg-muted text-muted-foreground" };
                return (
                  <TableRow key={m.id}>
                    <TableCell className="text-xs font-mono whitespace-nowrap">{new Date(m.date).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</TableCell>
                    <TableCell><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.color}`}>{cfg.label}</span></TableCell>
                    <TableCell className="text-xs font-mono">
                      {m.reference
                        ? (() => { const url = refDocUrl(m.reference); return url
                            ? <button onClick={() => { onClose(); navigate(url, { state: { returnTo: `/reports/stock-ledger?item=${item.id}`, returnLabel: "Stock Ledger" } }); }} className="text-teal-700 hover:underline font-semibold">{m.reference}</button>
                            : <span>{m.reference}</span>; })()
                        : "—"}
                    </TableCell>
                    <TableCell className="text-xs font-mono">{m.batchNo ?? "—"}</TableCell>
                    <TableCell className="text-xs">{m.warehouse?.name ?? "—"}</TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {m.quantity > 0 ? <span className="text-emerald-600 font-medium">+{m.quantity.toLocaleString()}</span> : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {m.quantity < 0 ? <span className="text-red-500 font-medium">{Math.abs(m.quantity).toLocaleString()}</span> : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold">{m.balance.toLocaleString()}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{m.user?.name ?? "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}
              className="flex items-center gap-1 text-sm px-3 py-1.5 border rounded-md disabled:opacity-40 hover:bg-muted">
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <span className="text-xs text-muted-foreground">Page {page} of {totalPages}</span>
            <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}
              className="flex items-center gap-1 text-sm px-3 py-1.5 border rounded-md disabled:opacity-40 hover:bg-muted">
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

// ─── Top-level tab bar ───────────────────────────────────────────────────────

const MASTER_TABS = [
  { id: "items", label: "Items", icon: Package },
  { id: "categories", label: "Categories", icon: Tag },
  { id: "groups", label: "Item Groups", icon: Boxes },
  { id: "taxcodes", label: "Tax Codes", icon: Receipt },
  { id: "pricelists", label: "Pricelists", icon: Star },
  { id: "uom", label: "UoM & Packaging", icon: ArrowLeftRight },
];

// ─── Item form with internal tabs ────────────────────────────────────────────

function ItemFormDialog({ item, cats, uoms, taxes, groups, uomGroups, pricelists, suppliers: allSuppliers, onClose }: {
  item?: Item & { pricelistEntries?: PricelistEntry[]; suppliers?: ItemSupplier[]; uomConversions?: UomConversion[] };
  cats: ItemCategory[]; uoms: UOM[]; taxes: TaxGroup[];
  groups: ItemGroup[]; uomGroups: UomGroup[]; pricelists: Pricelist[]; suppliers: BusinessPartner[];
  onClose: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"general" | "pricing" | "packaging" | "suppliers">("general");

  const { register, handleSubmit, formState: { errors, isSubmitting }, watch, setValue } = useForm<any>({
    defaultValues: item ?? {
      sellingPrice: 0, wholesalePrice: 0, insurancePrice: 0,
      reorderLevel: 10, purchaseUomQty: 1, isControlled: false, requirePrescription: false,
      isInventoryItem: true, isSalesItem: true, isPurchaseItem: true, isBatchManaged: true,
    },
  });
  const watchedCatId = watch("categoryId");

  // Auto-generate item code for new items
  useEffect(() => {
    if (!item) {
      api.get("/items/next-code").then(r => setValue("code", r.data.code)).catch(() => {});
    }
  }, [item, setValue]);

  const mutation = useMutation({
    mutationFn: (data: any) => item ? api.put(`/items/${item.id}`, data) : api.post("/items", data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["items"] }); toast(item ? "Item updated" : "Item created", "success"); onClose(); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  // Pricing state: { pricelistId → { uomId → price } }
  const [pricing, setPricing] = useState<Record<string, Record<string, number>>>(() => {
    const map: Record<string, Record<string, number>> = {};
    item?.pricelistEntries?.forEach(e => {
      if (!map[e.pricelistId]) map[e.pricelistId] = {};
      map[e.pricelistId][e.uomId] = e.unitPrice;
    });
    return map;
  });

  const savePricing = async (itemId: string) => {
    for (const [plId, uomPrices] of Object.entries(pricing)) {
      const rows = Object.entries(uomPrices).map(([uomId, unitPrice]) => ({ uomId, unitPrice })).filter(r => r.unitPrice > 0);
      if (rows.length) await api.put(`/items/meta/pricelists/${plId}/entries/item/${itemId}`, rows);
    }
  };

  // Suppliers
  const [itemSuppliers, setItemSuppliers] = useState<ItemSupplier[]>(item?.suppliers ?? []);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [newSupplier, setNewSupplier] = useState({ businessPartnerId: "", isPreferred: false, supplierCode: "", leadTimeDays: 0, lastCost: 0 });

  const addSupplier = async () => {
    if (!item?.id || !newSupplier.businessPartnerId) return;
    try {
      const r = await api.post(`/items/${item.id}/suppliers`, newSupplier);
      setItemSuppliers(prev => [...prev.filter(s => s.businessPartnerId !== newSupplier.businessPartnerId), r.data]);
      setAddingSupplier(false);
      setNewSupplier({ businessPartnerId: "", isPreferred: false, supplierCode: "", leadTimeDays: 0, lastCost: 0 });
    } catch (e: any) { toast(e.message, "error"); }
  };

  const removeSupplier = async (s: ItemSupplier) => {
    if (!item?.id) return;
    await api.delete(`/items/${item.id}/suppliers/${s.id}`);
    setItemSuppliers(prev => prev.filter(x => x.id !== s.id));
  };

  // Packaging / UoM conversions
  const [convs, setConvs] = useState<UomConversion[]>(item?.uomConversions ?? []);
  const [addingConv, setAddingConv] = useState(false);
  const [newConv, setNewConv] = useState({ fromUomId: "", toUomId: "", factor: 1 });

  const addConv = async () => {
    if (!item?.id || !newConv.fromUomId || !newConv.toUomId) return;
    try {
      const r = await api.post("/items/meta/uom-conversions", { ...newConv, itemId: item.id });
      setConvs(prev => [...prev, r.data]);
      setAddingConv(false);
      setNewConv({ fromUomId: "", toUomId: "", factor: 1 });
    } catch (e: any) { toast(e.message, "error"); }
  };

  const removeConv = async (id: string) => {
    await api.delete(`/items/meta/uom-conversions/${id}`);
    setConvs(prev => prev.filter(c => c.id !== id));
  };

  const filteredGroups = groups.filter(g => !watchedCatId || g.categoryId === watchedCatId);

  const handleSave = handleSubmit(async (data) => {
    try {
      const result = item
        ? await api.put(`/items/${item.id}`, data).then(r => r.data)
        : await api.post("/items", data).then(r => r.data);
      await savePricing(result.id);
      qc.invalidateQueries({ queryKey: ["items"] });
      toast(item ? "Item updated" : "Item created", "success");
      onClose();
    } catch (e: any) {
      toast(e.message, "error");
    }
  });

  const FORM_TABS = [
    { id: "general", label: "General" },
    { id: "pricing", label: "Pricelists" },
    { id: "packaging", label: "Packaging" },
    { id: "suppliers", label: "Suppliers" },
  ];

  return (
    <div className="space-y-0">
      {/* Internal tab bar */}
      <div className="flex border-b mb-4 -mx-6 px-6 gap-4">
        {FORM_TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id as any)}
            className={`pb-2 text-sm font-medium border-b-2 transition-colors ${tab === t.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* General tab */}
      {tab === "general" && (
        <form id="item-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Item Code" required error={errors.code?.message as string}>
              <Input {...register("code", { required: "Required" })} placeholder="AMOX500"
                error={!!errors.code}
                readOnly={!!item} className={item ? "bg-gray-100 cursor-not-allowed select-none" : ""} />
            </Field>
            <Field label="Barcode / Scan">
              <Input {...register("barcode")} placeholder="EAN / UPC" />
            </Field>
          </div>
          <Field label="Item Name" required error={errors.name?.message as string}>
            <Input {...register("name", { required: "Required" })} placeholder="Amoxicillin 500mg Capsules" error={!!errors.name} />
          </Field>
          <Field label="Generic Name">
            <Input {...register("genericName")} placeholder="Amoxicillin 500mg" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Category" required error={errors.categoryId?.message as string}>
              <Select {...register("categoryId", { required: "Required" })} error={!!errors.categoryId}>
                <option value="">Select category</option>
                {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Item Group">
              <Select {...register("groupId")}>
                <option value="">No group</option>
                {filteredGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select>
            </Field>
            <Field label="UoM Group">
              <Select {...register("uomGroupId")}>
                <option value="">No UoM group</option>
                {uomGroups.map(g => <option key={g.id} value={g.id}>{g.name} (base: {g.baseUom?.code})</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Sale UOM (Base)" required error={errors.uomId?.message as string}>
              <Select {...register("uomId", { required: "Required" })} error={!!errors.uomId}>
                <option value="">Select UOM</option>
                {uoms.map(u => <option key={u.id} value={u.id}>{u.name} ({u.code})</option>)}
              </Select>
            </Field>
            <Field label="Tax Code">
              <Select {...register("taxGroupId")}>
                <option value="">No Tax</option>
                {taxes.map(t => <option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <Field label="Selling Price (PCS)" required error={errors.sellingPrice?.message as string}>
              <Input {...register("sellingPrice", { required: "Required", valueAsNumber: true, min: 0 })} type="number" step="0.01" error={!!errors.sellingPrice} />
            </Field>
            <Field label="Wholesale Price">
              <Input {...register("wholesalePrice", { valueAsNumber: true })} type="number" step="0.01" />
            </Field>
            <Field label="Insurance Price">
              <Input {...register("insurancePrice", { valueAsNumber: true })} type="number" step="0.01" />
            </Field>
          </div>
          <Field label="Reorder Level">
            <Input {...register("reorderLevel", { valueAsNumber: true })} type="number" min="0" />
          </Field>
          <div className="flex gap-6">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" {...register("requirePrescription")} className="rounded" />
              Requires Prescription (Rx)
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" {...register("isControlled")} className="rounded" />
              Controlled Substance (CD)
            </label>
          </div>
          {/* Item classification */}
          <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Item Classification</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" {...register("isInventoryItem")} className="rounded" />
                Inventory Item <span className="text-xs text-muted-foreground">(stock tracked)</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" {...register("isSalesItem")} className="rounded" />
                Sales Item <span className="text-xs text-muted-foreground">(can be sold)</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" {...register("isPurchaseItem")} className="rounded" />
                Purchase Item <span className="text-xs text-muted-foreground">(can be purchased)</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" {...register("isBatchManaged")} className="rounded" />
                Batch Managed <span className="text-xs text-muted-foreground">(requires batch / lot numbers)</span>
              </label>
            </div>
          </div>
          <Field label="Notes"><Input {...register("notes")} /></Field>
        </form>
      )}

      {/* Pricing tab */}
      {tab === "pricing" && (
        <div className="space-y-4">
          {!item && <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Save the item first (General tab), then set pricelist entries here.</p>}
          {pricelists.map(pl => (
            <div key={pl.id} className="border rounded-lg overflow-hidden">
              <div className="bg-muted/40 px-4 py-2 flex items-center justify-between">
                <div>
                  <span className="font-medium text-sm">{pl.name}</span>
                  {pl.isDefault && <Badge variant="outline" className="ml-2 text-xs">Default</Badge>}
                </div>
                <span className="text-xs text-muted-foreground">{pl.currency}</span>
              </div>
              <div className="divide-y">
                {uoms.map(u => (
                  <div key={u.id} className="flex items-center gap-3 px-4 py-2">
                    <span className="text-sm w-20 text-muted-foreground">{u.code}</span>
                    <span className="text-sm flex-1">{u.name}</span>
                    <Input
                      type="number" step="0.01" min="0" className="w-32 h-8 text-right text-sm"
                      placeholder="0.00"
                      value={pricing[pl.id]?.[u.id] ?? ""}
                      onChange={e => setPricing(prev => ({
                        ...prev,
                        [pl.id]: { ...(prev[pl.id] ?? {}), [u.id]: parseFloat(e.target.value) || 0 },
                      }))}
                    />
                    <span className="text-xs text-muted-foreground w-8">KES</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {!pricelists.length && <EmptyState title="No pricelists" description="Create pricelists in the Pricelists tab first" icon={Star} />}
        </div>
      )}

      {/* Packaging tab */}
      {tab === "packaging" && (
        <div className="space-y-4">
          {!item && <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Save the item first, then add packaging conversions here.</p>}
          <div className="text-sm text-muted-foreground">Define how many base units (PCS) are in each packaging UoM. Example: 1 BOX = 24 PCS.</div>
          <div className="rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From (Packaging)</TableHead>
                  <TableHead className="text-center">=</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead>To (Base)</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {!convs.length && (
                  <TableRow><TableCell colSpan={5}><EmptyState title="No conversions" description="Add packaging conversions below" icon={Boxes} /></TableCell></TableRow>
                )}
                {convs.map(c => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.fromUom?.code}</TableCell>
                    <TableCell className="text-center text-muted-foreground">=</TableCell>
                    <TableCell className="text-right font-mono">{c.factor}</TableCell>
                    <TableCell>{c.toUom?.code}</TableCell>
                    <TableCell>
                      <Button size="icon" variant="ghost" onClick={() => removeConv(c.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
                {addingConv && (
                  <TableRow>
                    <TableCell>
                      <Select className="h-8" value={newConv.fromUomId} onChange={e => setNewConv(p => ({ ...p, fromUomId: e.target.value }))}>
                        <option value="">From UoM</option>
                        {uoms.map(u => <option key={u.id} value={u.id}>{u.code}</option>)}
                      </Select>
                    </TableCell>
                    <TableCell className="text-center">=</TableCell>
                    <TableCell>
                      <Input type="number" min="1" step="1" className="h-8 w-24 text-right" value={newConv.factor}
                        onChange={e => setNewConv(p => ({ ...p, factor: parseFloat(e.target.value) || 1 }))} />
                    </TableCell>
                    <TableCell>
                      <Select className="h-8" value={newConv.toUomId} onChange={e => setNewConv(p => ({ ...p, toUomId: e.target.value }))}>
                        <option value="">To UoM</option>
                        {uoms.map(u => <option key={u.id} value={u.id}>{u.code}</option>)}
                      </Select>
                    </TableCell>
                    <TableCell className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={addConv}><Check className="h-3.5 w-3.5 text-primary" /></Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setAddingConv(false)}><X className="h-3.5 w-3.5" /></Button>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {item && !addingConv && (
            <Button size="sm" variant="outline" onClick={() => setAddingConv(true)}><Plus className="h-3.5 w-3.5" />Add Conversion</Button>
          )}
        </div>
      )}

      {/* Suppliers tab */}
      {tab === "suppliers" && (
        <div className="space-y-4">
          {!item && <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Save the item first, then link preferred suppliers here.</p>}
          <div className="rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Supplier Code</TableHead>
                  <TableHead className="text-right">Lead (days)</TableHead>
                  <TableHead className="text-right">Last Cost</TableHead>
                  <TableHead>Preferred</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {!itemSuppliers.length && (
                  <TableRow><TableCell colSpan={6}><EmptyState title="No suppliers" description="Link suppliers below" icon={Users} /></TableCell></TableRow>
                )}
                {itemSuppliers.map(s => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.businessPartner.name}</TableCell>
                    <TableCell className="font-mono text-xs">{s.supplierCode ?? "—"}</TableCell>
                    <TableCell className="text-right">{s.leadTimeDays ?? "—"}</TableCell>
                    <TableCell className="text-right">{s.lastCost ? `KES ${fmt(s.lastCost)}` : "—"}</TableCell>
                    <TableCell>{s.isPreferred && <Star className="h-4 w-4 text-amber-400 fill-amber-400" />}</TableCell>
                    <TableCell><Button size="icon" variant="ghost" onClick={() => removeSupplier(s)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button></TableCell>
                  </TableRow>
                ))}
                {addingSupplier && (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <div className="grid grid-cols-5 gap-2">
                        <Select className="h-8" value={newSupplier.businessPartnerId} onChange={e => setNewSupplier(p => ({ ...p, businessPartnerId: e.target.value }))}>
                          <option value="">Select supplier</option>
                          {allSuppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </Select>
                        <Input className="h-8" placeholder="Supplier code" value={newSupplier.supplierCode}
                          onChange={e => setNewSupplier(p => ({ ...p, supplierCode: e.target.value }))} />
                        <Input className="h-8" type="number" placeholder="Lead days" value={newSupplier.leadTimeDays || ""}
                          onChange={e => setNewSupplier(p => ({ ...p, leadTimeDays: parseInt(e.target.value) || 0 }))} />
                        <Input className="h-8" type="number" step="0.01" placeholder="Last cost" value={newSupplier.lastCost || ""}
                          onChange={e => setNewSupplier(p => ({ ...p, lastCost: parseFloat(e.target.value) || 0 }))} />
                        <div className="flex gap-1 items-center">
                          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={newSupplier.isPreferred} onChange={e => setNewSupplier(p => ({ ...p, isPreferred: e.target.checked }))} /> Preferred</label>
                          <Button size="icon" variant="ghost" className="h-7 w-7 ml-auto" onClick={addSupplier}><Check className="h-3.5 w-3.5 text-primary" /></Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setAddingSupplier(false)}><X className="h-3.5 w-3.5" /></Button>
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {item && !addingSupplier && (
            <Button size="sm" variant="outline" onClick={() => setAddingSupplier(true)}><Plus className="h-3.5 w-3.5" />Add Supplier</Button>
          )}
        </div>
      )}

      {/* Footer actions */}
      <div className="flex justify-end gap-2 pt-4 border-t mt-4">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type={tab === "general" ? "submit" : "button"} form={tab === "general" ? "item-form" : undefined}
          onClick={tab !== "general" ? () => onClose() : undefined}
          loading={isSubmitting}>
          {tab === "general" ? (item ? "Save Changes" : "Create Item") : "Done"}
        </Button>
      </div>
    </div>
  );
}

// ─── Categories sub-page ──────────────────────────────────────────────────────

function CategoriesTab({ cats }: { cats: ItemCategory[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const { register, handleSubmit, reset } = useForm<any>();

  const create = useMutation({
    mutationFn: (d: any) => api.post("/items/meta/categories", d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["item-categories"] }); toast("Category created", "success"); reset(); setAdding(false); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />New Category</Button>
      </div>
      <div className="rounded-xl border bg-white overflow-hidden">
        <Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Sector</TableHead><TableHead>Groups</TableHead><TableHead>Items</TableHead></TableRow></TableHeader>
          <TableBody>
            {!cats.length && <TableRow><TableCell colSpan={5}><EmptyState title="No categories" icon={Tag} description="Add drug categories" /></TableCell></TableRow>}
            {cats.map(c => (
              <TableRow key={c.id}>
                <TableCell className="font-mono text-xs">{c.code}</TableCell>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{c.sector ?? "—"}</TableCell>
                <TableCell className="text-xs">{(c as any).groups?.length ?? 0}</TableCell>
                <TableCell className="text-xs">{(c as any).items?.length ?? 0}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog open={adding} onClose={() => setAdding(false)} title="New Category">
        <form onSubmit={handleSubmit(d => create.mutate(d))} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" required><Input {...register("code", { required: true })} placeholder="ANTIBIOTIC" /></Field>
            <Field label="Sector"><Input {...register("sector")} placeholder="OTC / Rx / Hospital" /></Field>
          </div>
          <Field label="Name" required><Input {...register("name", { required: true })} placeholder="Antibiotics" /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Create</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

// ─── Item Groups sub-page ─────────────────────────────────────────────────────

function GroupsTab({ groups, cats }: { groups: ItemGroup[]; cats: ItemCategory[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const { register, handleSubmit, reset } = useForm<any>();

  const create = useMutation({
    mutationFn: (d: any) => api.post("/items/meta/item-groups", d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["item-groups"] }); toast("Group created", "success"); reset(); setAdding(false); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />New Group</Button>
      </div>
      <div className="rounded-xl border bg-white overflow-hidden">
        <Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Category</TableHead></TableRow></TableHeader>
          <TableBody>
            {!groups.length && <TableRow><TableCell colSpan={3}><EmptyState title="No groups" icon={Boxes} description="Group items within a category" /></TableCell></TableRow>}
            {groups.map(g => (
              <TableRow key={g.id}>
                <TableCell className="font-mono text-xs">{g.code}</TableCell>
                <TableCell className="font-medium">{g.name}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{g.category?.name ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog open={adding} onClose={() => setAdding(false)} title="New Item Group">
        <form onSubmit={handleSubmit(d => create.mutate(d))} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" required><Input {...register("code", { required: true })} placeholder="PENICILLIN" /></Field>
            <Field label="Category">
              <Select {...register("categoryId")}>
                <option value="">No category</option>
                {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Name" required><Input {...register("name", { required: true })} placeholder="Penicillin-based antibiotics" /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Create</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

// ─── Tax Codes sub-page ───────────────────────────────────────────────────────

function TaxCodesTab({ taxes }: { taxes: TaxGroup[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TaxGroup | null>(null);
  const { register, handleSubmit, reset, setValue } = useForm<any>();

  const save = useMutation({
    mutationFn: (d: any) => editing ? api.put(`/items/meta/tax-groups/${editing.id}`, d) : api.post("/items/meta/tax-groups", d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tax-groups"] }); toast("Saved", "success"); reset(); setAdding(false); setEditing(null); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const openEdit = (t: TaxGroup) => { setEditing(t); setValue("code", t.code); setValue("name", t.name); setValue("rate", t.rate); setAdding(true); };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => { setEditing(null); reset(); setAdding(true); }}><Plus className="h-4 w-4" />New Tax Code</Button>
      </div>
      <div className="rounded-xl border bg-white overflow-hidden">
        <Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Rate %</TableHead><TableHead className="w-12" /></TableRow></TableHeader>
          <TableBody>
            {!taxes.length && <TableRow><TableCell colSpan={4}><EmptyState title="No tax codes" icon={Receipt} description="Create VAT / exempt codes" /></TableCell></TableRow>}
            {taxes.map(t => (
              <TableRow key={t.id}>
                <TableCell className="font-mono text-xs font-bold">{t.code}</TableCell>
                <TableCell className="font-medium">{t.name}</TableCell>
                <TableCell className="text-right tabular-nums">{t.rate}%</TableCell>
                <TableCell><Button size="icon" variant="ghost" onClick={() => openEdit(t)}><Edit2 className="h-3.5 w-3.5" /></Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog open={adding} onClose={() => { setAdding(false); setEditing(null); reset(); }} title={editing ? "Edit Tax Code" : "New Tax Code"}>
        <form onSubmit={handleSubmit(d => save.mutate({ ...d, rate: parseFloat(d.rate) }))} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" required><Input {...register("code", { required: true })} placeholder="VAT16" /></Field>
            <Field label="Rate (%)" required><Input {...register("rate", { required: true })} type="number" step="0.01" placeholder="16" /></Field>
          </div>
          <Field label="Description" required><Input {...register("name", { required: true })} placeholder="VAT 16%" /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => { setAdding(false); setEditing(null); reset(); }}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>{editing ? "Save" : "Create"}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

// ─── Pricelists sub-page ──────────────────────────────────────────────────────

function PricelistsTab({ pricelists }: { pricelists: Pricelist[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Pricelist | null>(null);
  const { register, handleSubmit, reset, setValue } = useForm<any>();

  const save = useMutation({
    mutationFn: (d: any) => editing ? api.put(`/items/meta/pricelists/${editing.id}`, d) : api.post("/items/meta/pricelists", d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["pricelists"] }); toast("Saved", "success"); reset(); setAdding(false); setEditing(null); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const openEdit = (p: Pricelist) => { setEditing(p); setValue("code", p.code); setValue("name", p.name); setValue("description", p.description); setValue("isDefault", p.isDefault); setAdding(true); };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => { setEditing(null); reset(); setAdding(true); }}><Plus className="h-4 w-4" />New Pricelist</Button>
      </div>
      <div className="rounded-xl border bg-white overflow-hidden">
        <Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Description</TableHead><TableHead>Currency</TableHead><TableHead>Default</TableHead><TableHead className="w-12" /></TableRow></TableHeader>
          <TableBody>
            {!pricelists.length && <TableRow><TableCell colSpan={6}><EmptyState title="No pricelists" icon={Star} description="Create retail, wholesale, insurance pricelists" /></TableCell></TableRow>}
            {pricelists.map(p => (
              <TableRow key={p.id}>
                <TableCell className="font-mono text-xs">{p.code}</TableCell>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{p.description ?? "—"}</TableCell>
                <TableCell className="text-xs">{p.currency}</TableCell>
                <TableCell>{p.isDefault && <Badge variant="outline" className="text-xs text-primary border-primary">Default</Badge>}</TableCell>
                <TableCell><Button size="icon" variant="ghost" onClick={() => openEdit(p)}><Edit2 className="h-3.5 w-3.5" /></Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog open={adding} onClose={() => { setAdding(false); setEditing(null); reset(); }} title={editing ? "Edit Pricelist" : "New Pricelist"}>
        <form onSubmit={handleSubmit(d => save.mutate(d))} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" required><Input {...register("code", { required: true })} placeholder="RETAIL" /></Field>
            <Field label="Currency"><Input {...register("currency")} defaultValue="KES" /></Field>
          </div>
          <Field label="Name" required><Input {...register("name", { required: true })} placeholder="Retail Price" /></Field>
          <Field label="Description"><Input {...register("description")} placeholder="Standard retail prices" /></Field>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" {...register("isDefault")} className="rounded" />
            Set as Default Pricelist
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => { setAdding(false); setEditing(null); reset(); }}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>{editing ? "Save" : "Create"}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

// ─── UoM & Packaging sub-page ─────────────────────────────────────────────────

function UoMTab({ uoms }: { uoms: UOM[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [addingUom, setAddingUom] = useState(false);
  const [addingConv, setAddingConv] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<UomGroup | null>(null);
  const [addingLine, setAddingLine] = useState(false);
  const [lineForm, setLineForm] = useState({ uomId: "", qty: 1, relativeToUomId: "" });
  const [editingLine, setEditingLine] = useState<{ id: string; qty: number; relativeToUomId: string } | null>(null);
  const { register: regUom, handleSubmit: submitUom, reset: resetUom } = useForm<any>();
  const { register: regGroup, handleSubmit: submitGroup, reset: resetGroup } = useForm<any>();
  const [convForm, setConvForm] = useState({ fromUomId: "", toUomId: "", factor: 1 });

  const { data: globalConvs = [], refetch: refetchConvs } = useQuery<UomConversion[]>({
    queryKey: ["uom-conversions-global"],
    queryFn: () => api.get("/items/meta/uom-conversions").then(r => r.data),
  });

  const { data: uomGroups = [], refetch: refetchGroups } = useQuery<UomGroup[]>({
    queryKey: ["uom-groups"],
    queryFn: () => api.get("/items/meta/uom-groups").then(r => r.data),
  });

  // keep selectedGroup in sync after refetch
  useEffect(() => {
    if (selectedGroup) {
      const fresh = uomGroups.find(g => g.id === selectedGroup.id);
      if (fresh) setSelectedGroup(fresh);
    }
  }, [uomGroups]);

  const createUom = useMutation({
    mutationFn: (d: any) => api.post("/items/meta/uoms", d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["uoms"] }); toast("UoM created", "success"); resetUom(); setAddingUom(false); },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const createGroup = useMutation({
    mutationFn: (d: any) => api.post("/items/meta/uom-groups", d),
    onSuccess: (res) => {
      refetchGroups();
      setSelectedGroup(res.data);
      toast("Group created", "success");
      resetGroup();
      setAddingGroup(false);
    },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const deleteGroup = async (id: string) => {
    await api.delete(`/items/meta/uom-groups/${id}`);
    if (selectedGroup?.id === id) setSelectedGroup(null);
    refetchGroups();
    toast("Group deleted", "success");
  };

  const sortedLines = selectedGroup ? [...selectedGroup.lines].sort((a, b) => a.factor - b.factor) : [];

  const resolveRelFactor = (relId: string) =>
    (!relId || relId === selectedGroup?.baseUomId) ? 1 : (sortedLines.find(l => l.uomId === relId)?.factor ?? 1);

  const addLine = async () => {
    if (!selectedGroup || !lineForm.uomId) return;
    const factor = lineForm.qty * resolveRelFactor(lineForm.relativeToUomId);
    try {
      await api.post(`/items/meta/uom-groups/${selectedGroup.id}/lines`, { uomId: lineForm.uomId, factor });
      await refetchGroups();
      setAddingLine(false);
      setLineForm({ uomId: "", qty: 1, relativeToUomId: "" });
      toast("Conversion line added", "success");
    } catch (e: any) { toast(e.response?.data?.error || e.message, "error"); }
  };

  const saveLine = async () => {
    if (!selectedGroup || !editingLine) return;
    const factor = editingLine.qty * resolveRelFactor(editingLine.relativeToUomId);
    await api.put(`/items/meta/uom-groups/${selectedGroup.id}/lines/${editingLine.id}`, { factor });
    await refetchGroups();
    setEditingLine(null);
  };

  const deleteLine = async (lineId: string) => {
    if (!selectedGroup) return;
    await api.delete(`/items/meta/uom-groups/${selectedGroup.id}/lines/${lineId}`);
    await refetchGroups();
  };

  const createConv = async () => {
    if (!convForm.fromUomId || !convForm.toUomId) return;
    try {
      await api.post("/items/meta/uom-conversions", convForm);
      await refetchConvs();
      setAddingConv(false);
      setConvForm({ fromUomId: "", toUomId: "", factor: 1 });
      toast("Conversion added", "success");
    } catch (e: any) { toast(e.message, "error"); }
  };

  const deleteConv = async (id: string) => {
    await api.delete(`/items/meta/uom-conversions/${id}`);
    await refetchConvs();
  };

  return (
    <div className="space-y-6">

      {/* ── UoM GROUPS (primary setup) ─────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">UoM Groups</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Group related units sharing a common base (e.g. PCS → STRIP → BOX → CTN). Assign items to a group for automatic conversions.</p>
          </div>
          <Button size="sm" onClick={() => setAddingGroup(true)}><Plus className="h-3.5 w-3.5" />New Group</Button>
        </div>

        <div className="grid grid-cols-5 gap-4">
          {/* Group list */}
          <div className="col-span-2 rounded-xl border bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Base</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {!uomGroups.length && (
                  <TableRow><TableCell colSpan={4}>
                    <EmptyState title="No UoM groups" icon={Boxes} description="Create groups to link units" />
                  </TableCell></TableRow>
                )}
                {uomGroups.map(g => (
                  <TableRow key={g.id}
                    className={`cursor-pointer hover:bg-muted/40 ${selectedGroup?.id === g.id ? "bg-primary/5 border-l-2 border-primary" : ""}`}
                    onClick={() => setSelectedGroup(g)}>
                    <TableCell className="font-mono font-bold text-xs">{g.code}</TableCell>
                    <TableCell className="font-medium">{g.name}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{g.baseUom?.code}</TableCell>
                    <TableCell>
                      <Button size="icon" variant="ghost" onClick={e => { e.stopPropagation(); deleteGroup(g.id); }}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Group detail panel */}
          <div className="col-span-3">
            {!selectedGroup ? (
              <div className="h-full flex items-center justify-center rounded-xl border border-dashed bg-muted/20 text-muted-foreground text-sm">
                Select a group to view its conversion lines
              </div>
            ) : (
              <div className="rounded-xl border bg-white overflow-hidden">
                <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-sm">{selectedGroup.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">Base unit: <span className="font-mono font-bold">{selectedGroup.baseUom?.code}</span> ({selectedGroup.baseUom?.name})</span>
                  </div>
                  <Button size="sm" onClick={() => setAddingLine(true)}><Plus className="h-3.5 w-3.5" />Add Line</Button>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-32">UoM</TableHead>
                      <TableHead>Conversion</TableHead>
                      <TableHead className="text-right w-36">= {selectedGroup.baseUom?.code} (total)</TableHead>
                      <TableHead className="w-20" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {/* Base row — always first */}
                    <TableRow className="bg-muted/30">
                      <TableCell>
                        <span className="font-mono font-bold text-xs">{selectedGroup.baseUom?.code}</span>
                        {" "}<span className="text-muted-foreground text-xs">({selectedGroup.baseUom?.name})</span>
                        <span className="ml-1.5 inline-block text-[10px] bg-primary/10 text-primary rounded px-1 font-semibold">base</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">1 {selectedGroup.baseUom?.code}</TableCell>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground">1</TableCell>
                      <TableCell />
                    </TableRow>

                    {!sortedLines.length && (
                      <TableRow><TableCell colSpan={4}>
                        <EmptyState title="No conversion lines" icon={ArrowLeftRight} description="e.g. STRIP = 10 PCS, BOX = 10 STRIP, CTN = 12 BOX" />
                      </TableCell></TableRow>
                    )}

                    {sortedLines.map((line, i) => {
                      const prevFactor = i === 0 ? 1 : sortedLines[i - 1].factor;
                      const prevCode = i === 0 ? (selectedGroup.baseUom?.code ?? "") : sortedLines[i - 1].uom.code;
                      const prevUomId = i === 0 ? selectedGroup.baseUomId : sortedLines[i - 1].uomId;
                      const relQty = line.factor / prevFactor;
                      const isEditing = editingLine?.id === line.id;

                      return (
                        <TableRow key={line.id}>
                          <TableCell>
                            <span className="font-mono font-bold text-xs">{line.uom.code}</span>
                            {" "}<span className="text-muted-foreground text-xs">({line.uom.name})</span>
                          </TableCell>
                          <TableCell>
                            {isEditing ? (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs text-muted-foreground">1 {line.uom.code} =</span>
                                <Input type="number" min="0.001" step="any" className="w-20 h-7"
                                  value={editingLine.qty}
                                  onChange={e => setEditingLine(p => p && { ...p, qty: parseFloat(e.target.value) || 1 })} />
                                <Select className="h-7 text-xs w-32"
                                  value={editingLine.relativeToUomId || selectedGroup.baseUomId}
                                  onChange={e => setEditingLine(p => p && { ...p, relativeToUomId: e.target.value })}>
                                  <option value={selectedGroup.baseUomId}>{selectedGroup.baseUom?.code} (base)</option>
                                  {sortedLines.filter(l => l.id !== line.id).map(l => (
                                    <option key={l.uomId} value={l.uomId}>{l.uom.code} ×{l.factor}</option>
                                  ))}
                                </Select>
                              </div>
                            ) : (
                              <span className="text-sm">
                                1 <span className="font-mono font-semibold text-xs">{line.uom.code}</span>
                                {" "}= <span className="font-mono font-bold">{Number.isInteger(relQty) ? relQty : relQty.toFixed(4)}</span>
                                {" "}<span className="font-mono text-xs text-muted-foreground">{prevCode}</span>
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {isEditing ? (
                              <span className="text-xs text-muted-foreground font-mono">
                                = {(editingLine.qty * resolveRelFactor(editingLine.relativeToUomId)).toLocaleString()} {selectedGroup.baseUom?.code}
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-muted-foreground">= {line.factor.toLocaleString()} {selectedGroup.baseUom?.code}</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex gap-1 justify-end">
                              {isEditing ? (
                                <>
                                  <Button size="icon" variant="ghost" onClick={saveLine}><Check className="h-3.5 w-3.5 text-primary" /></Button>
                                  <Button size="icon" variant="ghost" onClick={() => setEditingLine(null)}><X className="h-3.5 w-3.5" /></Button>
                                </>
                              ) : (
                                <>
                                  <Button size="icon" variant="ghost" onClick={() => setEditingLine({ id: line.id, qty: relQty, relativeToUomId: prevUomId })}><Edit2 className="h-3.5 w-3.5" /></Button>
                                  <Button size="icon" variant="ghost" onClick={() => deleteLine(line.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                {/* Add line inline */}
                {addingLine && (
                  <div className="px-4 py-3 border-t bg-muted/20">
                    <div className="flex items-end gap-2 flex-wrap">
                      <span className="text-sm text-muted-foreground pb-[7px]">1</span>
                      <Field label="New UoM" className="w-36">
                        <Select value={lineForm.uomId} onChange={e => setLineForm(p => ({ ...p, uomId: e.target.value }))}>
                          <option value="">Select…</option>
                          {uoms.filter(u => u.id !== selectedGroup.baseUomId && !selectedGroup.lines.some(l => l.uomId === u.id))
                            .map(u => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
                        </Select>
                      </Field>
                      <span className="text-sm text-muted-foreground pb-[7px]">=</span>
                      <Field label="Qty" className="w-24">
                        <Input type="number" min="0.001" step="any" value={lineForm.qty}
                          onChange={e => setLineForm(p => ({ ...p, qty: parseFloat(e.target.value) || 1 }))} />
                      </Field>
                      <span className="text-sm text-muted-foreground pb-[7px]">×</span>
                      <Field label="Relative To" className="w-44">
                        <Select value={lineForm.relativeToUomId || selectedGroup.baseUomId}
                          onChange={e => setLineForm(p => ({ ...p, relativeToUomId: e.target.value }))}>
                          <option value={selectedGroup.baseUomId}>{selectedGroup.baseUom?.code} (base)</option>
                          {sortedLines.map(l => (
                            <option key={l.uomId} value={l.uomId}>{l.uom.code} = {l.factor.toLocaleString()} {selectedGroup.baseUom?.code}</option>
                          ))}
                        </Select>
                      </Field>
                      {lineForm.uomId && (
                        <div className="pb-[7px] flex items-center gap-1 text-xs font-mono">
                          <span className="text-muted-foreground">→</span>
                          <span className="bg-primary/10 text-primary rounded px-2 py-0.5 font-semibold">
                            = {(lineForm.qty * resolveRelFactor(lineForm.relativeToUomId)).toLocaleString()} {selectedGroup.baseUom?.code}
                          </span>
                        </div>
                      )}
                      <div className="flex gap-2 pb-[3px] ml-auto">
                        <Button size="sm" onClick={addLine}><Check className="h-3.5 w-3.5" />Save</Button>
                        <Button size="sm" variant="outline" onClick={() => { setAddingLine(false); setLineForm({ uomId: "", qty: 1, relativeToUomId: "" }); }}>Cancel</Button>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1.5">
                      e.g. 1 BOX = 10 × STRIP (100 PCS total). 1 CTN = 12 × BOX (1,200 PCS total).
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── UoMs + Global Conversions ───────────────────────────── */}
      <div className="grid grid-cols-2 gap-6">
        {/* UoM list */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Units of Measure</h3>
            <Button size="sm" onClick={() => setAddingUom(true)}><Plus className="h-3.5 w-3.5" />New UoM</Button>
          </div>
          <div className="rounded-xl border bg-white overflow-hidden">
            <Table>
              <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead></TableRow></TableHeader>
              <TableBody>
                {uoms.map(u => (
                  <TableRow key={u.id}>
                    <TableCell className="font-mono font-bold text-xs">{u.code}</TableCell>
                    <TableCell>{u.name}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Dialog open={addingUom} onClose={() => { setAddingUom(false); resetUom(); }} title="New Unit of Measure">
            <form onSubmit={submitUom(d => createUom.mutate(d))} className="space-y-3">
              <Field label="Code" required><Input {...regUom("code", { required: true })} placeholder="BOX" /></Field>
              <Field label="Name" required><Input {...regUom("name", { required: true })} placeholder="Box" /></Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => { setAddingUom(false); resetUom(); }}>Cancel</Button>
                <Button type="submit" loading={createUom.isPending}>Create</Button>
              </div>
            </form>
          </Dialog>
        </div>

        {/* Global conversions */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Global Conversions</h3>
            <Button size="sm" onClick={() => setAddingConv(true)}><Plus className="h-3.5 w-3.5" />Add</Button>
          </div>
          <p className="text-xs text-muted-foreground">Item-specific conversions are set in the Item form → Packaging tab.</p>
          <div className="rounded-xl border bg-white overflow-hidden">
            <Table>
              <TableHeader><TableRow><TableHead>From</TableHead><TableHead className="text-center">=</TableHead><TableHead className="text-right">Qty</TableHead><TableHead>To</TableHead><TableHead className="w-10" /></TableRow></TableHeader>
              <TableBody>
                {!globalConvs.length && <TableRow><TableCell colSpan={5}><EmptyState title="No global conversions" icon={ArrowLeftRight} description="e.g. 1 BOX = 24 PCS" /></TableCell></TableRow>}
                {globalConvs.map(c => (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono font-bold text-xs">{c.fromUom?.code}</TableCell>
                    <TableCell className="text-center text-muted-foreground">=</TableCell>
                    <TableCell className="text-right font-mono">{c.factor}</TableCell>
                    <TableCell className="font-mono text-xs">{c.toUom?.code}</TableCell>
                    <TableCell><Button size="icon" variant="ghost" onClick={() => deleteConv(c.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Dialog open={addingConv} onClose={() => setAddingConv(false)} title="Add Global Conversion">
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3 items-end">
                <Field label="From UoM">
                  <Select value={convForm.fromUomId} onChange={e => setConvForm(p => ({ ...p, fromUomId: e.target.value }))}>
                    <option value="">Select</option>
                    {uoms.map(u => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
                  </Select>
                </Field>
                <Field label="Factor">
                  <Input type="number" min="1" step="any" value={convForm.factor}
                    onChange={e => setConvForm(p => ({ ...p, factor: parseFloat(e.target.value) || 1 }))} />
                </Field>
                <Field label="To UoM">
                  <Select value={convForm.toUomId} onChange={e => setConvForm(p => ({ ...p, toUomId: e.target.value }))}>
                    <option value="">Select</option>
                    {uoms.map(u => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
                  </Select>
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">Example: 1 BOX = 24 PCS → From: BOX, Factor: 24, To: PCS</p>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setAddingConv(false)}>Cancel</Button>
                <Button onClick={createConv}>Add Conversion</Button>
              </div>
            </div>
          </Dialog>
        </div>
      </div>

      {/* New Group dialog */}
      <Dialog open={addingGroup} onClose={() => { setAddingGroup(false); resetGroup(); }} title="New UoM Group">
        <form onSubmit={submitGroup(d => createGroup.mutate(d))} className="space-y-3">
          <Field label="Code" required><Input {...regGroup("code", { required: true })} placeholder="TABLET" /></Field>
          <Field label="Name" required><Input {...regGroup("name", { required: true })} placeholder="Tablet Pack" /></Field>
          <Field label="Base UoM" required>
            <Select {...regGroup("baseUomId", { required: true })}>
              <option value="">Select base unit…</option>
              {uoms.map(u => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
            </Select>
          </Field>
          <p className="text-xs text-muted-foreground">The base UoM is what all factors are expressed in. e.g. PCS is the base for STRIP=10, BOX=100, CTN=1200.</p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => { setAddingGroup(false); resetGroup(); }}>Cancel</Button>
            <Button type="submit" loading={createGroup.isPending}>Create Group</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

// ─── Main Items page ──────────────────────────────────────────────────────────

export default function Items() {
  const navigate = useNavigate();
  const [urlParams] = useSearchParams();
  const auditItemId = urlParams.get("audit") ?? "";
  const [masterTab, setMasterTab] = useState("items");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | undefined>();
  const [stockAuditItem, setStockAuditItem] = useState<any | null>(null);
  const [auditAutoOpened, setAuditAutoOpened] = useState(false);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["items", search, catFilter, groupFilter],
    queryFn: () => api.get("/items", { params: { search, categoryId: catFilter || undefined, groupId: groupFilter || undefined } }).then(r => r.data as { data: any[]; total: number }),
    enabled: masterTab === "items",
  });

  const { data: cats = [] } = useQuery<ItemCategory[]>({ queryKey: ["item-categories"], queryFn: () => api.get("/items/meta/categories").then(r => r.data) });
  const { data: uoms = [] } = useQuery<UOM[]>({ queryKey: ["uoms"], queryFn: () => api.get("/items/meta/uoms").then(r => r.data) });
  const { data: taxes = [] } = useQuery<TaxGroup[]>({ queryKey: ["tax-groups"], queryFn: () => api.get("/items/meta/tax-groups").then(r => r.data) });
  const { data: groups = [] } = useQuery<ItemGroup[]>({ queryKey: ["item-groups"], queryFn: () => api.get("/items/meta/item-groups").then(r => r.data) });
  const { data: pricelists = [] } = useQuery<Pricelist[]>({ queryKey: ["pricelists"], queryFn: () => api.get("/items/meta/pricelists").then(r => r.data) });
  const { data: uomGroups = [] } = useQuery<UomGroup[]>({ queryKey: ["uom-groups"], queryFn: () => api.get("/items/meta/uom-groups").then(r => r.data) });
  const { data: supplierBPs = [] } = useQuery<BusinessPartner[]>({
    queryKey: ["suppliers-list"],
    queryFn: () => api.get("/business-partners", { params: { type: "SUPPLIER", limit: 500 } }).then(r => r.data.data),
  });

  useEffect(() => {
    if (!auditItemId || auditAutoOpened || !data?.data?.length) return;
    const match = data.data.find((it: any) => it.id === auditItemId);
    if (match) { setStockAuditItem(match); setAuditAutoOpened(true); }
  }, [auditItemId, data, auditAutoOpened]);

  const openEdit = async (item: any) => {
    const detail = await api.get(`/items/${item.id}`).then(r => r.data);
    setEditing(detail);
    setOpen(true);
  };

  const filteredGroups = catFilter ? groups.filter(g => g.categoryId === catFilter) : groups;

  return (
    <div className="space-y-4">
      {/* Top tab bar */}
      <div className="flex gap-1 border-b pb-0 overflow-x-auto scrollbar-none">
        {MASTER_TABS.map(t => (
          <button key={t.id} onClick={() => setMasterTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${masterTab === t.id ? "border-primary text-primary bg-primary/5" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {/* Items tab */}
      {masterTab === "items" && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Input className="w-64" placeholder="Search name, code, generic, barcode…" value={search} onChange={e => setSearch(e.target.value)} />
            <Select className="w-44" value={catFilter} onChange={e => { setCatFilter(e.target.value); setGroupFilter(""); }}>
              <option value="">All Categories</option>
              {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select className="w-40" value={groupFilter} onChange={e => setGroupFilter(e.target.value)}>
              <option value="">All Groups</option>
              {filteredGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </Select>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-sm text-muted-foreground">{data?.total ?? 0} items</span>
              <Button size="sm" onClick={() => { setEditing(undefined); setOpen(true); }}><Plus className="h-4 w-4" />Add Item</Button>
            </div>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
          ) : (
            <div className="rounded-xl border bg-white overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Generic</TableHead>
                    <TableHead>Category / Group</TableHead><TableHead>UOM</TableHead>
                    <TableHead className="text-right">Sell Price</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                    <TableHead>Flags</TableHead><TableHead className="w-16" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!data?.data?.length && (
                    <TableRow><TableCell colSpan={9}><EmptyState title="No items found" icon={Package} description="Add drugs/products to the catalog" /></TableCell></TableRow>
                  )}
                  {data?.data?.map((item: any) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <button
                          onClick={() => setStockAuditItem(item)}
                          className="font-mono text-xs text-primary hover:underline flex items-center gap-1"
                          title="View stock audit"
                        >
                          {item.code}
                          <BarChart3 className="h-3 w-3 opacity-60" />
                        </button>
                      </TableCell>
                      <TableCell className="font-medium max-w-[160px] truncate">
                        <button onClick={() => navigate(`/reports/stock-ledger?item=${item.id}`)} className="text-left text-teal-700 hover:underline font-medium truncate max-w-full">{item.name}</button>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs max-w-[120px] truncate">{item.genericName ?? "—"}</TableCell>
                      <TableCell className="text-xs">
                        <span>{item.category?.name ?? "—"}</span>
                        {item.group && <span className="text-muted-foreground"> / {item.group.name}</span>}
                      </TableCell>
                      <TableCell className="text-xs font-mono">{item.uom?.code ?? "—"}</TableCell>
                      <TableCell className="text-right font-medium">KES {fmt(item.sellingPrice)}</TableCell>
                      <TableCell className="text-right">
                        {item.isInventoryItem !== false ? (
                          <span className={`font-mono text-sm font-semibold ${(item.stockOnHand ?? 0) <= (item.reorderLevel ?? 0) ? "text-red-600" : "text-emerald-600"}`}>
                            {(item.stockOnHand ?? 0).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">N/A</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1 flex-wrap">
                          {item.requirePrescription && <Badge variant="warning" className="text-xs">Rx</Badge>}
                          {item.isControlled && <Badge variant="destructive" className="text-xs"><AlertCircle className="h-3 w-3 mr-0.5" />CD</Badge>}
                          {item.isBatchManaged === false && <Badge variant="outline" className="text-xs">No-Batch</Badge>}
                          {item.isInventoryItem === false && <Badge variant="outline" className="text-xs text-muted-foreground">Non-Inv</Badge>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Button size="icon" variant="ghost" onClick={() => openEdit(item)}><Edit2 className="h-3.5 w-3.5" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <Dialog open={open} onClose={() => setOpen(false)} title={editing ? `Edit — ${editing.name}` : "New Drug / Item"} className="w-full max-w-3xl">
            <ItemFormDialog
              item={editing} cats={cats} uoms={uoms} taxes={taxes}
              groups={groups} uomGroups={uomGroups} pricelists={pricelists} suppliers={supplierBPs}
              onClose={() => setOpen(false)}
            />
          </Dialog>

          {stockAuditItem && (
            <StockAuditModal item={stockAuditItem} onClose={() => setStockAuditItem(null)} />
          )}
        </>
      )}

      {masterTab === "categories" && <CategoriesTab cats={cats} />}
      {masterTab === "groups" && <GroupsTab groups={groups} cats={cats} />}
      {masterTab === "taxcodes" && <TaxCodesTab taxes={taxes} />}
      {masterTab === "pricelists" && <PricelistsTab pricelists={pricelists} />}
      {masterTab === "uom" && <UoMTab uoms={uoms} />}
    </div>
  );
}
