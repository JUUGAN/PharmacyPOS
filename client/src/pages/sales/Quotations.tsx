import { useState, useEffect, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, useFieldArray } from "react-hook-form";
import { Plus, Search, ChevronDown, X, Trash2, Eye, FileText, CheckCircle, Ban, ArrowRightCircle } from "lucide-react";
import api from "../../lib/api";

// ─── Types ───────────────────────────────────────────────────────────────────

interface UomGroupLine { id: string; uomId: string; uom: { code: string; name: string }; factor: number; }
interface UomGroup { id: string; code: string; name: string; baseUomId: string; baseUom: { code: string; name: string }; lines: UomGroupLine[]; }
interface Item { id: string; code: string; name: string; sellingPrice: number; uomId: string; uom: { id: string; code: string; name: string }; uomGroup?: UomGroup; taxGroup?: { rate: number }; }
interface Customer { id: string; code: string; name: string; }
interface Branch { id: string; code: string; name: string; }

interface QuotLine {
  id?: string;
  itemId: string;
  _item?: Item;
  uomId: string;
  qty: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  uom?: { code: string; name: string };
  item?: { name: string; code: string };
}

interface Quotation {
  id: string;
  quotNo: string;
  status: string;
  customerId?: string;
  customer?: { name: string; code: string };
  branchId: string;
  branch?: { name: string };
  validUntil?: string;
  notes?: string;
  subTotal: number;
  taxAmount: number;
  discount: number;
  total: number;
  invoiceId?: string;
  _count?: { lines: number };
  lines?: QuotLine[];
  createdAt: string;
}

type FormValues = {
  customerId: string;
  branchId: string;
  validUntil: string;
  notes: string;
  lines: Array<{
    itemId: string;
    _item?: Item;
    uomId: string;
    qty: number;
    unitPrice: number;
    discount: number;
    taxRate: number;
  }>;
};

// ─── Status badge ─────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  CONFIRMED: "bg-blue-100 text-blue-700",
  CONVERTED: "bg-green-100 text-green-700",
  CANCELLED: "bg-red-100 text-red-700",
};

