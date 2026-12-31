import { useState, useRef, useCallback, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search, Plus, Minus, Trash2, CreditCard, Printer, X, ShoppingCart,
  ChevronLeft, User, Smartphone, CheckCircle2, AlertCircle, RefreshCw,
  PauseCircle, PlayCircle, Tag, Layers, Clock, Shield,
} from "lucide-react";
import { Button, Input, Select, Badge, Spinner, useToast, Field, Dialog } from "@/components/ui";
import api from "@/lib/api";
import type { Item, BusinessPartner, Invoice } from "@/lib/api";
import { fmt, fmtDate } from "@/lib/utils";
import { Link } from "react-router-dom";
import { printSalesInvoiceThermal, printSalesInvoiceA4 } from "@/lib/printTemplates";
import { usePrintSettings } from "@/hooks/usePrintSettings";

// ─── Types ───────────────────────────────────────────────────────────────────

interface UomOption { id: string; code: string; name: string; factor: number; }

interface CartItem {
  itemId: string; name: string; itemCode: string; genericName?: string;
  uomId: string; uom: string; uomFactor: number; uomOptions: UomOption[];
  basePrice: number; insurancePrice: number; costPrice: number;
  quantity: number; unitPrice: number; discount: number;
  taxRate: number; taxAmount: number; lineTotal: number;
  requirePrescription: boolean; batchNo?: string;
  stockOnHand: number;
}

interface HeldSale {
  id: string; label: string; savedAt: number;
  customerId: string; customerName: string;
  cart: CartItem[]; total: number;
  prescriptionNo: string; doctorName: string;
}

const HELD_KEY = "pharmacy-pos-held-v1";

function loadHeld(): HeldSale[] {
  try { return JSON.parse(localStorage.getItem(HELD_KEY) ?? "[]"); } catch { return []; }
}
function saveHeld(list: HeldSale[]) { localStorage.setItem(HELD_KEY, JSON.stringify(list)); }

// ─── Calculations ─────────────────────────────────────────────────────────────

function calcLine(item: CartItem) {
  const gross = item.quantity * item.unitPrice;
  const discAmt = gross * (item.discount / 100);
  const taxable = gross - discAmt;
  const taxAmount = taxable * (item.taxRate / 100);
  const lineTotal = taxable + taxAmount;
  return { taxAmount, lineTotal };
}

// ─── Category tiles ───────────────────────────────────────────────────────────

function CategoryTiles({ activeId, onSelect }: { activeId: string; onSelect: (id: string) => void }) {
  const { data: cats = [] } = useQuery<any[]>({
    queryKey: ["item-categories"],
    queryFn: () => api.get("/items/meta/categories").then(r => r.data),
    staleTime: 5 * 60 * 1000,
  });

  const totalCount = cats.reduce((s: number, c: any) => s + (c._count?.items ?? 0), 0);

  const chipBase = "flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold border-2 transition-colors min-h-[2.75rem] select-none whitespace-nowrap";
  const chipActive = "bg-primary text-white border-primary shadow-sm";
  const chipIdle = "bg-white border-gray-200 text-gray-700 hover:border-primary hover:text-primary";

  return (
    <div className="flex gap-2 overflow-x-auto scrollbar-none pb-1">
      <button
        onClick={() => onSelect("")}
        className={`${chipBase} ${!activeId ? chipActive : chipIdle}`}
      >
        All ({totalCount})
      </button>
      {cats.map((c: any) => {
        const count = c._count?.items ?? 0;
        const active = c.id === activeId;
        return (
          <button
            key={c.id}
            onClick={() => onSelect(active ? "" : c.id)}
            className={`${chipBase} ${active ? chipActive : chipIdle}`}
          >
            {c.name} ({count})
          </button>
        );
      })}
    </div>
  );
}

// ─── Item Search ──────────────────────────────────────────────────────────────

