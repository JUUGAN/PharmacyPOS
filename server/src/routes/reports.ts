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
  const { dateFrom, dateTo, accountId } = req.query as Record<string, string>;
  if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });

  const from = new Date(dateFrom);
  const to = dateTo ? new Date(new Date(dateTo).setHours(23, 59, 59, 999)) : new Date();
  const dateFilter = { gte: from, lte: to };

  const accountWhere: any = accountId ? { id: accountId } : {};

  const [accounts, openingLines] = await Promise.all([
    prisma.account.findMany({
      where: { ...accountWhere },
      include: {
        journalLines: {
          where: { entry: { date: dateFilter } },
          include: {
            entry: { select: { entryNo: true, date: true, description: true, reference: true } },
          },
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
      const periodDebit = acc.journalLines.reduce((s, l) => s + l.debit, 0);
      const periodCredit = acc.journalLines.reduce((s, l) => s + l.credit, 0);
      const closing = opening + periodDebit - periodCredit;
      return {
        account: { id: acc.id, code: acc.code, name: acc.name, type: acc.type },
        opening,
        periodDebit,
        periodCredit,
        closing,
        lines: acc.journalLines.map(l => ({
          date: l.entry.date,
          entryNo: l.entry.entryNo,
          description: l.entry.description,
          reference: l.entry.reference,
          debit: l.debit,
          credit: l.credit,
          notes: l.notes,
        })),
      };
    });

  res.json({ result, dateFrom, dateTo });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