function StatusBadge({ status }: { status: string }) {
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[status] ?? "bg-gray-100 text-gray-600"}`}>{status}</span>;
}

// ─── Line row component ───────────────────────────────────────────────────────

function LineRow({ index, control, register, watch, setValue, remove, customers: _c }: any) {
  const item: Item | undefined = watch(`lines.${index}._item`);
  const uomId = watch(`lines.${index}.uomId`);
  const qty = watch(`lines.${index}.qty`) || 1;
  const unitPrice = watch(`lines.${index}.unitPrice`) || 0;
  const discount = watch(`lines.${index}.discount`) || 0;
  const taxRate = watch(`lines.${index}.taxRate`) || 0;

  const [itemSearch, setItemSearch] = useState("");
  const [showItemDrop, setShowItemDrop] = useState(false);

  const { data: itemResults } = useQuery<Item[]>({
    queryKey: ["item-search", itemSearch],
    queryFn: () => api.get(`/items/search?q=${itemSearch}&limit=20`).then(r => r.data),
    enabled: itemSearch.length >= 1,
  });

  // UoM options for the item
  const uomOptions: { id: string; code: string; name: string; factor: number }[] = [];
  if (item) {
    uomOptions.push({ id: item.uom.id, code: item.uom.code, name: item.uom.name, factor: 1 });
    if (item.uomGroup) {
      item.uomGroup.lines.forEach(l => {
        if (l.uomId !== item.uom.id) uomOptions.push({ id: l.uomId, code: l.uom.code, name: l.uom.name, factor: l.factor });
      });
    }
  }

  // Auto price when UoM changes
  useEffect(() => {
    if (!item || !uomId) return;
    const opt = uomOptions.find(o => o.id === uomId);
    if (!opt) return;
    const price = +(item.sellingPrice * opt.factor).toFixed(2);
    setValue(`lines.${index}.unitPrice`, price);
  }, [uomId, item?.id]);

  const gross = qty * unitPrice;
  const discAmt = gross * (discount / 100);
  const taxable = gross - discAmt;
  const tax = taxable * (taxRate / 100);
  const lineTotal = +(taxable + tax).toFixed(2);

  function pickItem(it: Item) {
    setValue(`lines.${index}._item`, it);
    setValue(`lines.${index}.itemId`, it.id);
    setValue(`lines.${index}.uomId`, it.uom.id);
    setValue(`lines.${index}.unitPrice`, it.sellingPrice);
    setValue(`lines.${index}.taxRate`, it.taxGroup?.rate ?? 0);
    setItemSearch(it.name);
    setShowItemDrop(false);
  }

  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50">
      {/* Item */}
      <td className="p-1.5 relative" style={{ minWidth: 220 }}>
        <div className="relative">
          <input
            className="w-full border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400"
            placeholder="Search item…"
            value={itemSearch}
            onChange={e => { setItemSearch(e.target.value); setShowItemDrop(true); }}
            onFocus={() => setShowItemDrop(true)}
          />
          {showItemDrop && itemResults && itemResults.length > 0 && (
            <div className="absolute z-50 mt-1 w-72 bg-white border border-gray-200 rounded shadow-lg max-h-48 overflow-y-auto">
              {itemResults.map(it => (
                <div key={it.id} className="px-3 py-2 hover:bg-teal-50 cursor-pointer text-sm" onMouseDown={() => pickItem(it)}>
                  <span className="font-medium">{it.name}</span>
                  <span className="ml-2 text-gray-400 text-xs">{it.code}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <input type="hidden" {...register(`lines.${index}.itemId`)} />
        <input type="hidden" {...register(`lines.${index}._item`)} />
      </td>
      {/* UoM */}
      <td className="p-1.5">
        <select
          className="border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400"
          {...register(`lines.${index}.uomId`)}
          disabled={!item}
        >
          {uomOptions.map(o => (
            <option key={o.id} value={o.id}>{o.code} (×{o.factor})</option>
          ))}
        </select>
      </td>
      {/* Qty */}
      <td className="p-1.5">
        <input
          type="number" min="0.001" step="any"
          className="w-20 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400"
          {...register(`lines.${index}.qty`, { valueAsNumber: true })}
        />
      </td>
      {/* Unit Price */}
      <td className="p-1.5">
        <input
          type="number" min="0" step="any"
          className="w-24 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400"
          {...register(`lines.${index}.unitPrice`, { valueAsNumber: true })}
        />
      </td>
      {/* Discount % */}
      <td className="p-1.5">
        <input
          type="number" min="0" max="100" step="0.01"
          className="w-16 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400"
          {...register(`lines.${index}.discount`, { valueAsNumber: true })}
        />
      </td>
      {/* Tax % */}
      <td className="p-1.5">
        <input
          type="number" min="0" max="100" step="0.01"
          className="w-16 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400"
          {...register(`lines.${index}.taxRate`, { valueAsNumber: true })}
        />
      </td>
      {/* Line Total */}
      <td className="p-1.5 text-right text-sm font-medium text-gray-700 w-24">
        {lineTotal.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </td>
      {/* Remove */}
      <td className="p-1.5">
        <button type="button" onClick={() => remove(index)} className="text-red-400 hover:text-red-600">
          <Trash2 size={14} />
        </button>
      </td>
    </tr>
  );
}

// ─── Form Dialog ──────────────────────────────────────────────────────────────

function QuotDialog({ open, onClose, existing }: { open: boolean; onClose: () => void; existing?: Quotation }) {
  const qc = useQueryClient();
  const { register, control, watch, setValue, handleSubmit, reset } = useForm<FormValues>({
    defaultValues: { customerId: "", branchId: "", validUntil: "", notes: "", lines: [] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "lines" });

  const { data: customers } = useQuery<Customer[]>({ queryKey: ["bp-customers"], queryFn: () => api.get("/business-partners?type=CUSTOMER&limit=500").then(r => r.data.data) });
  const { data: branches } = useQuery<Branch[]>({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });

  const lines = watch("lines");
  const totals = lines.reduce((acc, l) => {
    const qty = Number(l.qty) || 0;
    const price = Number(l.unitPrice) || 0;
    const disc = Number(l.discount) || 0;
    const tax = Number(l.taxRate) || 0;
    const gross = qty * price;
    const discAmt = gross * (disc / 100);
    const taxable = gross - discAmt;
    const taxAmt = taxable * (tax / 100);
    acc.sub += gross;
    acc.disc += discAmt;
    acc.tax += taxAmt;
    acc.total += taxable + taxAmt;
    return acc;
  }, { sub: 0, disc: 0, tax: 0, total: 0 });

  useEffect(() => {
    if (!open) return;
    if (existing) {
      reset({
        customerId: existing.customerId ?? "",
        branchId: existing.branchId,
        validUntil: existing.validUntil?.slice(0, 10) ?? "",
        notes: existing.notes ?? "",
        lines: (existing.lines ?? []).map(l => ({
          itemId: l.itemId,
          _item: l._item,
          uomId: l.uomId,
          qty: l.qty,
          unitPrice: l.unitPrice,
          discount: l.discount,
          taxRate: l.taxRate,
        })),
      });
    } else {
      reset({ customerId: "", branchId: branches?.[0]?.id ?? "", validUntil: "", notes: "", lines: [] });
    }
  }, [open, existing]);

  const save = useMutation({
    mutationFn: (body: any) => existing ? api.put(`/quotations/${existing.id}`, body) : api.post("/quotations", body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["quotations"] }); onClose(); },
  });

  function onSubmit(vals: FormValues) {
    save.mutate({
      customerId: vals.customerId || undefined,
      branchId: vals.branchId,
      validUntil: vals.validUntil || undefined,
      notes: vals.notes || undefined,
      lines: vals.lines.map(l => ({ itemId: l.itemId, uomId: l.uomId, qty: Number(l.qty), unitPrice: Number(l.unitPrice), discount: Number(l.discount) || 0, taxRate: Number(l.taxRate) || 0 })),
    });
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-800">{existing ? `Edit ${existing.quotNo}` : "New Quotation"}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-6">
          {/* Top fields */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-gray-500 mb-1">Customer</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("customerId")}>
                <option value="">— Walk-in —</option>
                {customers?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Branch *</label>
              <select className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("branchId", { required: true })}>
                {branches?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Valid Until</label>
              <input type="date" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("validUntil")} />
            </div>
            <div className="col-span-2 md:col-span-4">
              <label className="block text-xs font-medium text-gray-500 mb-1">Notes</label>
              <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" {...register("notes")} />
            </div>
          </div>

          {/* Lines */}
          <div className="border border-gray-200 rounded-lg overflow-x-auto mb-4">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-2 py-2 text-xs text-gray-500 font-medium">Item</th>
                  <th className="text-left px-2 py-2 text-xs text-gray-500 font-medium">UoM</th>
                  <th className="text-right px-2 py-2 text-xs text-gray-500 font-medium">Qty</th>
                  <th className="text-right px-2 py-2 text-xs text-gray-500 font-medium">Unit Price</th>
                  <th className="text-right px-2 py-2 text-xs text-gray-500 font-medium">Disc %</th>
                  <th className="text-right px-2 py-2 text-xs text-gray-500 font-medium">Tax %</th>
                  <th className="text-right px-2 py-2 text-xs text-gray-500 font-medium">Line Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {fields.map((f, i) => (
                  <LineRow key={f.id} index={i} control={control} register={register} watch={watch} setValue={setValue} remove={remove} />
                ))}
              </tbody>
            </table>
            {fields.length === 0 && (
              <div className="text-center py-8 text-gray-400 text-sm">No lines added yet</div>
            )}
          </div>

          <button
            type="button"
            onClick={() => append({ itemId: "", _item: undefined, uomId: "", qty: 1, unitPrice: 0, discount: 0, taxRate: 0 })}
            className="flex items-center gap-1 text-teal-600 hover:text-teal-800 text-sm font-medium mb-5"
          >
            <Plus size={14} /> Add Line
          </button>

          {/* Totals */}
          <div className="flex justify-end mb-5">
            <div className="w-72 space-y-1 text-sm">
              <div className="flex justify-between text-gray-500"><span>Sub-total</span><span>KSh {totals.sub.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between text-gray-500"><span>Discount</span><span>- KSh {totals.disc.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between text-gray-500"><span>Tax</span><span>KSh {totals.tax.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between font-semibold text-gray-800 border-t border-gray-200 pt-1 mt-1"><span>Total</span><span>KSh {totals.total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
            </div>
          </div>

          {save.isError && <p className="text-red-500 text-sm mb-3">{(save.error as any)?.response?.data?.error ?? "Error saving"}</p>}

          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={save.isPending} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50">
              {save.isPending ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── View Dialog ──────────────────────────────────────────────────────────────

function QuotViewDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: q } = useQuery<Quotation>({ queryKey: ["quotation", id], queryFn: () => api.get(`/quotations/${id}`).then(r => r.data) });

  if (!q) return <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center"><div className="bg-white p-8 rounded-xl">Loading…</div></div>;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">{q.quotNo}</h2>
            <StatusBadge status={q.status} />
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-2 gap-4 mb-5 text-sm">
            <div><span className="text-gray-500">Customer: </span><span className="font-medium">{q.customer?.name ?? "Walk-in"}</span></div>
            <div><span className="text-gray-500">Branch: </span><span className="font-medium">{q.branch?.name}</span></div>
            <div><span className="text-gray-500">Valid Until: </span><span className="font-medium">{q.validUntil ? new Date(q.validUntil).toLocaleDateString() : "—"}</span></div>
            {q.invoiceId && <div><span className="text-gray-500">Invoice: </span><span className="font-medium text-green-600">{q.invoiceId}</span></div>}
            {q.notes && <div className="col-span-2"><span className="text-gray-500">Notes: </span><span>{q.notes}</span></div>}
          </div>
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">Item</th>
                <th className="text-left px-3 py-2 text-xs text-gray-500 border-b">UoM</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Qty</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Unit Price</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Disc</th>
                <th className="text-right px-3 py-2 text-xs text-gray-500 border-b">Total</th>
              </tr>
            </thead>
            <tbody>
              {(q.lines ?? []).map(l => (
                <tr key={l.id} className="border-b border-gray-100">
                  <td className="px-3 py-2">{l.item?.name}</td>
                  <td className="px-3 py-2">{l.uom?.code}</td>
                  <td className="px-3 py-2 text-right">{l.qty}</td>
                  <td className="px-3 py-2 text-right">{l.unitPrice.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                  <td className="px-3 py-2 text-right">{l.discount}%</td>
                  <td className="px-3 py-2 text-right font-medium">{l.lineTotal.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end mt-4">
            <div className="w-64 space-y-1 text-sm">
              <div className="flex justify-between text-gray-500"><span>Sub-total</span><span>{q.subTotal.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between text-gray-500"><span>Discount</span><span>{q.discount.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between text-gray-500"><span>Tax</span><span>{q.taxAmount.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between font-semibold border-t pt-1"><span>Total</span><span>KSh {q.total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const STATUSES = ["ALL", "DRAFT", "CONFIRMED", "CONVERTED", "CANCELLED"];

export default function Quotations() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editItem, setEditItem] = useState<Quotation | undefined>();
  const [viewId, setViewId] = useState<string | undefined>();

  useEffect(() => { const t = setTimeout(() => setDebouncedSearch(search), 300); return () => clearTimeout(t); }, [search]);

  const { data, isLoading } = useQuery<{ data: Quotation[]; total: number }>({
    queryKey: ["quotations", status, debouncedSearch],
    queryFn: () => api.get(`/quotations?status=${status}&search=${debouncedSearch}&limit=100`).then(r => r.data),
  });

  const confirmQ = useMutation({
    mutationFn: (id: string) => api.post(`/quotations/${id}/confirm`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quotations"] }),
  });
  const convertQ = useMutation({
    mutationFn: (id: string) => api.post(`/quotations/${id}/convert`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quotations"] }),
  });
  const cancelQ = useMutation({
    mutationFn: (id: string) => api.post(`/quotations/${id}/cancel`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quotations"] }),
  });

  function openEdit(q: Quotation) {
    if (q.status !== "DRAFT") return;
    setEditItem(q);
    setShowForm(true);
  }

  function openNew() {
    setEditItem(undefined);
    setShowForm(true);
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Quotations</h1>
          <p className="text-gray-500 text-sm">{data?.total ?? 0} quotations</p>
        </div>
        <button onClick={openNew} className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={16} /> New Quotation
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {STATUSES.map(s => (
            <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${status === s ? "bg-white shadow text-teal-700" : "text-gray-500 hover:text-gray-700"}`}>{s}</button>
          ))}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 w-56" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Quot #</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Customer</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Branch</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Date</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Valid Until</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Lines</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-medium">Total</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-medium">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} className="text-center py-12 text-gray-400">Loading…</td></tr>
            ) : data?.data.length === 0 ? (
              <tr><td colSpan={9} className="text-center py-12 text-gray-400">No quotations found</td></tr>
            ) : data?.data.map(q => (
              <tr key={q.id} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs text-teal-700 font-medium">{q.quotNo}</td>
                <td className="px-4 py-3 text-gray-700">{q.customer?.name ?? <span className="text-gray-400">Walk-in</span>}</td>
                <td className="px-4 py-3 text-gray-500">{q.branch?.name}</td>
                <td className="px-4 py-3 text-gray-500">{new Date(q.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-gray-500">{q.validUntil ? new Date(q.validUntil).toLocaleDateString() : "—"}</td>
                <td className="px-4 py-3 text-right text-gray-500">{q._count?.lines ?? "—"}</td>
                <td className="px-4 py-3 text-right font-medium text-gray-800">KSh {q.total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</td>
                <td className="px-4 py-3"><StatusBadge status={q.status} /></td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 justify-end">
                    <button title="View" onClick={() => setViewId(q.id)} className="text-gray-400 hover:text-teal-600"><Eye size={15} /></button>
                    {q.status === "DRAFT" && (
                      <>
                        <button title="Edit" onClick={() => openEdit(q)} className="text-gray-400 hover:text-blue-600"><FileText size={15} /></button>
                        <button title="Confirm" onClick={() => confirmQ.mutate(q.id)} className="text-gray-400 hover:text-blue-700"><CheckCircle size={15} /></button>
                        <button title="Cancel" onClick={() => { if (confirm("Cancel this quotation?")) cancelQ.mutate(q.id); }} className="text-gray-400 hover:text-red-600"><Ban size={15} /></button>
                      </>
                    )}
                    {q.status === "CONFIRMED" && (
                      <>
                        <button title="Convert to Invoice" onClick={() => { if (confirm("Convert this quotation to an invoice?")) convertQ.mutate(q.id); }} className="text-gray-400 hover:text-green-700"><ArrowRightCircle size={15} /></button>
                        <button title="Cancel" onClick={() => { if (confirm("Cancel this quotation?")) cancelQ.mutate(q.id); }} className="text-gray-400 hover:text-red-600"><Ban size={15} /></button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showForm && <QuotDialog open={showForm} onClose={() => { setShowForm(false); setEditItem(undefined); }} existing={editItem} />}
      {viewId && <QuotViewDialog id={viewId} onClose={() => setViewId(undefined)} />}
    </div>
  );
}
