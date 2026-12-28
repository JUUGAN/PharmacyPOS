import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, Package, ChevronDown, ChevronRight, ChevronLeft } from "lucide-react";
import api from "@/lib/api";
import { fmt, fmtDate } from "@/lib/utils";
import { DatePicker } from "@/components/ui/DatePicker";
import { Spinner } from "@/components/ui";

const TYPE_LABEL: Record<string, { label: string; color: string }> = {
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
  if (ref.startsWith("INV-") || ref.startsWith("CM-"))   return `/sales/invoices?open=${ref}`;
  if (ref.startsWith("GRN-"))  return `/inventory/grn?open=${ref}`;
  if (ref.startsWith("PO-"))   return `/purchasing/purchase-orders?open=${ref}`;
  if (ref.startsWith("ADJ-"))  return `/inventory/adjustments?open=${ref}`;
  if (ref.startsWith("QT-"))   return `/sales/quotations?open=${ref}`;
  if (ref.startsWith("RCP-"))  return `/inventory/goods-receipt?open=${ref}`;
  if (ref.startsWith("ISS-"))  return `/inventory/goods-issue?open=${ref}`;
  return null;
}

interface Movement {
  id: string; date: string; type: string; reference: string | null; batchNo: string | null;
  quantity: number; costPrice: number | null; balance: number; notes: string | null;
  warehouse: { id: string; name: string; code: string };
  user: { name: string; username: string } | null;
}

interface EnrichedMovement extends Movement { cumQty: number; cumValue: number; }
interface WhGroup { wh: Movement["warehouse"]; rows: EnrichedMovement[]; totalQty: number; totalValue: number; }

