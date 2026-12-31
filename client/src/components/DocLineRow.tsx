import { useState, useRef, useEffect } from "react";
import { Trash2, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import api from "../lib/api";
import { DatePicker } from "./ui/DatePicker";

// ─── Shared DocLine type ──────────────────────────────────────────────────────

export interface UomOption { id: string; code: string; factor: number; }

export interface DocLine {
  _key: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  uomId: string;
  uomCode: string;
  uomFactor: number;    // factor relative to base PCS unit
  uomOptions: UomOption[];
  qty: number;
  price: number;        // unitPrice (AR) or unitCost (AP)
  discount: number;     // %
  taxRate: number;      // %
  available: number;    // stock on hand
  costPrice: number;    // for margin % (AR)
  // AP only
  batchNo?: string;
  expiryDate?: string;
  mfgDate?: string;
}

export function emptyDocLine(overrides?: Partial<DocLine>): DocLine {
  return {
    _key: `${Date.now()}-${Math.random()}`,
    itemId: "", itemCode: "", itemName: "",
    uomId: "", uomCode: "", uomFactor: 1, uomOptions: [],
    qty: 1, price: 0, discount: 0, taxRate: 0,
    available: 0, costPrice: 0,
    ...overrides,
  };
}

export function computeLine(l: DocLine): { lineTotal: number; margin: number } {
  const gross = l.qty * l.price;
  const discAmt = gross * (l.discount / 100);
  const lineTotal = +(gross - discAmt).toFixed(2);
  const costPerUom = l.costPrice * l.uomFactor;
  // margin = profit / cost (markup %)
  const margin = costPerUom > 0
    ? +((l.price - costPerUom) / costPerUom * 100).toFixed(1)
    : 0;
  return { lineTotal, margin };
}

export function computeTotals(lines: DocLine[]): { lineCount: number; totalBeforeTax: number; taxTotal: number; grandTotal: number; avgMargin: number } {
  let totalBeforeTax = 0, taxTotal = 0, weightedMargin = 0;
  const validLines = lines.filter(l => l.itemId);
  for (const l of validLines) {
    const { lineTotal, margin } = computeLine(l);
    totalBeforeTax += lineTotal;
    taxTotal += +(lineTotal * (l.taxRate / 100)).toFixed(2);
    weightedMargin += margin * lineTotal;
  }
  const avgMargin = totalBeforeTax > 0 ? +(weightedMargin / totalBeforeTax).toFixed(1) : 0;
  return { lineCount: validLines.length, totalBeforeTax: +totalBeforeTax.toFixed(2), taxTotal: +taxTotal.toFixed(2), grandTotal: +(totalBeforeTax + taxTotal).toFixed(2), avgMargin };
}

// ─── AR Line Row (Quotation, Invoice, Credit Memo) ────────────────────────────

export function ARLineRow({ lineNum, line, onUpdate, onRemove, markup = 0, flash = false }: {
  lineNum: number; line: DocLine; onUpdate: (l: DocLine) => void; onRemove: () => void; markup?: number; flash?: boolean;
}) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (flash && rowRef.current) {
      rowRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [flash]);

  const { lineTotal, margin } = computeLine(line);
  const availableInUom = line.uomFactor > 1 ? +(line.available / line.uomFactor).toFixed(2) : line.available;
  const low = availableInUom < line.qty && line.qty > 0;
  const costPerUom = line.costPrice * line.uomFactor;
  const minPrice = markup > 0 && costPerUom > 0 ? +(costPerUom * (1 + markup / 100)).toFixed(2) : 0;
  const belowMin = minPrice > 0 && line.price < minPrice;

  return (
    <tr ref={rowRef} data-item-id={line.itemId}
      className={`border-b border-gray-100 hover:bg-gray-50/60 group transition-colors ${flash ? "bg-amber-50 border-l-4 border-l-amber-400" : ""}`}>
      <td className="px-2 py-2 text-xs text-gray-400 text-center select-none">{lineNum}</td>
      <td className="px-3 py-2 min-w-[180px]">
        <span className="font-mono text-xs text-teal-700 font-semibold tracking-tight">{line.itemCode}</span>
        <div className="text-sm text-gray-800 leading-tight">{line.itemName}</div>
        {flash && <div className="text-xs font-semibold text-amber-600 mt-0.5">Already in document — adjust quantity</div>}
      </td>
      <td className="px-2 py-2 text-center whitespace-nowrap">
        <span className={`text-sm font-medium ${low ? "text-red-500" : "text-gray-600"}`}>{availableInUom}</span>
        <div className="text-xs text-gray-400">{line.uomCode}</div>
      </td>
      <td className="px-2 py-2 text-right">
        <input type="number" min="0.001" step="any" value={line.qty}
          onChange={e => onUpdate({ ...line, qty: Math.max(0.001, +e.target.value || 0.001) })}
          className="w-16 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400" />
      </td>
      <td className="px-2 py-2">
        <select value={line.uomId}
          onChange={e => {
            const o = line.uomOptions.find(x => x.id === e.target.value);
            if (o) {
              const priceFactor = line.uomFactor > 0 ? o.factor / line.uomFactor : o.factor;
              const scaledPrice = +(line.price * priceFactor).toFixed(2);
              const minP = markup > 0 && line.costPrice > 0 ? +(line.costPrice * o.factor * (1 + markup / 100)).toFixed(2) : 0;
              onUpdate({ ...line, uomId: o.id, uomCode: o.code, uomFactor: o.factor, price: minP > scaledPrice ? minP : scaledPrice });
            }
          }}
          className="border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400 w-full">
          {line.uomOptions.length > 0
            ? line.uomOptions.map(o => <option key={o.id} value={o.id}>{o.code}</option>)
            : <option value={line.uomId}>{line.uomCode || "PCS"}</option>}
        </select>
      </td>
      {/* Current cost (read-only reference) */}
      <td className="px-2 py-2 text-right whitespace-nowrap">
        {costPerUom > 0
          ? <span className="text-xs text-gray-500">{costPerUom.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
          : <span className="text-xs text-gray-300">—</span>}
        {minPrice > 0 && <div className="text-xs text-blue-500 font-medium">Min: {minPrice.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</div>}
      </td>
      <td className="px-2 py-2 text-right">
        <input type="number" min="0" step="any" value={line.price}
          onChange={e => onUpdate({ ...line, price: Math.max(0, +e.target.value || 0) })}
          className={`w-24 border rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 ${belowMin ? "border-red-400 bg-red-50 focus:ring-red-400" : "border-gray-200 focus:ring-teal-400"}`} />
        {belowMin && <div className="text-xs text-red-500 mt-0.5">Below min</div>}
      </td>
      <td className="px-2 py-2 text-right">
        <input type="number" min="0" max="100" step="0.01" value={line.discount}
          onChange={e => onUpdate({ ...line, discount: Math.min(100, Math.max(0, +e.target.value || 0)) })}
          className="w-16 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400" />
      </td>
      <td className="px-3 py-2 text-right text-sm font-medium text-gray-800 whitespace-nowrap">
        {lineTotal.toLocaleString("en-KE", { minimumFractionDigits: 2 })}
      </td>
      <td className="px-3 py-2 text-right text-sm whitespace-nowrap">
        {margin !== 0
          ? <span className={margin < 0 ? "text-red-600 font-semibold" : margin < 15 ? "text-amber-500" : "text-green-600"}>{margin}%</span>
          : <span className="text-gray-400">—</span>}
      </td>
      <td className="px-2 py-2">
        <button type="button" onClick={onRemove} className="text-gray-300 hover:text-red-500 group-hover:text-red-400 transition-colors">
          <Trash2 size={14} />
        </button>
      </td>
    </tr>
  );
}

export const AR_COLS = (
  <tr>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-center w-8">#</th>
    <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-left">ITEM</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-center w-20">AVAILABLE</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-20">QUANTITY</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-left w-24">UOM</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-24">COST</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-28">UNIT PRICE</th>
    <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-20">DISC. %</th>
    <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-right w-28">LINE TOTAL</th>
    <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-right w-20">MARGIN %</th>
    <th className="w-8"></th>
  </tr>
);

// ─── AP Line Row (LPO, Supplier Invoice) ──────────────────────────────────────

export function APLineRow({ lineNum, line, onUpdate, onRemove, showBatch = false, flash = false }: {
  lineNum: number; line: DocLine; onUpdate: (l: DocLine) => void; onRemove: () => void; showBatch?: boolean; flash?: boolean;
}) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (flash && rowRef.current) {
      rowRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [flash]);

  const { lineTotal } = computeLine(line);
  const costPerUom = line.costPrice * line.uomFactor;

  return (
    <tr ref={rowRef} data-item-id={line.itemId}
      className={`border-b border-gray-100 hover:bg-gray-50/60 group transition-colors ${flash ? "bg-amber-50 border-l-4 border-l-amber-400" : ""}`}>
      <td className="px-2 py-2 text-xs text-gray-400 text-center select-none">{lineNum}</td>
      <td className="px-3 py-2 min-w-[180px]">
        <span className="font-mono text-xs text-teal-700 font-semibold tracking-tight">{line.itemCode}</span>
        <div className="text-sm text-gray-800 leading-tight">{line.itemName}</div>
        {flash && <div className="text-xs font-semibold text-amber-600 mt-0.5">Already in document — adjust quantity</div>}
      </td>
      <td className="px-2 py-2 text-right">
        <input type="number" min="0.001" step="any" value={line.qty}
          onChange={e => onUpdate({ ...line, qty: Math.max(0.001, +e.target.value || 0.001) })}
          className="w-16 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400" />
      </td>
      <td className="px-2 py-2">
        <select value={line.uomId}
          onChange={e => {
            const o = line.uomOptions.find(x => x.id === e.target.value);
            if (o) {
              const priceFactor = line.uomFactor > 0 ? o.factor / line.uomFactor : o.factor;
              onUpdate({ ...line, uomId: o.id, uomCode: o.code, uomFactor: o.factor, price: +(line.price * priceFactor).toFixed(2) });
            }
          }}
          className="border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400 w-full">
          {line.uomOptions.length > 0
            ? line.uomOptions.map(o => <option key={o.id} value={o.id}>{o.code}</option>)
            : <option value={line.uomId}>{line.uomCode || "PCS"}</option>}
        </select>
      </td>
      {/* Current stock cost (read-only reference) */}
      <td className="px-2 py-2 text-right whitespace-nowrap">
        {costPerUom > 0
          ? <span className="text-xs text-gray-500">{costPerUom.toLocaleString("en-KE", { minimumFractionDigits: 2 })}</span>
          : <span className="text-xs text-gray-300">—</span>}
      </td>
      <td className="px-2 py-2 text-right">
        <input type="number" min="0" step="any" value={line.price}
          onChange={e => onUpdate({ ...line, price: Math.max(0, +e.target.value || 0) })}
          className="w-24 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400" />
      </td>
      <td className="px-2 py-2 text-right">
        <input type="number" min="0" max="100" step="0.01" value={line.discount}
          onChange={e => onUpdate({ ...line, discount: Math.min(100, Math.max(0, +e.target.value || 0)) })}
          className="w-16 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400" />
      </td>
      <td className="px-2 py-2 text-right">
        <input type="number" min="0" max="100" step="0.01" value={line.taxRate}
          onChange={e => onUpdate({ ...line, taxRate: Math.min(100, Math.max(0, +e.target.value || 0)) })}
          className="w-16 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-teal-400" />
      </td>
      {showBatch && (
        <>
          <td className="px-2 py-2">
            <input value={line.batchNo ?? ""} onChange={e => onUpdate({ ...line, batchNo: e.target.value })}
              className="w-24 border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400" placeholder="Batch" />
          </td>
          <td className="px-2 py-2">
            <DatePicker value={line.expiryDate ?? ""} onChange={v => onUpdate({ ...line, expiryDate: v })} className="w-32 text-xs" />
          </td>
        </>
      )}
      <td className="px-3 py-2 text-right text-sm font-medium text-gray-800 whitespace-nowrap">
        {lineTotal.toLocaleString("en-KE", { minimumFractionDigits: 2 })}
      </td>
      <td className="px-2 py-2">
        <button type="button" onClick={onRemove} className="text-gray-300 hover:text-red-500 group-hover:text-red-400 transition-colors">
          <Trash2 size={14} />
        </button>
      </td>
    </tr>
  );
}

export function AP_COLS(showBatch = false) {
  return (
    <tr>
      <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-center w-8">#</th>
      <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-left">ITEM</th>
      <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-20">QUANTITY</th>
      <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-left w-24">UOM</th>
      <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-24">CURR.COST</th>
      <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-28">UNIT COST</th>
      <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-20">DISC. %</th>
      <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-right w-20">TAX %</th>
      {showBatch && <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-left w-24">BATCH</th>}
      {showBatch && <th className="px-2 py-2 text-xs font-semibold text-gray-500 text-left w-32">EXPIRY</th>}
      <th className="px-3 py-2 text-xs font-semibold text-gray-500 text-right w-28">LINE TOTAL</th>
      <th className="w-8"></th>
    </tr>
  );
}

// ─── Add Item Row (bottom search bar) ────────────────────────────────────────

interface SearchItem {
  id: string; code: string; name: string; sellingPrice: number; uom: { id: string; code: string; name: string };
  uomGroup?: { lines: Array<{ uomId: string; uom: { id: string; code: string; name: string }; factor: number }> };
  taxGroup?: { rate: number }; stockOnHand?: number; avgCostPrice?: number;
  purchaseUom?: { id: string; code: string; name: string }; purchaseUomQty?: number;
  purchasePrice?: number;
}

export function AddItemRow({ onAdd, forPurchase = false, colSpan = 10, existingLines = [], onDuplicate, markup = 0 }: {
  onAdd: (line: DocLine) => void; forPurchase?: boolean; colSpan?: number;
  existingLines?: DocLine[];
  onDuplicate?: (itemId: string) => void;
  markup?: number;
}) {
  const [q, setQ] = useState("");
  const [showDrop, setShowDrop] = useState(false);
  const [dropRect, setDropRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLDivElement>(null);

  const { data: results = [] } = useQuery<SearchItem[]>({
    queryKey: ["doc-item-search", q, forPurchase],
    queryFn: () => api.get(`/items/search?q=${encodeURIComponent(q)}&limit=20${forPurchase ? "&forPurchase=1" : ""}`).then(r => r.data),
    enabled: q.length >= 1,
  });

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setShowDrop(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  function openDrop() {
    if (inputRef.current) {
      const r = inputRef.current.getBoundingClientRect();
      setDropRect({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 384) });
    }
    setShowDrop(true);
  }

  function pickItem(it: SearchItem) {
    const existing = existingLines.find(l => l.itemId === it.id);
    if (existing) {
      setQ(""); setShowDrop(false);
      onDuplicate?.(existing.itemId);
      return;
    }
    const baseUom = forPurchase && it.purchaseUom ? it.purchaseUom : it.uom;
    const uomOptions: UomOption[] = [
      { id: it.uom.id, code: it.uom.code, factor: 1 },
      ...(it.uomGroup?.lines ?? [])
        .filter(l => l.uomId !== it.uom.id)
        .map(l => ({ id: l.uomId, code: l.uom.code, factor: l.factor })),
    ];
    const initialFactor = uomOptions.find(o => o.id === baseUom.id)?.factor ?? 1;
    const basePrice = forPurchase ? (it.purchasePrice ?? 0) : (it.sellingPrice ?? 0);
    const rawPrice = +(basePrice * initialFactor).toFixed(2);
    const minPriceVal = !forPurchase && markup > 0 && (it.avgCostPrice ?? 0) > 0
      ? +(it.avgCostPrice! * initialFactor * (1 + markup / 100)).toFixed(2)
      : 0;
    const price = minPriceVal > rawPrice ? minPriceVal : rawPrice;
    onAdd({
      _key: `${Date.now()}-${Math.random()}`,
      itemId: it.id, itemCode: it.code, itemName: it.name,
      uomId: baseUom.id, uomCode: baseUom.code, uomFactor: initialFactor, uomOptions,
      qty: 1, price, discount: 0, taxRate: it.taxGroup?.rate ?? 0,
      available: it.stockOnHand ?? 0, costPrice: it.avgCostPrice ?? 0,
    });
    setQ(""); setShowDrop(false);
  }

  return (
    <tr className="bg-gray-50 border-t border-gray-200">
      <td colSpan={colSpan} className="px-3 py-2">
        <div ref={ref} className="flex items-center gap-2">
          <span className="text-xs font-medium text-gray-500 whitespace-nowrap">Add item</span>
          <div className="relative flex-1">
            <input
              ref={inputRef}
              className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400 bg-white"
              placeholder="Scan a barcode or type item code / name…"
              value={q}
              onChange={e => { setQ(e.target.value); openDrop(); }}
              onFocus={() => q.length >= 1 && openDrop()}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (results.length === 1) { pickItem(results[0]); }
                  else { openDrop(); }
                }
                if (e.key === "Escape") { setQ(""); setShowDrop(false); }
              }}
            />
            {showDrop && results.length > 0 && dropRect && (
              <div style={{ position: "fixed", zIndex: 9999, top: dropRect.top, left: dropRect.left, minWidth: dropRect.width, maxWidth: 480 }}
                className="bg-white border border-gray-200 rounded shadow-lg max-h-64 overflow-y-auto">
                {results.map(it => (
                  <div key={it.id}
                    className="px-3 py-2 hover:bg-teal-50 cursor-pointer text-sm border-b border-gray-100 last:border-0 flex items-center gap-2"
                    onMouseDown={() => pickItem(it)}>
                    <span className="font-mono text-xs text-teal-700 font-semibold w-20 shrink-0">{it.code}</span>
                    <span className="font-medium flex-1">{it.name}</span>
                    <span className="text-xs text-gray-400 shrink-0">{it.stockOnHand ?? 0} {it.uom?.code}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button type="button" onClick={() => openDrop()}
            className="flex items-center gap-1 px-3 py-1.5 border border-gray-200 rounded text-xs text-gray-600 hover:bg-white bg-white">
            <Search size={12} /> Search
          </button>
        </div>
      </td>
    </tr>
  );
}

// ─── DocSummaryBar ────────────────────────────────────────────────────────────

export function DocSummaryBar({ lines, error, children }: {
  lines: DocLine[]; error?: string | null; children?: React.ReactNode;
}) {
  const { lineCount, totalBeforeTax, avgMargin } = computeTotals(lines);
  return (
    <div className="mt-4">
      {error && <p className="text-red-500 text-sm mb-2">{error}</p>}
      <div className="flex items-end justify-between">
        <div className="flex items-center gap-6 text-sm text-gray-600">
          <span>Lines: <strong className="text-gray-800">{lineCount}</strong></span>
          <span>Margin: <strong className={avgMargin <= 0 ? "text-gray-400" : avgMargin < 10 ? "text-red-500" : avgMargin < 20 ? "text-amber-500" : "text-green-600"}>
            {avgMargin > 0 ? `${avgMargin}%` : "—"}
          </strong></span>
        </div>
        <div className="text-right">
          <div className="text-xs text-gray-400 mb-0.5">Tax is added by system on saving · min. selling price = cost + customer margin %</div>
          <div className="text-sm text-gray-700">Total before tax: <strong className="text-gray-900 text-base">
            {totalBeforeTax.toLocaleString("en-KE", { minimumFractionDigits: 2 })}
          </strong></div>
        </div>
      </div>
      {children && <div className="flex justify-end gap-3 mt-3">{children}</div>}
    </div>
  );
}

// ─── DocHeader (partner info block) ──────────────────────────────────────────

interface DocHeaderPartner { id: string; code: string; name: string; phone?: string; }

export function DocPartnerHeader({ type, partner, partnerId, setPartnerId, branchId, setBranchId, branches, extraLeft, extraRight }: {
  type: "CUSTOMER" | "SUPPLIER";
  partner?: DocHeaderPartner;
  partnerId: string;
  setPartnerId: (id: string) => void;
  branchId: string;
  setBranchId: (id: string) => void;
  branches?: Array<{ id: string; name: string }>;
  extraLeft?: React.ReactNode;
  extraRight?: React.ReactNode;
}) {
  const [q, setQ] = useState(partner?.name ?? "");
  const [showDrop, setShowDrop] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { if (partner) setQ(partner.name); }, [partner?.id]);

  const { data: results = [] } = useQuery<DocHeaderPartner[]>({
    queryKey: ["partner-search", type, q],
    queryFn: () => api.get(`/business-partners?type=${type}&search=${encodeURIComponent(q)}&limit=20`).then(r => r.data.data),
    enabled: q.length >= 1,
  });

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setShowDrop(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const label = type === "CUSTOMER" ? "Customer" : "Supplier";

  return (
    <div className="border-b border-gray-200 px-6 py-4 bg-white">
      <div className="grid grid-cols-12 gap-x-4 gap-y-3">
        {/* Partner search */}
        <div className="col-span-5">
          <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
          <div ref={ref} className="relative flex gap-2">
            <input
              className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400"
              placeholder={`Code, name or phone, then Enter`}
              value={q}
              onChange={e => { setQ(e.target.value); setShowDrop(true); if (!e.target.value) setPartnerId(""); }}
              onFocus={() => q.length >= 1 && setShowDrop(true)}
            />
            <button type="button" onClick={() => setShowDrop(v => !v)}
              className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">Search</button>
            {showDrop && results.length > 0 && (
              <div className="absolute z-50 top-full left-0 mt-1 w-80 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                {results.map(c => (
                  <div key={c.id}
                    className="px-3 py-2 hover:bg-teal-50 cursor-pointer text-sm border-b border-gray-100 last:border-0"
                    onMouseDown={() => { setPartnerId(c.id); setQ(c.name); setShowDrop(false); }}>
                    <span className="font-mono text-xs text-gray-400 mr-2">{c.code}</span>
                    <span className="font-medium">{c.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Partner name */}
        <div className="col-span-4">
          <label className="block text-xs font-medium text-gray-500 mb-1">{label} name</label>
          <div className="border border-gray-100 rounded-lg px-3 py-1.5 text-sm text-gray-800 bg-gray-50 font-semibold min-h-[34px]">
            {partner?.name ?? (partnerId ? "…" : <span className="text-gray-400 font-normal">No {label.toLowerCase()} selected</span>)}
          </div>
        </div>

        {/* Branch */}
        <div className="col-span-3">
          <label className="block text-xs font-medium text-gray-500 mb-1">Branch *</label>
          <select value={branchId} onChange={e => setBranchId(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-400">
            {(branches ?? []).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>

        {/* Partner detail row */}
        {partner && (
          <>
            <div className="col-span-2">
              <label className="block text-xs text-gray-400 mb-0.5">Code</label>
              <div className="text-sm font-mono text-gray-700">{partner.code}</div>
            </div>
            {partner.phone && (
              <div className="col-span-3">
                <label className="block text-xs text-gray-400 mb-0.5">Phone</label>
                <div className="text-sm text-gray-700">{partner.phone}</div>
              </div>
            )}
          </>
        )}

        {extraLeft && <div className="col-span-5">{extraLeft}</div>}
        {extraRight && <div className="col-span-7">{extraRight}</div>}
      </div>
    </div>
  );
}