function ItemSearch({ onSelect, categoryId }: { onSelect: (item: Item) => void; categoryId: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const enabled = q.length >= 2 || !!categoryId;
  const { data: results = [], isFetching } = useQuery<any[]>({
    queryKey: ["item-search", q, categoryId],
    queryFn: () => api.get("/items/search", { params: { q: q || undefined, categoryId: categoryId || undefined } }).then(r => r.data),
    enabled,
  });

  useEffect(() => { if (enabled) setOpen(true); }, [enabled]);
  useEffect(() => { if (categoryId) setOpen(true); }, [categoryId]);

  return (
    <div className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        {isFetching && <Spinner className="absolute right-3 top-2.5 h-4 w-4" />}
        <Input
          ref={inputRef}
          className="pl-9 pr-9 h-10 text-base"
          placeholder="Search drug name, code, barcode…"
          value={q}
          onChange={e => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => { if (enabled) setOpen(true); }}
          autoFocus
        />
      </div>
      {open && enabled && (
        <div className="absolute z-20 w-full mt-1 bg-white border rounded-xl shadow-lg max-h-80 overflow-y-auto">
          {results.length === 0 && !isFetching && (
            <p className="text-sm text-muted-foreground text-center py-4">No items found</p>
          )}
          {results.map((item: any) => {
            const inStock = (item.stockOnHand ?? 0) > 0;
            return (
              <button
                key={item.id}
                className="w-full text-left px-4 py-3 hover:bg-muted/50 flex items-center justify-between gap-4 border-b last:border-0"
                onClick={() => { onSelect(item); setQ(""); setOpen(false); }}
              >
                <div className="min-w-0">
                  <p className="font-medium text-sm truncate">{item.name}</p>
                  <p className="text-xs text-muted-foreground">{item.genericName ?? item.code} · {item.uom?.code}</p>
                </div>
                <div className="text-right shrink-0 space-y-0.5">
                  <p className="font-semibold text-sm">KES {fmt(item.sellingPrice)}</p>
                  <div className="flex gap-1 justify-end items-center">
                    <span className={`text-xs font-mono px-1.5 py-0.5 rounded ${inStock ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                      {item.stockOnHand ?? 0} {item.uom?.code}
                    </span>
                    {item.requirePrescription && <Badge variant="warning" className="text-xs">Rx</Badge>}
                    {item.isControlled && <Badge variant="destructive" className="text-xs">CD</Badge>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {open && enabled && (
        <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
      )}
    </div>
  );
}

// ─── Receipt Print ────────────────────────────────────────────────────────────

function ReceiptPrint({ invoice, settings }: { invoice: Invoice; settings: Record<string, string> }) {
  const lines = invoice.items ?? [];
  const pharmacyName = settings["pharmacy_name"] ?? "PHARMACY POS";
  const phone = settings["phone"] ?? "";
  const address = settings["address"] ?? "";
  const pin = settings["kra_pin"] ?? "";
  const email = settings["email"] ?? "";
  const mpesaTill = settings["branch_mpesa_till"] ?? "";

  return (
    <div className="font-mono text-xs space-y-1 p-4 max-w-xs mx-auto print-receipt">
      <div className="text-center space-y-0.5 border-b pb-2 mb-2">
        <p className="text-sm font-bold">{pharmacyName}</p>
        {address && <p>{address}</p>}
        {phone && <p>Tel: {phone}</p>}
        {email && <p>{email}</p>}
        {mpesaTill && <p>M-Pesa Till: {mpesaTill}</p>}
        {pin && <p>PIN: {pin}</p>}
      </div>
      <div className="flex justify-between"><span>Receipt:</span><span>{invoice.invoiceNo}</span></div>
      <div className="flex justify-between"><span>Date:</span><span>{fmtDate(invoice.date)}</span></div>
      {invoice.customer && <div className="flex justify-between"><span>Customer:</span><span>{invoice.customer.name}</span></div>}
      {invoice.prescriptionNo && <div className="flex justify-between"><span>Rx No:</span><span>{invoice.prescriptionNo}</span></div>}
      <div className="border-t border-dashed mt-2 pt-2 space-y-1">
        {lines.map((l, i) => (
          <div key={i}>
            <p className="font-semibold">{l.item?.name ?? (l as any).itemName ?? l.itemId}</p>
            <div className="flex justify-between">
              <span>{l.quantity} × KES {fmt(l.unitPrice)}</span>
              <span>KES {fmt(l.lineTotal)}</span>
            </div>
            {l.discount > 0 && <div className="flex justify-between text-muted-foreground"><span>  Disc {l.discount}%</span><span>-KES {fmt(l.quantity * l.unitPrice * l.discount / 100)}</span></div>}
            {(l as any).batchNo && <p className="text-muted-foreground">  Batch: {(l as any).batchNo}</p>}
          </div>
        ))}
      </div>
      <div className="border-t border-dashed mt-2 pt-2 space-y-0.5">
        <div className="flex justify-between"><span>Subtotal</span><span>KES {fmt(invoice.subTotal)}</span></div>
        {invoice.discount > 0 && <div className="flex justify-between"><span>Line Disc</span><span>-KES {fmt(invoice.discount)}</span></div>}
        {(invoice as any).invoiceDiscount > 0 && <div className="flex justify-between"><span>Invoice Disc</span><span>-KES {fmt((invoice as any).invoiceDiscount)}</span></div>}
        {invoice.taxAmount > 0 && <div className="flex justify-between"><span>VAT 16%</span><span>KES {fmt(invoice.taxAmount)}</span></div>}
        <div className="flex justify-between font-bold text-sm"><span>TOTAL</span><span>KES {fmt(invoice.total)}</span></div>
        <div className="flex justify-between"><span>Paid</span><span>KES {fmt(invoice.paid)}</span></div>
        {(invoice.payments ?? []).map((p, i) => (
          <div key={i} className="flex justify-between text-muted-foreground">
            <span>{p.method}{(p as any).claimNo ? ` (${(p as any).claimNo})` : ""}</span><span>KES {fmt(p.amount)}</span>
          </div>
        ))}
        {invoice.total - invoice.paid > 0 && (
          <div className="flex justify-between font-semibold text-red-600"><span>Balance</span><span>KES {fmt(invoice.total - invoice.paid)}</span></div>
        )}
        {invoice.paid - invoice.total > 0.005 && (
          <div className="flex justify-between font-semibold text-green-700"><span>Change</span><span>KES {fmt(invoice.paid - invoice.total)}</span></div>
        )}
      </div>
      <p className="text-center border-t pt-2 mt-2">Thank you! Come again.</p>
    </div>
  );
}

// ─── M-Pesa Panel ─────────────────────────────────────────────────────────────

type StkStatus = "idle" | "sending" | "waiting" | "success" | "failed";

function MpesaPanel({ amount, reference, onConfirmed }: {
  amount: number; reference: string; onConfirmed: (ref: string) => void;
}) {
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<StkStatus>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [manualRef, setManualRef] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopPolling = () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  useEffect(() => () => stopPolling(), []);

  const sendSTK = async () => {
    if (!phone.match(/^(07|01|2547|2541|\+2547|\+2541)\d{7,8}$/)) { setErrorMsg("Enter a valid Safaricom number"); return; }
    setStatus("sending"); setErrorMsg("");
    try {
      const res = await api.post("/mpesa/stk-push", { phone, amount: Math.ceil(amount), reference });
      setStatus("waiting");
      pollRef.current = setInterval(async () => {
        try {
          const r = await api.get(`/mpesa/status/${res.data.checkoutRequestId}`);
          if (r.data.status === "SUCCESS") { stopPolling(); setStatus("success"); onConfirmed(r.data.mpesaRef ?? ""); }
          else if (r.data.status === "FAILED" || r.data.status === "CANCELLED") { stopPolling(); setStatus("failed"); setErrorMsg(r.data.resultDesc ?? "Payment not completed"); }
        } catch {}
      }, 3000);
      setTimeout(() => { if (pollRef.current) { stopPolling(); setStatus("failed"); setErrorMsg("Payment timed out. Enter the M-Pesa code manually."); } }, 120000);
    } catch (e: any) { setStatus("failed"); setErrorMsg(e.message ?? "Failed to send STK Push"); }
  };

  const confirmManual = () => { if (!manualRef.trim()) return; onConfirmed(manualRef.trim()); setStatus("success"); };

  return (
    <div className="mt-1 ml-1 p-3 bg-green-50 border border-green-200 rounded-lg space-y-2">
      {status === "idle" && (
        <div className="flex gap-2">
          <div className="flex-1">
            <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="0712 345 678" className="h-8 text-sm" />
            {errorMsg && <p className="text-xs text-red-500 mt-0.5">{errorMsg}</p>}
          </div>
          <Button size="sm" className="bg-green-600 hover:bg-green-700 h-8 gap-1.5" onClick={sendSTK}><Smartphone className="h-3.5 w-3.5" />STK Push</Button>
        </div>
      )}
      {status === "sending" && <div className="flex items-center gap-2 text-sm text-gray-600"><Spinner className="h-4 w-4" /> Sending…</div>}
      {status === "waiting" && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm text-green-700 font-medium"><RefreshCw className="h-4 w-4 animate-spin" />Waiting for customer…</div>
          <div className="flex gap-2">
            <Input value={manualRef} onChange={e => setManualRef(e.target.value)} placeholder="Or enter M-Pesa code manually" className="h-8 text-sm flex-1" />
            <Button size="sm" variant="outline" className="h-8" onClick={confirmManual} disabled={!manualRef.trim()}>Confirm</Button>
          </div>
          <button className="text-xs text-gray-400 hover:text-gray-600" onClick={() => { stopPolling(); setStatus("idle"); }}>Cancel</button>
        </div>
      )}
      {status === "success" && <div className="flex items-center gap-2 text-sm text-green-700 font-semibold"><CheckCircle2 className="h-4 w-4" />M-Pesa confirmed</div>}
      {status === "failed" && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-sm text-red-600"><AlertCircle className="h-4 w-4 shrink-0" />{errorMsg}</div>
          <div className="flex gap-2">
            <Input value={manualRef} onChange={e => setManualRef(e.target.value)} placeholder="Enter M-Pesa code manually" className="h-8 text-sm flex-1" />
            <Button size="sm" className="h-8" onClick={confirmManual} disabled={!manualRef.trim()}>Confirm</Button>
          </div>
          <button className="text-xs text-primary hover:underline" onClick={() => { setStatus("idle"); setErrorMsg(""); }}>Try again</button>
        </div>
      )}
    </div>
  );
}

// ─── Cashier Shift Modal ──────────────────────────────────────────────────────

function TillSessionModal({ branchId, onOpened }: { branchId: string; onOpened: () => void }) {
  const { toast } = useToast();
  const [float, setFloat] = useState("0");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  const open = async () => {
    setLoading(true);
    try {
      await api.post("/cashier/shifts/open", { branchId, openingBalance: parseFloat(float) || 0, notes });
      onOpened();
    } catch (e: any) { toast(e.message, "error"); }
    setLoading(false);
  };

  return (
    <Dialog open onClose={() => {}} title="Open Cash Till" className="max-w-sm">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Start a new cashier shift. Enter the opening cash float amount in the till.</p>
        <Field label="Opening Float (KES)">
          <Input type="number" min="0" step="100" value={float} onChange={e => setFloat(e.target.value)} autoFocus />
        </Field>
        <Field label="Notes (optional)">
          <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Morning shift, John" />
        </Field>
        <Button className="w-full" size="lg" onClick={open} loading={loading}>Open Till</Button>
      </div>
    </Dialog>
  );
}

function CloseTillModal({ shift, onClosed }: { shift: any; onClosed: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [closing, setClosing] = useState("0");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  const close = async () => {
    setLoading(true);
    try {
      await api.put(`/cashier/shifts/${shift.id}/close`, { closingBalance: parseFloat(closing) || 0, notes });
      qc.invalidateQueries({ queryKey: ["cashier-shift"] });
      onClosed();
    } catch (e: any) { toast(e.message, "error"); }
    setLoading(false);
  };

  return (
    <Dialog open onClose={onClosed} title="Close Cash Till">
      <div className="space-y-4">
        <div className="rounded-lg bg-muted/30 border p-3 text-sm space-y-1">
          <div className="flex justify-between"><span className="text-muted-foreground">Opened at</span><span>{new Date(shift.openedAt).toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" })}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Opening float</span><span>KES {fmt(shift.openingBalance)}</span></div>
        </div>
        <Field label="Closing Cash Count (KES)">
          <Input type="number" min="0" step="100" value={closing} onChange={e => setClosing(e.target.value)} autoFocus />
        </Field>
        <Field label="Notes (optional)">
          <Input value={notes} onChange={e => setNotes(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClosed}>Cancel</Button>
          <Button className="flex-1" onClick={close} loading={loading}>Close Till</Button>
        </div>
      </div>
    </Dialog>
  );
}

// ─── Void Sale Modal ──────────────────────────────────────────────────────────

function VoidModal({ invoice, onVoided, onClose }: { invoice: Invoice; onVoided: () => void; onClose: () => void }) {
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  const doVoid = async () => {
    setLoading(true);
    try {
      await api.post(`/sales/${invoice.id}/void`, { reason });
      toast(`${invoice.invoiceNo} voided`, "success");
      onVoided();
    } catch (e: any) { toast(e.message, "error"); }
    setLoading(false);
  };

  return (
    <Dialog open onClose={onClose} title="Void Sale" className="max-w-sm">
      <div className="space-y-4">
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
          Voiding <strong>{invoice.invoiceNo}</strong> (KES {fmt(invoice.total)}) will reverse all stock and cannot be undone.
        </div>
        <Field label="Reason">
          <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Customer returned, duplicate entry…" autoFocus />
        </Field>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" className="flex-1" onClick={doVoid} loading={loading} disabled={!reason.trim()}>Void Sale</Button>
        </div>
      </div>
    </Dialog>
  );
}

// ─── Main POS Screen ──────────────────────────────────────────────────────────

export default function POSScreen() {
  const { toast } = useToast();
  const qc = useQueryClient();

  // Cart state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerId, setCustomerId] = useState<string>("");
  const [prescriptionNo, setPrescriptionNo] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);
  const [insuranceMode, setInsuranceMode] = useState(false);
  const [categoryId, setCategoryId] = useState("");

  // Payment state
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payments, setPayments] = useState<{ method: string; amount: number; mpesaRef?: string; cardRef?: string; claimNo?: string; memberNo?: string; insuranceId?: string }[]>([{ method: "CASH", amount: 0 }]);

  // Post-sale state
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);

  // Hold/Resume state
  const [held, setHeld] = useState<HeldSale[]>(loadHeld);
  const [heldOpen, setHeldOpen] = useState(false);

  // Duplicate-item highlight
  const [highlightedIdx, setHighlightedIdx] = useState<number | null>(null);
  const cartRef = useRef<CartItem[]>([]);
  const cartItemRefs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => { cartRef.current = cart; }, [cart]);
  useEffect(() => {
    if (highlightedIdx === null) return;
    cartItemRefs.current[highlightedIdx]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const t = setTimeout(() => setHighlightedIdx(null), 2000);
    return () => clearTimeout(t);
  }, [highlightedIdx]);

  // Cashier shift
  const [showCloseTill, setShowCloseTill] = useState(false);
  const [tillJustOpened, setTillJustOpened] = useState(false);

  // Queries
  const { data: customers } = useQuery<{ data: BusinessPartner[] }>({
    queryKey: ["customers-select"],
    queryFn: () => api.get("/business-partners", { params: { type: "CUSTOMER", limit: 500 } }).then(r => r.data),
  });
  const { data: branches = [] } = useQuery({ queryKey: ["branches"], queryFn: () => api.get("/branches").then(r => r.data) });
  const defaultBranch = (branches as any[])[0];

  const { data: shift, refetch: refetchShift } = useQuery({
    queryKey: ["cashier-shift"],
    queryFn: () => api.get("/cashier/shifts/current", { params: { branchId: defaultBranch?.id } }).then(r => r.data).catch(() => null),
    enabled: !!defaultBranch?.id,
    refetchInterval: 60000,
  });

  const { data: settings = {} } = useQuery<Record<string, string>>({
    queryKey: ["settings-map"],
    queryFn: () => api.get("/settings").then(r => Object.fromEntries((r.data as any[]).map((s: any) => [s.key, s.value]))),
    staleTime: 10 * 60 * 1000,
  });

  const ps = usePrintSettings();

  // Fetch full invoice (with item details + batch) after a sale is posted
  const { data: fullReceiptInvoice } = useQuery<Invoice>({
    queryKey: ["pos-receipt-invoice", receiptInvoice?.id],
    queryFn: () => api.get(`/sales/${receiptInvoice!.id}`).then(r => r.data),
    enabled: !!receiptInvoice?.id,
    staleTime: Infinity,
  });

  const needsPrescription = cart.some(c => c.requirePrescription);

  // Customer markup
  const selectedCustomer = customers?.data?.find(c => c.id === customerId);
  const customerMarkup = (selectedCustomer?.useMarkup && selectedCustomer?.markup) ? selectedCustomer.markup : 0;

  // Totals
  const subTotal = cart.reduce((s, c) => s + c.quantity * c.unitPrice, 0);
  const lineDiscountTotal = cart.reduce((s, c) => s + (c.quantity * c.unitPrice * c.discount / 100), 0);
  const taxTotal = cart.reduce((s, c) => s + c.taxAmount, 0);
  const grandTotal = Math.max(0, subTotal - lineDiscountTotal + taxTotal - invoiceDiscount);
  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
  const change = totalPaid - grandTotal;

  // Per-item validation errors — computed before the user can proceed
  const itemErrors: Record<number, string[]> = {};
  cart.forEach((item, idx) => {
    const errs: string[] = [];
    if (item.quantity <= 0) errs.push("Quantity must be at least 1");
    if (item.unitPrice <= 0) errs.push("Price cannot be zero");
    if (item.stockOnHand === 0) errs.push("No stock available for this batch");
    else if (item.quantity > item.stockOnHand) errs.push(`Only ${item.stockOnHand} in stock`);
    if (customerMarkup > 0 && item.costPrice > 0) {
      const minPrice = item.costPrice * item.uomFactor * (1 + customerMarkup / 100);
      if (item.unitPrice < minPrice) errs.push(`Below customer min (KES ${minPrice.toFixed(2)})`);
    }
    if (errs.length) itemErrors[idx] = errs;
  });
  const prescriptionError = needsPrescription && !prescriptionNo.trim() ? "Rx number is required for items in this sale" : null;
  const hasCartErrors = Object.keys(itemErrors).length > 0 || !!prescriptionError;
  const posPaymentsEnabled = defaultBranch?.posPaymentsEnabled !== false;
  const hasPaymentRefErrors = payments.some(p => p.method === "CARD" && p.amount > 0 && !p.cardRef?.trim());

  // Add item to cart
  const addItem = useCallback((item: any) => {
    const existing = cartRef.current.findIndex(c => c.itemId === item.id && c.uomId === item.uom?.id);
    if (existing >= 0) {
      setHighlightedIdx(existing);
      return;
    }
    const uomOptions: UomOption[] = [{ id: item.uom?.id ?? "", code: item.uom?.code ?? "", name: item.uom?.name ?? "", factor: 1 }];
    if (item.uomGroup) {
      (item.uomGroup.lines ?? []).forEach((l: any) => {
        if (l.uomId !== item.uom?.id) uomOptions.push({ id: l.uomId, code: l.uom.code, name: l.uom.name, factor: l.factor });
      });
    }
    const rawPrice = insuranceMode && item.insurancePrice > 0 ? item.insurancePrice : item.sellingPrice;
    const minPrice = customerMarkup > 0 && item.avgCostPrice > 0 ? item.avgCostPrice * (1 + customerMarkup / 100) : 0;
    const basePrice = minPrice > rawPrice ? minPrice : rawPrice;
    const taxRate = item.taxGroup?.rate ?? 0;
    const taxAmount = 1 * basePrice * (taxRate / 100);
    const lineTotal = 1 * basePrice + taxAmount;
    setCart(prev => [...prev, {
      itemId: item.id, name: item.name, itemCode: item.code ?? "", genericName: item.genericName,
      uomId: item.uom?.id ?? "", uom: item.uom?.code ?? "", uomFactor: 1, uomOptions,
      basePrice: item.sellingPrice, insurancePrice: item.insurancePrice ?? 0,
      costPrice: item.avgCostPrice ?? 0,
      quantity: 1, unitPrice: basePrice, discount: 0,
      taxRate, taxAmount, lineTotal,
      requirePrescription: item.requirePrescription,
      stockOnHand: item.stockOnHand ?? 0,
    }]);
  }, [insuranceMode, customerMarkup]);

  const updateQty = (idx: number, qty: number) => {
    const safe = Math.max(1, qty);
    setCart(prev => { const u = [...prev]; const c = u[idx]; u[idx] = { ...c, quantity: safe, ...calcLine({ ...c, quantity: safe }) }; return u; });
  };

  const updatePrice = (idx: number, price: number) => {
    setCart(prev => { const u = [...prev]; const c = u[idx]; u[idx] = { ...c, unitPrice: price, ...calcLine({ ...c, unitPrice: price }) }; return u; });
  };

  const updateDiscount = (idx: number, disc: number) => {
    setCart(prev => { const u = [...prev]; const c = u[idx]; u[idx] = { ...c, discount: disc, ...calcLine({ ...c, discount: disc }) }; return u; });
  };

  const updateUom = (idx: number, uomId: string) => {
    setCart(prev => {
      const u = [...prev]; const c = u[idx];
      const opt = c.uomOptions.find(o => o.id === uomId);
      if (!opt) return prev;
      const rawPrice = +(c.basePrice * opt.factor).toFixed(2);
      const minP = customerMarkup > 0 && c.costPrice > 0 ? +(c.costPrice * opt.factor * (1 + customerMarkup / 100)).toFixed(2) : 0;
      const newPrice = minP > rawPrice ? minP : rawPrice;
      u[idx] = { ...c, uomId, uom: opt.code, uomFactor: opt.factor, unitPrice: newPrice, ...calcLine({ ...c, uomId, uom: opt.code, uomFactor: opt.factor, unitPrice: newPrice }) };
      return u;
    });
  };

  // Toggle insurance mode — switches all prices
  const toggleInsurance = () => {
    const next = !insuranceMode;
    setInsuranceMode(next);
    setCart(prev => prev.map(c => {
      const newPrice = next && c.insurancePrice > 0 ? c.insurancePrice : c.basePrice;
      return { ...c, unitPrice: newPrice, ...calcLine({ ...c, unitPrice: newPrice }) };
    }));
  };

  // Hold & resume
  const holdSale = () => {
    if (cart.length === 0) return;
    const id = Date.now().toString();
    const customerName = (customers as any)?.data?.find((c: any) => c.id === customerId)?.name ?? "Walk-In";
    const item: HeldSale = { id, label: `${customerName} · ${cart.length} item${cart.length > 1 ? "s" : ""} · KES ${fmt(grandTotal)}`, savedAt: Date.now(), customerId, customerName, cart, total: grandTotal, prescriptionNo, doctorName };
    const updated = [item, ...held];
    setHeld(updated);
    saveHeld(updated);
    setCart([]); setCustomerId(""); setPrescriptionNo(""); setDoctorName(""); setInvoiceDiscount(0);
    toast("Sale held", "success");
  };

  const resumeSale = (item: HeldSale) => {
    if (cart.length > 0 && !confirm("Replace current cart with held sale?")) return;
    setCart(item.cart); setCustomerId(item.customerId); setPrescriptionNo(item.prescriptionNo); setDoctorName(item.doctorName);
    const updated = held.filter(h => h.id !== item.id);
    setHeld(updated); saveHeld(updated);
    setHeldOpen(false);
    toast("Sale resumed", "success");
  };

  const discardHeld = (id: string) => {
    const updated = held.filter(h => h.id !== id);
    setHeld(updated); saveHeld(updated);
  };

  // Submit sale
  const submitSale = useMutation({
    mutationFn: () => api.post("/sales", {
      customerId: customerId || undefined,
      branchId: defaultBranch?.id,
      prescriptionNo: prescriptionNo || undefined,
      doctorName: doctorName || undefined,
      invoiceDiscount: invoiceDiscount > 0 ? invoiceDiscount : undefined,
      items: cart.map(c => ({ itemId: c.itemId, uomId: c.uomId, uomFactor: c.uomFactor ?? 1, quantity: c.quantity, unitPrice: c.unitPrice, discount: c.discount, taxRate: c.taxRate, batchNo: c.batchNo })),
      payments: payments.filter(p => p.amount > 0).map(p => ({
        method: p.method, amount: p.amount,
        mpesaRef: p.mpesaRef,
        chequeNo: p.cardRef,
        claimNo: p.claimNo, memberNo: p.memberNo, insuranceId: p.insuranceId,
      })),
    }).then(r => r.data as Invoice),
    onSuccess: (inv) => {
      setReceiptInvoice(inv);
      setCart([]); setPayments([{ method: "CASH", amount: 0 }]);
      setCustomerId(""); setPrescriptionNo(""); setDoctorName(""); setInvoiceDiscount(0);
      setPaymentOpen(false); setInsuranceMode(false);
      toast("Sale posted — " + inv.invoiceNo, "success");
    },
    onError: (e: Error) => toast(e.message, "error"),
  });

  const showTillModal = !!defaultBranch?.id && !shift && !tillJustOpened;

  // ─── Receipt view ────────────────────────────────────────────────────────────
  if (receiptInvoice) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-4">
        {voidOpen && (
          <VoidModal
            invoice={receiptInvoice}
            onVoided={() => { setVoidOpen(false); setReceiptInvoice(null); }}
            onClose={() => setVoidOpen(false)}
          />
        )}
        <div className="bg-white rounded-xl border shadow-lg overflow-hidden">
          <div className="bg-primary text-white px-6 py-3 flex items-center justify-between">
            <span className="font-semibold">Sale Complete</span>
            <Badge variant="outline" className="border-white/40 text-white">{receiptInvoice.invoiceNo}</Badge>
          </div>
          <ReceiptPrint invoice={fullReceiptInvoice ?? receiptInvoice} settings={settings} />
          <div className="p-4 border-t flex gap-3 justify-center flex-wrap">
            <Button variant="outline" onClick={() => printSalesInvoiceThermal(fullReceiptInvoice ?? receiptInvoice, ps)}><Printer className="h-4 w-4" />Print</Button>
            <Button variant="outline" onClick={() => printSalesInvoiceA4(fullReceiptInvoice ?? receiptInvoice, ps)}><Printer className="h-4 w-4" />A4</Button>
            <Button variant="outline" className="text-red-600 border-red-200 hover:bg-red-50" onClick={() => setVoidOpen(true)}>
              <X className="h-4 w-4" />Void Sale
            </Button>
            <Button onClick={() => setReceiptInvoice(null)}><ShoppingCart className="h-4 w-4" />New Sale</Button>
          </div>
        </div>
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1">
          <ChevronLeft className="h-4 w-4" />Dashboard
        </Link>
      </div>
    );
  }

  // ─── Main POS layout ─────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Till open modal */}
      {showTillModal && (
        <TillSessionModal
          branchId={defaultBranch.id}
          onOpened={() => { setTillJustOpened(true); refetchShift(); }}
        />
      )}
      {showCloseTill && shift && (
        <CloseTillModal shift={shift} onClosed={() => { setShowCloseTill(false); refetchShift(); }} />
      )}

      {/* Top bar */}
      <div className="bg-white border-b px-4 py-3 flex items-center gap-4 no-print">
        <Link to="/" className="text-muted-foreground hover:text-foreground"><ChevronLeft className="h-5 w-5" /></Link>
        <h1 className="font-bold text-lg">Point of Sale</h1>
        {needsPrescription && <Badge variant="warning" className="hidden sm:flex">Rx required</Badge>}
        <div className="ml-auto flex items-center gap-2">
          {shift ? (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">
                <Clock className="h-3.5 w-3.5" />
                Shift open · KES {fmt(shift.openingBalance)} float
              </div>
              <Button size="sm" variant="outline" onClick={() => setShowCloseTill(true)}>Close Till</Button>
            </div>
          ) : (
            <div className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">No shift open</div>
          )}
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left — search + cart */}
        <div className="flex-1 flex flex-col p-4 gap-3 overflow-hidden">
          {/* Customer + insurance toggle */}
          <div className="flex gap-2 items-center bg-white rounded-xl border p-3">
            <User className="h-4 w-4 text-muted-foreground shrink-0" />
            <Select className="flex-1" value={customerId} onChange={e => setCustomerId(e.target.value)}>
              <option value="">Walk-In Customer</option>
              {(customers as any)?.data?.map((c: BusinessPartner) => (
                <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
              ))}
            </Select>
            <button
              onClick={toggleInsurance}
              className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors ${insuranceMode ? "bg-blue-600 text-white border-blue-600" : "text-blue-600 border-blue-200 hover:bg-blue-50"}`}
              title="Insurance mode: switches prices to insurance tariff"
            >
              <Shield className="h-3.5 w-3.5" />Insurance
            </button>
          </div>

          {/* Category tiles + search */}
          <div className="bg-white rounded-xl border p-3 space-y-2">
            <CategoryTiles activeId={categoryId} onSelect={setCategoryId} />
            <ItemSearch onSelect={addItem} categoryId={categoryId} />
          </div>

          {/* Cart items — 2-column grid */}
          <div className="flex-1 overflow-y-auto">
            {cart.length === 0 && (
              <div className="text-center py-16 text-muted-foreground">
                <ShoppingCart className="h-10 w-10 mx-auto mb-2 opacity-30" />
                <p>Search for items or select a category above</p>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {cart.map((item, idx) => {
                const errs = itemErrors[idx];
                const isHighlighted = highlightedIdx === idx;
                return (
                <div
                  key={item.itemId + idx}
                  ref={el => { cartItemRefs.current[idx] = el; }}
                  className={`bg-white rounded-xl border-2 p-3 flex flex-col gap-2 transition-all duration-300 ${errs ? "border-red-400 bg-red-50/30" : isHighlighted ? "border-amber-400 bg-amber-50 shadow-md scale-[1.01]" : "border-transparent border"}`}
                >
                  {/* Already-in-cart highlight banner */}
                  {isHighlighted && (
                    <div className="flex items-center gap-1.5 bg-amber-100 border border-amber-300 rounded-lg px-2.5 py-1.5">
                      <span className="text-xs font-semibold text-amber-700">Already in cart — adjust quantity below</span>
                    </div>
                  )}
                  {/* Error banner for this item */}
                  {errs && (
                    <div className="flex items-start gap-1.5 bg-red-100 border border-red-300 rounded-lg px-2.5 py-1.5">
                      <AlertCircle className="h-3.5 w-3.5 text-red-500 shrink-0 mt-0.5" />
                      <div className="text-xs text-red-700 font-medium space-y-0.5">
                        {errs.map((e, i) => <p key={i}>{e}</p>)}
                      </div>
                    </div>
                  )}
                  {/* Top row: name + total + delete */}
                  <div className="flex items-start gap-1.5">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm leading-tight truncate" title={item.name}>{item.name}</p>
                      <div className="flex gap-1 items-center mt-0.5 flex-wrap">
                        <span className="text-xs text-muted-foreground font-mono">{item.itemCode || item.uom}</span>
                        {item.requirePrescription && <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-1 rounded">Rx</span>}
                        {item.stockOnHand <= item.quantity && item.stockOnHand > 0 && <span className="text-[10px] font-bold bg-red-100 text-red-600 px-1 rounded">Low</span>}
                        {item.costPrice > 0 && item.unitPrice < item.costPrice && <span className="text-[10px] font-bold bg-red-100 text-red-600 px-1 rounded">↓Cost</span>}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-sm text-primary">KES {fmt(item.lineTotal)}</p>
                      {item.taxAmount > 0 && <p className="text-[10px] text-muted-foreground">VAT {fmt(item.taxAmount)}</p>}
                    </div>
                    <button onClick={() => setCart(p => p.filter((_, i) => i !== idx))}
                      className="shrink-0 text-gray-300 hover:text-red-500 transition-colors mt-0.5">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Qty stepper — large, prominent */}
                  <div className="flex items-stretch rounded-xl overflow-hidden border-2 border-primary/30 bg-primary/5 h-11 shadow-sm">
                    <button
                      onClick={() => updateQty(idx, item.quantity - 1)}
                      className="w-11 flex items-center justify-center bg-primary/10 hover:bg-primary/20 active:bg-primary/30 text-primary font-bold text-lg transition-colors shrink-0"
                    >
                      <Minus className="h-4 w-4 stroke-[2.5]" />
                    </button>
                    <input
                      type="number" min="1"
                      value={item.quantity}
                      onChange={e => { if (e.target.value !== "") updateQty(idx, parseFloat(e.target.value) || 1); }}
                      className="flex-1 min-w-0 text-center text-base font-bold bg-transparent border-x-2 border-primary/20 focus:outline-none focus:bg-white text-primary"
                    />
                    <button
                      onClick={() => updateQty(idx, item.quantity + 1)}
                      className="w-11 flex items-center justify-center bg-primary hover:bg-primary/90 active:bg-primary/80 text-white font-bold text-lg transition-colors shrink-0"
                    >
                      <Plus className="h-4 w-4 stroke-[2.5]" />
                    </button>
                  </div>

                  {/* Price + UOM + Discount row */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* UOM */}
                    {item.uomOptions.length > 1 && (
                      <select
                        className="h-9 text-sm font-medium border-2 border-blue-200 bg-blue-50 text-blue-700 rounded-lg px-2 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400 shrink-0"
                        value={item.uomId} onChange={e => updateUom(idx, e.target.value)}
                      >
                        {item.uomOptions.map(o => <option key={o.id} value={o.id}>{o.code} ×{o.factor}</option>)}
                      </select>
                    )}

                    {/* Price */}
                    <div className="flex items-center gap-1 flex-1 min-w-[100px] border-2 border-gray-200 rounded-lg bg-gray-50 px-2 h-9 focus-within:border-primary focus-within:bg-white transition-colors">
                      <span className="text-xs font-semibold text-gray-400 shrink-0">KES</span>
                      <input
                        type="number" min="0" step="0.01"
                        value={item.unitPrice}
                        onChange={e => updatePrice(idx, parseFloat(e.target.value) || 0)}
                        className="flex-1 min-w-0 text-sm font-semibold text-right bg-transparent focus:outline-none"
                      />
                    </div>

                    {/* Discount */}
                    <div className="flex items-center gap-1 border-2 border-amber-200 bg-amber-50 rounded-lg px-2 h-9 w-20 focus-within:border-amber-400 focus-within:bg-white transition-colors shrink-0">
                      <Tag className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      <input
                        type="number" min="0" max="100" step="1" placeholder="0"
                        value={item.discount || ""}
                        onChange={e => updateDiscount(idx, parseFloat(e.target.value) || 0)}
                        title="Discount %"
                        className="flex-1 min-w-0 w-0 text-sm font-semibold text-right bg-transparent focus:outline-none text-amber-700"
                      />
                      <span className="text-xs font-bold text-amber-500 shrink-0">%</span>
                    </div>
                  </div>

                  {item.discount > 0 && (
                    <p className="text-xs font-medium text-emerald-600 -mt-1">Saving KES {fmt(item.quantity * item.unitPrice * item.discount / 100)}</p>
                  )}
                  {/* Cost + margin display */}
                  {item.costPrice > 0 && (() => {
                    const costPerUom = item.costPrice * item.uomFactor;
                    const margin = item.unitPrice > 0 ? ((item.unitPrice - costPerUom) / costPerUom * 100) : 0;
                    const minPrice = customerMarkup > 0 ? costPerUom * (1 + customerMarkup / 100) : 0;
                    const belowMin = minPrice > 0 && item.unitPrice < minPrice;
                    return (
                      <div className="flex items-center gap-3 text-sm -mt-1 flex-wrap">
                        <span className="text-gray-500 font-medium">Cost: KES {fmt(costPerUom)}</span>
                        <span className={`font-semibold ${margin < 0 ? "text-red-500" : "text-gray-600"}`}>Margin: {margin.toFixed(1)}%</span>
                        {minPrice > 0 && <span className={`font-bold ${belowMin ? "text-red-600" : "text-blue-600"}`}>Min: KES {fmt(minPrice)}</span>}
                      </div>
                    );
                  })()}
                </div>
                );
              })}
            </div>
          </div>

          {/* Hold bar */}
          {cart.length > 0 && (
            <div className="flex gap-2 no-print">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={holdSale}>
                <PauseCircle className="h-4 w-4" />Hold Sale
              </Button>
              {held.length > 0 && (
                <Button variant="outline" size="sm" className="gap-1.5 text-amber-700 border-amber-300" onClick={() => setHeldOpen(true)}>
                  <PlayCircle className="h-4 w-4" />{held.length} Held
                </Button>
              )}
            </div>
          )}
          {cart.length === 0 && held.length > 0 && (
            <Button variant="outline" size="sm" className="gap-1.5 text-amber-700 border-amber-300 w-fit no-print" onClick={() => setHeldOpen(true)}>
              <PlayCircle className="h-4 w-4" />{held.length} Held Sale{held.length > 1 ? "s" : ""}
            </Button>
          )}
        </div>

        {/* Right panel — totals + payment */}
        <div className="w-80 bg-white border-l flex flex-col no-print">
          {needsPrescription && (
            <div className={`p-4 border-b space-y-3 ${prescriptionError ? "bg-amber-50 border-l-4 border-l-amber-400" : ""}`}>
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Prescription</p>
                {prescriptionError && <span className="text-xs text-amber-700 font-medium bg-amber-100 px-2 py-0.5 rounded-full">Required</span>}
              </div>
              <Field label="Rx Number">
                <Input value={prescriptionNo} onChange={e => setPrescriptionNo(e.target.value)} placeholder="Rx-12345"
                  className={prescriptionError ? "border-amber-400 focus:ring-amber-400" : ""} />
              </Field>
              <Field label="Doctor"><Input value={doctorName} onChange={e => setDoctorName(e.target.value)} placeholder="Dr. Omondi" /></Field>
            </div>
          )}

          <div className="p-4 border-b">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Order Summary</p>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span>Items</span><span>{cart.length}</span></div>
              <div className="flex justify-between"><span>Subtotal</span><span>KES {fmt(subTotal)}</span></div>
              {lineDiscountTotal > 0 && <div className="flex justify-between text-emerald-600"><span>Line Discounts</span><span>-KES {fmt(lineDiscountTotal)}</span></div>}
              <div className="flex justify-between text-muted-foreground"><span>VAT</span><span>KES {fmt(taxTotal)}</span></div>
              {/* Invoice-level discount */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Invoice Disc.</span>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground">KES</span>
                  <Input
                    type="number" min="0" step="10" className="h-7 w-24 text-sm text-right"
                    value={invoiceDiscount || ""}
                    placeholder="0"
                    onChange={e => setInvoiceDiscount(parseFloat(e.target.value) || 0)}
                  />
                </div>
              </div>
              <div className="flex justify-between font-bold text-base pt-2 border-t">
                <span>TOTAL</span>
                <span className="text-primary">KES {fmt(grandTotal)}</span>
              </div>
            </div>
          </div>

          <div className="p-4 flex flex-col gap-3 justify-end">
            {/* Validation error summary */}
            {cart.length > 0 && hasCartErrors && (
              <div className="bg-red-50 border border-red-300 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-red-700 font-semibold text-xs uppercase tracking-wide">
                  <AlertCircle className="h-3.5 w-3.5" />Fix before posting
                </div>
                {prescriptionError && (
                  <p className="text-xs text-red-600 flex items-start gap-1"><span className="text-red-400 shrink-0">•</span>{prescriptionError}</p>
                )}
                {Object.entries(itemErrors).map(([idxStr, errs]) => {
                  const item = cart[Number(idxStr)];
                  return errs.map((e, i) => (
                    <p key={`${idxStr}-${i}`} className="text-xs text-red-600 flex items-start gap-1">
                      <span className="text-red-400 shrink-0">•</span>
                      <span><span className="font-medium">{item.name.length > 20 ? item.name.slice(0, 20) + "…" : item.name}:</span> {e}</span>
                    </p>
                  ));
                })}
              </div>
            )}
            {posPaymentsEnabled ? (
              <Button size="lg" className="w-full" disabled={cart.length === 0 || hasCartErrors}
                onClick={() => { setPayments([{ method: "CASH", amount: grandTotal }]); setPaymentOpen(true); }}>
                <CreditCard className="h-4 w-4" />Proceed to Payment
              </Button>
            ) : (
              <Button size="lg" className="w-full" loading={submitSale.isPending} disabled={cart.length === 0 || hasCartErrors}
                onClick={() => { setPayments([]); submitSale.mutate(); }}>
                <CreditCard className="h-4 w-4" />Post Invoice
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Held sales panel */}
      <Dialog open={heldOpen} onClose={() => setHeldOpen(false)} title={`Held Sales (${held.length})`}>
        <div className="space-y-2">
          {held.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">No held sales</p>}
          {held.map(h => (
            <div key={h.id} className="flex items-center gap-3 border rounded-lg px-3 py-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{h.label}</p>
                <p className="text-xs text-muted-foreground">{new Date(h.savedAt).toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" })}</p>
              </div>
              <Button size="sm" onClick={() => resumeSale(h)}><PlayCircle className="h-3.5 w-3.5" />Resume</Button>
              <Button size="icon" variant="ghost" onClick={() => discardHeld(h.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
            </div>
          ))}
        </div>
      </Dialog>

      {/* Payment modal */}
      <Dialog open={paymentOpen} onClose={() => setPaymentOpen(false)} title="Payment" className="w-full max-w-md">
        <div className="space-y-4">
          <div className="bg-primary/10 rounded-lg p-3 text-center">
            <p className="text-xs text-muted-foreground">Amount Due</p>
            <p className="text-3xl font-bold text-primary">KES {fmt(grandTotal)}</p>
          </div>

          <div className="space-y-3">
            {payments.map((p, i) => (
              <div key={i}>
                <div className="flex gap-2 items-center">
                  <Select className="w-36" value={p.method}
                    onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, method: e.target.value, mpesaRef: undefined, claimNo: undefined, memberNo: undefined } : pp))}>
                    {["CASH", "MPESA", "INSURANCE", "CREDIT", "CHEQUE", "CARD"].map(m => <option key={m} value={m}>{m}</option>)}
                  </Select>
                  <Input type="number" className="flex-1" placeholder="Amount" min="0" step="0.01"
                    value={p.amount || ""}
                    onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, amount: parseFloat(e.target.value) || 0 } : pp))} />
                  {p.method === "MPESA" && p.mpesaRef && <span className="text-xs text-green-600 font-mono whitespace-nowrap">{p.mpesaRef}</span>}
                  {payments.length > 1 && (
                    <Button size="icon" variant="ghost" onClick={() => setPayments(prev => prev.filter((_, ii) => ii !== i))}><X className="h-4 w-4" /></Button>
                  )}
                </div>
                {p.method === "MPESA" && (
                  <MpesaPanel amount={p.amount || grandTotal} reference={`POS-${Date.now()}`}
                    onConfirmed={ref => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, mpesaRef: ref } : pp))} />
                )}
                {p.method === "CARD" && (
                  <div className="mt-1 ml-1">
                    <Input
                      placeholder="Card / POS terminal reference *"
                      value={p.cardRef ?? ""}
                      onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, cardRef: e.target.value } : pp))}
                      className={`text-sm ${(parseFloat(String(p.amount)) > 0 && !p.cardRef?.trim()) ? "border-red-400 bg-red-50" : ""}`}
                    />
                    {(parseFloat(String(p.amount)) > 0 && !p.cardRef?.trim()) && (
                      <p className="text-xs text-red-500 mt-0.5">Card reference is required</p>
                    )}
                  </div>
                )}
                {p.method === "INSURANCE" && (
                  <div className="mt-2 ml-1 p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs text-blue-700 font-medium">Member No.</label>
                        <Input className="h-7 text-xs mt-0.5" placeholder="NHIF 123456"
                          value={p.memberNo || ""}
                          onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, memberNo: e.target.value } : pp))} />
                      </div>
                      <div>
                        <label className="text-xs text-blue-700 font-medium">Claim No.</label>
                        <Input className="h-7 text-xs mt-0.5" placeholder="CLM-001"
                          value={p.claimNo || ""}
                          onChange={e => setPayments(prev => prev.map((pp, ii) => ii === i ? { ...pp, claimNo: e.target.value } : pp))} />
                      </div>
                    </div>
                    {insuranceMode && (
                      <p className="text-xs text-blue-600 flex items-center gap-1"><Shield className="h-3 w-3" />Insurance prices applied</p>
                    )}
                  </div>
                )}
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => setPayments(prev => [...prev, { method: "CASH", amount: 0 }])}>
              <Plus className="h-3.5 w-3.5" />Split Payment
            </Button>
          </div>

          <div className="border-t pt-3 space-y-1 text-sm">
            <div className="flex justify-between"><span>Total Paid</span><span className="font-medium">KES {fmt(totalPaid)}</span></div>
            <div className="flex justify-between font-bold" style={{ color: change >= 0 ? "green" : "red" }}>
              <span>{change >= 0 ? "Change" : "Balance Due"}</span>
              <span>KES {fmt(Math.abs(change))}</span>
            </div>
          </div>

          <Button className="w-full" size="lg" loading={submitSale.isPending}
            disabled={totalPaid < grandTotal - 0.01 || hasPaymentRefErrors}
            onClick={() => submitSale.mutate()}>
            Post Sale
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