function WarehouseSection({
  group, onDocClick, currentOnHand,
}: {
  group: WhGroup;
  onDocClick: (url: string) => void;
  currentOnHand: number;
}) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="mb-2">
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center gap-2 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-semibold text-gray-700 transition-colors"
      >
        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <span className="font-mono text-teal-700 w-20 text-left shrink-0">{group.wh.code}</span>
        <span className="flex-1 text-left text-gray-800">{group.wh.name}</span>
        <span className="text-xs font-normal text-gray-400 mr-4">{group.rows.length} movements</span>
        <span className="font-mono text-gray-600 mr-6 w-28 text-right">
          {currentOnHand.toLocaleString("en-KE", { maximumFractionDigits: 2 })} on hand
        </span>
        <span className="font-mono font-semibold text-gray-800 w-32 text-right">
          KES {fmt(group.totalValue)}
        </span>
      </button>

      {expanded && (
        <div className="overflow-x-auto mt-1 rounded-lg border border-gray-100 bg-white">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="text-left px-3 py-2 text-gray-500 font-medium">Date</th>
                <th className="text-left px-3 py-2 text-gray-500 font-medium">Type</th>
                <th className="text-left px-3 py-2 text-gray-500 font-medium">Document</th>
                <th className="text-left px-3 py-2 text-gray-500 font-medium">Batch</th>
                <th className="text-right px-3 py-2 text-emerald-600 font-medium">In</th>
                <th className="text-right px-3 py-2 text-red-500 font-medium">Out</th>
                <th className="text-right px-3 py-2 text-gray-500 font-medium">Unit Cost</th>
                <th className="text-right px-3 py-2 text-gray-700 font-semibold">Cum. Qty</th>
                <th className="text-right px-3 py-2 text-gray-700 font-semibold">Cum. Value</th>
                <th className="text-left px-3 py-2 text-gray-500 font-medium">User</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map((m, i) => {
                const cfg = TYPE_LABEL[m.type] ?? { label: m.type, color: "bg-gray-100 text-gray-600" };
                const url = m.reference ? refDocUrl(m.reference) : null;
                return (
                  <tr key={m.id} className={`border-t border-gray-50 hover:bg-teal-50/20 ${i % 2 === 0 ? "" : "bg-gray-50/40"}`}>
                    <td className="px-3 py-1.5 font-mono whitespace-nowrap text-gray-600">{fmtDate(m.date)}</td>
                    <td className="px-3 py-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${cfg.color}`}>{cfg.label}</span>
                    </td>
                    <td className="px-3 py-1.5 font-mono">
                      {url
                        ? <button onClick={() => onDocClick(url)} className="text-teal-700 hover:underline font-semibold">{m.reference}</button>
                        : <span className="text-gray-500">{m.reference ?? "—"}</span>
                      }
                    </td>
                    <td className="px-3 py-1.5 font-mono text-gray-400">{m.batchNo ?? "—"}</td>
                    <td className="px-3 py-1.5 text-right font-semibold text-emerald-700">
                      {m.quantity > 0 ? m.quantity.toLocaleString("en-KE", { maximumFractionDigits: 3 }) : ""}
                    </td>
                    <td className="px-3 py-1.5 text-right font-semibold text-red-600">
                      {m.quantity < 0 ? Math.abs(m.quantity).toLocaleString("en-KE", { maximumFractionDigits: 3 }) : ""}
                    </td>
                    <td className="px-3 py-1.5 text-right text-gray-500">{m.costPrice != null ? fmt(m.costPrice) : "—"}</td>
                    <td className="px-3 py-1.5 text-right font-mono font-semibold text-gray-800">
                      {m.cumQty.toLocaleString("en-KE", { maximumFractionDigits: 3 })}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-gray-700">{fmt(m.cumValue)}</td>
                    <td className="px-3 py-1.5 text-gray-500">{m.user?.name ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function StockLedger() {
  const [urlParams, setUrlParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo: string | undefined = (location.state as any)?.returnTo;
  const returnLabel: string = (location.state as any)?.returnLabel ?? "Back";

  const itemIdParam = urlParams.get("item") ?? "";
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [itemSearch, setItemSearch] = useState("");
  const [showDrop, setShowDrop] = useState(false);
  const [dropRect, setDropRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchWrap = useRef<HTMLDivElement>(null);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Load item from ?item= URL param
  useEffect(() => {
    if (itemIdParam && !selectedItem) {
      api.get(`/items/${itemIdParam}`).then(r => setSelectedItem(r.data)).catch(() => {});
    }
    if (!itemIdParam) setSelectedItem(null);
  }, [itemIdParam]);

  // Item autocomplete
  const { data: searchResults = [] } = useQuery<any[]>({
    queryKey: ["item-search-ledger", itemSearch],
    queryFn: () => api.get(`/items/search?q=${encodeURIComponent(itemSearch)}&limit=15`).then(r => r.data),
    enabled: itemSearch.length >= 1,
  });

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (searchWrap.current && !searchWrap.current.contains(e.target as Node)) setShowDrop(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  function openDrop() {
    if (inputRef.current) {
      const r = inputRef.current.getBoundingClientRect();
      setDropRect({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 320) });
    }
    setShowDrop(true);
  }

  function pickItem(it: any) {
    setSelectedItem(it);
    setItemSearch("");
    setShowDrop(false);
    setUrlParams({ item: it.id });
  }

  // Movements
  const { data: movData, isLoading } = useQuery({
    queryKey: ["stock-ledger", selectedItem?.id, dateFrom, dateTo],
    queryFn: () => api.get(`/items/${selectedItem.id}/movements`, {
      params: { limit: 1000, dateFrom: dateFrom || undefined, dateTo: dateTo || undefined },
    }).then(r => r.data as { data: Movement[]; total: number }),
    enabled: !!selectedItem?.id,
  });

  // Stock summary
  const { data: stockData } = useQuery({
    queryKey: ["item-stock", selectedItem?.id],
    queryFn: () => api.get(`/items/${selectedItem.id}/stock`).then(r => r.data as { total: number; batches: any[] }),
    enabled: !!selectedItem?.id,
  });

  // Per-warehouse running totals
  const grouped = useMemo((): WhGroup[] => {
    if (!movData?.data?.length) return [];
    const map = new Map<string, { wh: Movement["warehouse"]; rows: EnrichedMovement[]; runQty: number; runVal: number }>();
    const sorted = [...movData.data].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    for (const m of sorted) {
      const wid = m.warehouse.id;
      if (!map.has(wid)) map.set(wid, { wh: m.warehouse, rows: [], runQty: 0, runVal: 0 });
      const g = map.get(wid)!;
      g.runQty += m.quantity;
      g.runVal += m.quantity * (m.costPrice ?? 0);
      g.rows.push({ ...m, cumQty: g.runQty, cumValue: g.runVal });
    }
    return Array.from(map.values()).map(g => ({ wh: g.wh, rows: g.rows, totalQty: g.runQty, totalValue: g.runVal }));
  }, [movData]);

  // Current on-hand per warehouse from stock batches
  const onHandByWh = useMemo(() => {
    if (!stockData?.batches) return new Map<string, number>();
    return (stockData.batches as any[]).reduce((m: Map<string, number>, b: any) => {
      m.set(b.warehouseId, (m.get(b.warehouseId) ?? 0) + b.quantity);
      return m;
    }, new Map<string, number>());
  }, [stockData]);

  const grandTotalQty = stockData?.total ?? 0;
  const grandTotalValue = grandTotalQty * (selectedItem?.avgCostPrice ?? 0);

  function handleDocClick(url: string) {
    navigate(url, { state: { returnTo: `/reports/stock-ledger?item=${selectedItem.id}`, returnLabel: "Stock Ledger" } });
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Page header */}
      <div className="flex items-start justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Item Ledger</h1>
          <p className="text-gray-500 text-sm">Stock movement history by warehouse</p>
        </div>
        {returnTo && (
          <button onClick={() => navigate(returnTo)} className="flex items-center gap-1 text-sm text-teal-600 hover:text-teal-700 font-medium mt-1">
            <ChevronLeft size={15} /> {returnLabel}
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 mb-6 p-4 bg-white rounded-xl border border-gray-100">
        {/* Item selector */}
        <div ref={searchWrap} className="flex flex-col gap-1">
          <label className="text-xs text-gray-500 font-medium">Item / Drug</label>
          {selectedItem ? (
            <div className="flex items-center gap-2 border border-teal-200 rounded-lg px-3 py-2 bg-teal-50 min-w-[300px]">
              <Package size={14} className="text-teal-600 shrink-0" />
              <span className="text-sm font-medium text-teal-800 truncate">{selectedItem.code} — {selectedItem.name}</span>
              <button
                onClick={() => { setSelectedItem(null); setUrlParams({}); }}
                className="ml-auto text-gray-400 hover:text-gray-600 shrink-0 text-lg leading-none"
              >×</button>
            </div>
          ) : (
            <div className="relative min-w-[300px]">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              <input
                ref={inputRef}
                className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 bg-white"
                placeholder="Search by code or name…"
                value={itemSearch}
                onChange={e => { setItemSearch(e.target.value); openDrop(); }}
                onFocus={() => itemSearch.length >= 1 && openDrop()}
                onKeyDown={e => {
                  if (e.key === "Enter" && searchResults.length === 1) pickItem(searchResults[0]);
                  if (e.key === "Escape") setShowDrop(false);
                }}
              />
              {showDrop && dropRect && searchResults.length > 0 && createPortal(
                <div
                  style={{ position: "fixed", top: dropRect.top, left: dropRect.left, width: dropRect.width, zIndex: 9999 }}
                  className="bg-white border border-gray-200 rounded-xl shadow-2xl max-h-72 overflow-y-auto"
                >
                  {searchResults.map((it: any) => (
                    <button
                      key={it.id}
                      onMouseDown={() => pickItem(it)}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-teal-50 text-left border-b border-gray-50 last:border-0"
                    >
                      <span className="font-mono text-teal-700 text-xs w-20 shrink-0">{it.code}</span>
                      <span className="text-sm text-gray-800 truncate">{it.name}</span>
                    </button>
                  ))}
                </div>,
                document.body,
              )}
            </div>
          )}
        </div>

        {/* Date range */}
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500 font-medium">From</label>
          <DatePicker value={dateFrom} onChange={v => setDateFrom(v)} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500 font-medium">To</label>
          <DatePicker value={dateTo} onChange={v => setDateTo(v)} />
        </div>
        {(dateFrom || dateTo) && (
          <button
            onClick={() => { setDateFrom(""); setDateTo(""); }}
            className="text-xs text-gray-500 hover:text-gray-700 h-9 px-3 border border-gray-200 rounded-lg self-end"
          >Clear dates</button>
        )}
      </div>

      {/* Empty state — no item selected */}
      {!selectedItem && (
        <div className="flex flex-col items-center justify-center py-24 text-gray-300">
          <Package size={56} className="mb-4" />
          <p className="text-xl font-semibold text-gray-400">Select an item to view its ledger</p>
          <p className="text-sm text-gray-400 mt-1">Search above by drug code or name</p>
        </div>
      )}

      {/* Loading */}
      {selectedItem && isLoading && (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      )}

      {/* Item summary + movements */}
      {selectedItem && !isLoading && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3">
              <div className="text-xs text-emerald-600 font-medium mb-1">Total on Hand</div>
              <div className="text-2xl font-bold text-emerald-700">
                {grandTotalQty.toLocaleString("en-KE", { maximumFractionDigits: 2 })}
              </div>
              <div className="text-xs text-emerald-500 mt-0.5">{selectedItem.uom?.code ?? "units"}</div>
            </div>
            <div className="rounded-xl bg-sky-50 border border-sky-100 px-4 py-3">
              <div className="text-xs text-sky-600 font-medium mb-1">Avg Cost</div>
              <div className="text-2xl font-bold text-sky-700">
                KES {fmt(selectedItem.avgCostPrice ?? 0)}
              </div>
              <div className="text-xs text-sky-500 mt-0.5">per {selectedItem.uom?.code ?? "unit"}</div>
            </div>
            <div className="rounded-xl bg-violet-50 border border-violet-100 px-4 py-3 col-span-2">
              <div className="text-xs text-violet-600 font-medium mb-1">Stock Value</div>
              <div className="text-2xl font-bold text-violet-700">KES {fmt(grandTotalValue)}</div>
              <div className="text-xs text-violet-500 mt-0.5">{grouped.length} warehouse{grouped.length !== 1 ? "s" : ""} · {movData?.total ?? 0} movements</div>
            </div>
          </div>

          {grouped.length === 0 && (
            <div className="text-center py-12 text-gray-400">
              <p className="text-lg font-medium">No movements found</p>
              <p className="text-sm mt-1">Try adjusting the date range</p>
            </div>
          )}

          {grouped.length > 0 && (
            <>
              {/* Grand total bar */}
              <div className="flex items-center px-4 py-2 mb-2 bg-gray-800 text-white rounded-lg text-sm">
                <span className="text-gray-400 text-xs flex-1">{selectedItem.code} · {selectedItem.name}</span>
                <span className="font-mono font-semibold mr-8">
                  {grandTotalQty.toLocaleString("en-KE", { maximumFractionDigits: 2 })} {selectedItem.uom?.code ?? ""}
                </span>
                <span className="font-mono font-semibold">KES {fmt(grandTotalValue)}</span>
              </div>

              {grouped.map(g => (
                <WarehouseSection
                  key={g.wh.id}
                  group={g}
                  onDocClick={handleDocClick}
                  currentOnHand={onHandByWh.get(g.wh.id) ?? 0}
                />
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
