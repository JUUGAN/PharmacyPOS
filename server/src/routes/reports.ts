import { Router } from "express";
import prisma from "../lib/prisma";

const router = Router();

// Purchases report — POs, GRNs, Supplier Invoices in a date range
router.get("/purchases", async (req, res) => {
  const { from, to, supplierId, branchId } = req.query as Record<string, string>;

  const dateFilter = {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(new Date(to).setHours(23, 59, 59, 999)) } : {}),
  };
  const hasDate = from || to;

  const [pos, grns, invoices] = await Promise.all([
    // Purchase Orders
    prisma.purchaseOrder.findMany({
      where: {
        ...(supplierId ? { supplierId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(hasDate ? { date: dateFilter } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
        items: { include: { item: { select: { id: true, name: true, code: true, uom: { select: { name: true } } } } } },
      },
      orderBy: { date: "desc" },
    }),

    // GRNs
    prisma.goodsReceivedNote.findMany({
      where: {
        ...(supplierId ? { supplierId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(hasDate ? { date: dateFilter } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
        items: { include: { item: { select: { id: true, name: true, code: true } } } },
      },
      orderBy: { date: "desc" },
    }),

    // Supplier Invoices
    prisma.supplierInvoice.findMany({
      where: {
        ...(supplierId ? { supplierId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(hasDate ? { date: dateFilter } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
        items: { include: { item: { select: { id: true, name: true, code: true } } } },
      },
      orderBy: { date: "desc" },
    }),
  ]);

  // Compute totals
  const poTotal = pos.reduce((s: number, p: any) => s + p.items.reduce((si: number, i: any) => si + i.quantity * i.unitCost, 0), 0);
  const grnTotal = grns.reduce((s: number, g: any) => s + g.items.reduce((si: number, i: any) => si + i.quantity * i.unitCost, 0), 0);
  const invoiceTotal = invoices.reduce((s: number, i: any) => s + (i.total ?? 0), 0);

  res.json({
    summary: {
      poCount: pos.length, poTotal,
      grnCount: grns.length, grnTotal,
      invoiceCount: invoices.length, invoiceTotal,
    },
    pos, grns, invoices,
  });
});

// Stock Valuation — all items with current qty × avg cost
router.get("/stock-valuation", async (req, res) => {
  const { warehouseId } = req.query as Record<string, string>;
  const batches = await prisma.stockBatch.groupBy({
    by: ["itemId"],
    where: { quantity: { gt: 0 }, ...(warehouseId ? { warehouseId } : {}) },
    _sum: { quantity: true },
    _avg: { costPrice: true },
  });
  const itemIds = batches.map(b => b.itemId);
  if (!itemIds.length) return res.json({ rows: [], totalValue: 0, itemCount: 0 });
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds } },
    include: { uom: true, category: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  const itemMap = Object.fromEntries(items.map(i => [i.id, i]));
  const rows = batches
    .filter(b => itemMap[b.itemId])
    .map(b => ({
      item: itemMap[b.itemId],
      qty: b._sum.quantity ?? 0,
      avgCost: b._avg.costPrice ?? 0,
      value: (b._sum.quantity ?? 0) * (b._avg.costPrice ?? 0),
    }))
    .sort((a, b) => b.value - a.value);
  const totalValue = rows.reduce((s, r) => s + r.value, 0);
  res.json({ rows, totalValue, itemCount: rows.length });
});

// Stock Aging — batches sorted by days on hand (oldest first)
router.get("/stock-aging", async (req, res) => {
  const { warehouseId, minDays } = req.query as Record<string, string>;
  const batches = await prisma.stockBatch.findMany({
    where: { quantity: { gt: 0 }, ...(warehouseId ? { warehouseId } : {}) },
    include: { item: { include: { uom: { select: { code: true } }, category: { select: { name: true } } } }, warehouse: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const now = Date.now();
  const rows = batches
    .map(b => ({
      id: b.id, batchNo: b.batchNo, qty: b.quantity, costPrice: b.costPrice,
      value: b.quantity * b.costPrice, expiryDate: b.expiryDate, createdAt: b.createdAt,
      daysOnHand: Math.floor((now - new Date(b.createdAt).getTime()) / 86400000),
      item: b.item, warehouse: b.warehouse,
    }))
    .filter(r => !minDays || r.daysOnHand >= parseInt(minDays))
    .sort((a, b) => b.daysOnHand - a.daysOnHand);
  const totalValue = rows.reduce((s, r) => s + r.value, 0);
  res.json({ rows, totalValue });
});

// Batch Details — all batches with full information
router.get("/batch-details", async (req, res) => {
  const { warehouseId, itemId, expiryBefore, includeEmpty } = req.query as Record<string, string>;
  const batches = await prisma.stockBatch.findMany({
    where: {
      ...(includeEmpty !== "1" ? { quantity: { gt: 0 } } : {}),
      ...(warehouseId ? { warehouseId } : {}),
      ...(itemId ? { itemId } : {}),
      ...(expiryBefore ? { expiryDate: { lte: new Date(expiryBefore) } } : {}),
    },
    include: {
      item: { include: { uom: { select: { code: true } }, category: { select: { name: true } } } },
      warehouse: { select: { name: true, code: true } },
    },
    orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
    take: 2000,
  });
  res.json({ batches, count: batches.length });
});

// Stock Audit — opening / in / out / closing / actual / variance per item for a date range
router.get("/stock-audit", async (req, res) => {
  const { dateFrom, dateTo, warehouseId } = req.query as Record<string, string>;
  if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });

  const whFilter = warehouseId ? { warehouseId } : {};
  const periodFilter = {
    date: {
      gte: new Date(dateFrom),
      ...(dateTo ? { lte: new Date(dateTo + "T23:59:59.999Z") } : {}),
    },
  };
  const beforeFilter = { date: { lt: new Date(dateFrom) } };

  const [periodMovs, openingMovs, currentBatches] = await Promise.all([
    prisma.stockMovement.groupBy({ by: ["itemId"], where: { ...whFilter, ...periodFilter }, _sum: { quantity: true } }),
    prisma.stockMovement.groupBy({ by: ["itemId"], where: { ...whFilter, ...beforeFilter }, _sum: { quantity: true } }),
    prisma.stockBatch.groupBy({ by: ["itemId"], where: { ...whFilter }, _sum: { quantity: true } }),
  ]);

  const allItemIds = [...new Set([...periodMovs.map(m => m.itemId), ...openingMovs.map(m => m.itemId), ...currentBatches.map(b => b.itemId)])];
  if (!allItemIds.length) return res.json({ rows: [] });

  const [items, inMovs, outMovs] = await Promise.all([
    prisma.item.findMany({ where: { id: { in: allItemIds } }, include: { uom: { select: { code: true } }, category: { select: { name: true } } }, orderBy: { name: "asc" } }),
    prisma.stockMovement.groupBy({ by: ["itemId"], where: { ...whFilter, ...periodFilter, quantity: { gt: 0 } }, _sum: { quantity: true } }),
    prisma.stockMovement.groupBy({ by: ["itemId"], where: { ...whFilter, ...periodFilter, quantity: { lt: 0 } }, _sum: { quantity: true } }),
  ]);

  const openingMap = Object.fromEntries(openingMovs.map(m => [m.itemId, m._sum.quantity ?? 0]));
  const inMap = Object.fromEntries(inMovs.map(m => [m.itemId, m._sum.quantity ?? 0]));
  const outMap = Object.fromEntries(outMovs.map(m => [m.itemId, Math.abs(m._sum.quantity ?? 0)]));
  const actualMap = Object.fromEntries(currentBatches.map(b => [b.itemId, b._sum.quantity ?? 0]));

  const rows = items.map(item => {
    const opening = openingMap[item.id] ?? 0;
    const inQty = inMap[item.id] ?? 0;
    const outQty = outMap[item.id] ?? 0;
    const closing = opening + inQty - outQty;
    const actual = actualMap[item.id] ?? 0;
    const variance = actual - closing;
    return { item, opening, inQty, outQty, closing, actual, variance };
  }).filter(r => r.opening !== 0 || r.inQty !== 0 || r.outQty !== 0 || r.actual !== 0);

  res.json({ rows });
});

// ─── General Ledger ───────────────────────────────────────────────────────────
router.get("/general-ledger", async (req, res) => {
  try {
    const { dateFrom, dateTo, bpId, accountId, mode } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });

    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();
    const dateFilter = { gte: from, lte: to };

    // ── Account-based (journal entries) mode ─────────────────────────────────
    if (mode === "accounts" || accountId) {
      const accountWhere: any = accountId ? { id: accountId } : {};
      const [accounts, openingLines] = await Promise.all([
        prisma.account.findMany({
          where: accountWhere,
          include: {
            journalLines: {
              where: { entry: { date: dateFilter } },
              include: { entry: { select: { entryNo: true, date: true, description: true, reference: true } } },
              orderBy: { entry: { date: "asc" } },
            },
          },
          orderBy: { code: "asc" },
        }),
        prisma.journalLine.groupBy({
          by: ["accountId"],
          where: { entry: { date: { lt: from } } },
          _sum: { debit: true, credit: true },
        }),
      ]);
      const openingMap: Record<string, number> = {};
      for (const l of openingLines) {
        openingMap[l.accountId] = (l._sum.debit ?? 0) - (l._sum.credit ?? 0);
      }
      const result = accounts
        .filter(acc => acc.journalLines.length > 0 || acc.id in openingMap)
        .map(acc => {
          const opening = openingMap[acc.id] ?? 0;
          const periodDebit  = acc.journalLines.reduce((s, l) => s + l.debit, 0);
          const periodCredit = acc.journalLines.reduce((s, l) => s + l.credit, 0);
          return {
            account: { id: acc.id, code: acc.code, name: acc.name, type: acc.type },
            opening,
            periodDebit,
            periodCredit,
            closing: opening + periodDebit - periodCredit,
            lines: acc.journalLines.map(l => ({
              date: l.entry.date,
              entryNo: l.entry.entryNo,
              description: l.entry.description,
              reference: l.entry.reference ?? "",
              debit: l.debit,
              credit: l.credit,
              notes: l.notes ?? null,
            })),
          };
        });
      return res.json({ result, dateFrom, dateTo, mode: "accounts", bp: null });
    }

    // Resolve BP type if filtering
    let bp: any = null;
    if (bpId) {
      bp = await prisma.businessPartner.findUnique({
        where: { id: bpId },
        select: { id: true, name: true, code: true, type: true },
      });
    }

    const isCustomerView = !bpId || bp?.type === "CUSTOMER" || bp?.type === "BOTH" || bp?.type === "INSURANCE";
    const isSupplierView = !bpId || bp?.type === "SUPPLIER" || bp?.type === "BOTH";

    const [payments, invoices, supplierInvoices] = await Promise.all([
      isCustomerView
        ? prisma.payment.findMany({
            where: { date: dateFilter, ...(bpId ? { customerId: bpId } : {}) },
            include: {
              invoice: { select: { invoiceNo: true } },
              customer: { select: { name: true, code: true } },
            },
            orderBy: { date: "asc" },
          })
        : Promise.resolve([] as any[]),

      isCustomerView
        ? prisma.invoice.findMany({
            where: { date: dateFilter, status: "POSTED", ...(bpId ? { customerId: bpId } : {}) },
            include: { customer: { select: { name: true, code: true } } },
            orderBy: { date: "asc" },
          })
        : Promise.resolve([] as any[]),

      isSupplierView
        ? prisma.supplierInvoice.findMany({
            where: { date: dateFilter, status: "POSTED", type: "INVOICE", ...(bpId ? { supplierId: bpId } : {}) },
            include: { supplier: { select: { name: true, code: true } } },
            orderBy: { date: "asc" },
          })
        : Promise.resolve([] as any[]),
    ]);

    const result: any[] = [];

    // ── Payments grouped by method ────────────────────────────────────────────
    const METHOD_INFO: Record<string, { code: string; name: string }> = {
      CASH:      { code: "1000", name: "Cash Receipts" },
      MPESA:     { code: "1001", name: "M-PESA Receipts" },
      CARD:      { code: "1002", name: "Card / POS Receipts" },
      CHEQUE:    { code: "1003", name: "Cheque Receipts" },
      INSURANCE: { code: "1004", name: "Insurance Receipts" },
      CREDIT:    { code: "1005", name: "Credit Collections" },
    };
    const methodMap: Record<string, any[]> = {};
    for (const p of payments) {
      if (!methodMap[p.method]) methodMap[p.method] = [];
      methodMap[p.method].push(p);
    }
    for (const [method, pmts] of Object.entries(methodMap)) {
      const info = METHOD_INFO[method] ?? { code: "1099", name: `${method} Receipts` };
      const total = pmts.reduce((s, p) => s + p.amount, 0);
      result.push({
        account: { id: `pay-${method}`, code: info.code, name: info.name, type: "ASSET" },
        opening: 0,
        periodDebit: total,
        periodCredit: 0,
        closing: total,
        lines: pmts.map(p => ({
          date: p.date,
          entryNo: p.paymentNo,
          description: `${method} payment${p.invoice ? ` — ${p.invoice.invoiceNo}` : ""}${!bpId && p.customer ? ` (${p.customer.name})` : ""}`,
          reference: p.mpesaRef ?? p.chequeNo ?? p.claimNo ?? "",
          debit: p.amount,
          credit: 0,
          notes: p.notes ?? null,
        })),
      });
    }

    // ── Sales invoices ────────────────────────────────────────────────────────
    if (invoices.length > 0) {
      const totalInvoiced = invoices.reduce((s: number, i: any) => s + i.total, 0);
      const totalPaid     = invoices.reduce((s: number, i: any) => s + i.paid, 0);
      result.push({
        account: {
          id: bpId ? "bp-sales" : "ar",
          code: bpId ? "4000" : "1100",
          name: bpId ? `Sales — ${bp?.name ?? "Customer"}` : "Sales / Accounts Receivable",
          type: bpId ? "REVENUE" : "ASSET",
        },
        opening: 0,
        periodDebit: totalInvoiced,
        periodCredit: totalPaid,
        closing: totalInvoiced - totalPaid,
        lines: invoices.map((i: any) => ({
          date: i.date,
          entryNo: i.invoiceNo,
          description: `Invoice to ${i.customer?.name ?? "Walk-in Customer"}`,
          reference: i.paymentStatus,
          debit: i.total,
          credit: i.paid,
          notes: null,
        })),
      });
    }

    // ── Supplier invoices ─────────────────────────────────────────────────────
    if (supplierInvoices.length > 0) {
      const totalSI   = supplierInvoices.reduce((s: number, i: any) => s + i.total, 0);
      const totalPaid = supplierInvoices.reduce((s: number, i: any) => s + i.paid, 0);
      result.push({
        account: {
          id: bpId ? "bp-purchases" : "ap",
          code: "2000",
          name: bpId ? `Purchases — ${bp?.name ?? "Supplier"}` : "Accounts Payable (Purchases)",
          type: "LIABILITY",
        },
        opening: 0,
        periodDebit: totalPaid,
        periodCredit: totalSI,
        closing: totalSI - totalPaid,
        lines: supplierInvoices.map((i: any) => ({
          date: i.date,
          entryNo: i.invoiceNo,
          description: `Invoice from ${i.supplier?.name ?? "Supplier"}`,
          reference: i.paymentStatus,
          debit: i.paid,
          credit: i.total,
          notes: null,
        })),
      });
    }

    res.json({ result, dateFrom, dateTo, bp: bp ?? null });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
