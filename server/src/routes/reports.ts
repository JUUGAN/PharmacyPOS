import { Router } from "express";
import prisma from "../lib/prisma";
import { toN } from "../lib/decimal";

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
      value: (b._sum.quantity ?? 0) * toN(b._avg.costPrice),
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
      value: b.quantity * toN(b.costPrice), expiryDate: b.expiryDate, createdAt: b.createdAt,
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
        openingMap[l.accountId] = toN(l._sum.debit) - toN(l._sum.credit);
      }
      const result = accounts
        .filter(acc => acc.journalLines.length > 0 || acc.id in openingMap)
        .map(acc => {
          const opening = openingMap[acc.id] ?? 0;
          const periodDebit  = acc.journalLines.reduce((s, l) => s + toN(l.debit), 0);
          const periodCredit = acc.journalLines.reduce((s, l) => s + toN(l.credit), 0);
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

// ─── Sales Trend ──────────────────────────────────────────────────────────────
// groupBy: day | week | month
router.get("/sales/trend", async (req, res) => {
  try {
    const { dateFrom, dateTo, groupBy = "day", branchId } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });
    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();
    const where: any = { status: "POSTED", date: { gte: from, lte: to } };
    if (branchId) where.branchId = branchId;

    const invoices = await prisma.invoice.findMany({
      where,
      select: { date: true, total: true, paid: true, balance: true, type: true },
      orderBy: { date: "asc" },
    });

    const buckets: Record<string, { period: string; revenue: number; paid: number; balance: number; count: number; refunds: number }> = {};

    function periodKey(d: Date) {
      if (groupBy === "month") return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (groupBy === "week") {
        const start = new Date(d); start.setDate(d.getDate() - d.getDay());
        return start.toISOString().slice(0, 10);
      }
      return d.toISOString().slice(0, 10);
    }

    for (const inv of invoices) {
      const key = periodKey(new Date(inv.date));
      if (!buckets[key]) buckets[key] = { period: key, revenue: 0, paid: 0, balance: 0, count: 0, refunds: 0 };
      if (inv.type === "CREDIT_NOTE") {
        buckets[key].refunds += toN(inv.total);
      } else {
        buckets[key].revenue += toN(inv.total);
        buckets[key].paid += toN(inv.paid);
        buckets[key].balance += toN(inv.balance);
        buckets[key].count += 1;
      }
    }

    const rows = Object.values(buckets).sort((a, b) => a.period.localeCompare(b.period));
    const totals = rows.reduce((s, r) => ({ revenue: s.revenue + r.revenue, paid: s.paid + r.paid, balance: s.balance + r.balance, count: s.count + r.count, refunds: s.refunds + r.refunds }), { revenue: 0, paid: 0, balance: 0, count: 0, refunds: 0 });

    res.json({ rows, totals, groupBy });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Itemwise Sales ───────────────────────────────────────────────────────────
router.get("/sales/itemwise", async (req, res) => {
  try {
    const { dateFrom, dateTo, branchId, categoryId, limit = "500" } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });
    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();

    const invWhere: any = { status: "POSTED", date: { gte: from, lte: to } };
    if (branchId) invWhere.branchId = branchId;

    const grouped = await prisma.invoiceItem.groupBy({
      by: ["itemId"],
      where: { invoice: invWhere },
      _sum: { quantity: true, lineTotal: true, discount: true },
      _count: { id: true },
      orderBy: { _sum: { lineTotal: "desc" } },
      take: parseInt(limit),
    });

    if (!grouped.length) return res.json({ rows: [], totalRevenue: 0, totalQty: 0, totalGP: 0 });

    const itemIds = grouped.map(g => g.itemId);

    const [items, avgCosts] = await Promise.all([
      prisma.item.findMany({
        where: { id: { in: itemIds }, ...(categoryId ? { categoryId } : {}) },
        include: { uom: { select: { code: true } }, category: { select: { name: true } } },
      }),
      prisma.stockBatch.groupBy({
        by: ["itemId"],
        where: { itemId: { in: itemIds } },
        _avg: { costPrice: true },
      }),
    ]);

    const itemMap = Object.fromEntries(items.map(i => [i.id, i]));
    const costMap = Object.fromEntries(avgCosts.map(a => [a.itemId, a._avg.costPrice ?? 0]));

    const rows = grouped
      .filter(g => itemMap[g.itemId])
      .map(g => {
        const item = itemMap[g.itemId];
        const qty = g._sum.quantity ?? 0;
        const revenue = toN(g._sum.lineTotal);
        const avgCost = toN(costMap[g.itemId]);
        const cogs = qty * avgCost;
        const gp = revenue - cogs;
        const gpPct = revenue > 0 ? (gp / revenue) * 100 : 0;
        return { item: { id: item.id, name: item.name, code: item.code, uom: item.uom, category: item.category }, qty, revenue, avgCost, cogs, gp, gpPct, txCount: g._count.id };
      });

    const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
    const totalQty = rows.reduce((s, r) => s + r.qty, 0);
    const totalCOGS = rows.reduce((s, r) => s + r.cogs, 0);
    const totalGP = totalRevenue - totalCOGS;

    res.json({ rows, totalRevenue, totalQty, totalCOGS, totalGP, gpPct: totalRevenue > 0 ? (totalGP / totalRevenue) * 100 : 0 });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Gross Profit Summary ─────────────────────────────────────────────────────
router.get("/sales/gross-profit", async (req, res) => {
  try {
    const { dateFrom, dateTo, branchId } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });
    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();

    const invWhere: any = { status: "POSTED", date: { gte: from, lte: to } };
    if (branchId) invWhere.branchId = branchId;

    const entryWhere: any = { type: "EXPENSE", createdAt: { gte: from, lte: to } };
    if (branchId) entryWhere.shift = { branchId };

    const [invoiceAgg, invoiceItems, expenses] = await Promise.all([
      prisma.invoice.aggregate({ where: { ...invWhere, type: { not: "CREDIT_NOTE" } }, _sum: { total: true, paid: true, balance: true }, _count: { id: true } }),
      prisma.invoiceItem.findMany({ where: { invoice: invWhere }, select: { itemId: true, quantity: true } }),
      prisma.cashierEntry.aggregate({ where: { ...entryWhere, isReversal: false, isReversed: false }, _sum: { amount: true } }),
    ]);

    const revenue = toN(invoiceAgg._sum.total);
    const invoiceCount = invoiceAgg._count.id;

    // COGS = sum (qty × avgCostByItem)
    const itemQtyMap: Record<string, number> = {};
    for (const ii of invoiceItems) {
      itemQtyMap[ii.itemId] = (itemQtyMap[ii.itemId] ?? 0) + ii.quantity;
    }
    const itemIds = Object.keys(itemQtyMap);
    const avgCosts = itemIds.length > 0
      ? await prisma.stockBatch.groupBy({ by: ["itemId"], where: { itemId: { in: itemIds } }, _avg: { costPrice: true } })
      : [];
    const costMap = Object.fromEntries(avgCosts.map(a => [a.itemId, toN(a._avg.costPrice)]));
    const cogs = Object.entries(itemQtyMap).reduce((s, [id, qty]) => s + qty * (costMap[id] ?? 0), 0);

    const grossProfit = revenue - cogs;
    const gpPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
    const operatingExpenses = toN(expenses._sum.amount);
    const netProfit = grossProfit - operatingExpenses;

    res.json({ revenue, cogs, grossProfit, gpPct, operatingExpenses, netProfit, invoiceCount, dateFrom: from.toISOString().slice(0, 10), dateTo: to.toISOString().slice(0, 10) });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── ABC-D Classification ─────────────────────────────────────────────────────
// A: top items by value covering 70% of total revenue
// B: next 20%, C: next 9%, D: remainder / zero-sales items
router.get("/purchases/abc", async (req, res) => {
  try {
    const { dateFrom, dateTo, branchId } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });
    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();

    const invWhere: any = { status: "POSTED", date: { gte: from, lte: to } };
    if (branchId) invWhere.branchId = branchId;

    const grouped = await prisma.invoiceItem.groupBy({
      by: ["itemId"],
      where: { invoice: invWhere },
      _sum: { quantity: true, lineTotal: true },
    });

    const itemIds = grouped.map(g => g.itemId);
    const items = await prisma.item.findMany({
      where: { isInventoryItem: true },
      include: { uom: { select: { code: true } }, category: { select: { name: true } } },
      orderBy: { name: "asc" },
    });

    const salesMap = Object.fromEntries(grouped.map(g => [g.itemId, { qty: g._sum.quantity ?? 0, value: toN(g._sum.lineTotal) }]));
    const totalValue = grouped.reduce((s, g) => s + toN(g._sum.lineTotal), 0);

    // Sort selling items by value desc
    const selling = items.filter(i => salesMap[i.id]).map(i => ({ ...salesMap[i.id], item: { id: i.id, name: i.name, code: i.code, uom: i.uom, category: i.category } }));
    selling.sort((a, b) => b.value - a.value);

    // Assign A/B/C classes
    let cumulative = 0;
    const rows = selling.map((s) => {
      cumulative += s.value;
      const cumPct = totalValue > 0 ? (cumulative / totalValue) * 100 : 0;
      const cls = cumPct <= 70 ? "A" : cumPct <= 90 ? "B" : "C";
      const pct = totalValue > 0 ? (s.value / totalValue) * 100 : 0;
      return { ...s, cls, pct, cumPct };
    });

    // D = items with no sales in period
    const deadItems = items.filter(i => !salesMap[i.id]).map(i => ({
      item: { id: i.id, name: i.name, code: i.code, uom: i.uom, category: i.category },
      qty: 0, value: 0, cls: "D", pct: 0, cumPct: 100,
    }));

    res.json({ rows: [...rows, ...deadItems], totalValue, aCount: rows.filter(r => r.cls === "A").length, bCount: rows.filter(r => r.cls === "B").length, cCount: rows.filter(r => r.cls === "C").length, dCount: deadItems.length });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Purchase Planner ─────────────────────────────────────────────────────────
router.get("/purchases/planner", async (req, res) => {
  try {
    const { branchId, warehouseId, dateFrom } = req.query as Record<string, string>;
    // 30-day consumption window for avg
    const daysBack = 30;
    const consumptionFrom = new Date(); consumptionFrom.setDate(consumptionFrom.getDate() - daysBack);

    const [currentStock, consumption, items] = await Promise.all([
      prisma.stockBatch.groupBy({
        by: ["itemId"],
        where: { quantity: { gt: 0 }, ...(warehouseId ? { warehouseId } : {}) },
        _sum: { quantity: true },
        _avg: { costPrice: true },
      }),
      prisma.invoiceItem.groupBy({
        by: ["itemId"],
        where: { invoice: { status: "POSTED", date: { gte: consumptionFrom }, ...(branchId ? { branchId } : {}) } },
        _sum: { quantity: true },
      }),
      prisma.item.findMany({
        where: { isInventoryItem: true, isActive: true },
        include: {
          uom: { select: { code: true } },
          category: { select: { name: true } },
          suppliers: { where: { isPreferred: true }, include: { businessPartner: { select: { name: true, code: true } } }, take: 1 },
        },
      }),
    ]);

    const stockMap = Object.fromEntries(currentStock.map(s => [s.itemId, { qty: s._sum.quantity ?? 0, avgCost: s._avg.costPrice ?? 0 }]));
    const consumptionMap = Object.fromEntries(consumption.map(c => [c.itemId, c._sum.quantity ?? 0]));

    const rows = items
      .map(item => {
        const stock = stockMap[item.id]?.qty ?? 0;
        const sold30d = consumptionMap[item.id] ?? 0;
        const dailyAvg = sold30d / daysBack;
        const daysOfStock = dailyAvg > 0 ? Math.floor(stock / dailyAvg) : null;
        const reorderQty = Math.max(0, (item.reorderLevel ?? 0) * 2 - stock);
        const preferred = item.suppliers[0];
        return {
          item: { id: item.id, name: item.name, code: item.code, uom: item.uom, category: item.category },
          currentStock: stock,
          reorderLevel: item.reorderLevel,
          sold30d,
          dailyAvg,
          daysOfStock,
          suggestedQty: Math.ceil(reorderQty),
          avgCost: stockMap[item.id]?.avgCost ?? 0,
          preferredSupplier: preferred ? { name: preferred.businessPartner.name, code: preferred.businessPartner.code, lastCost: preferred.lastCost } : null,
          needsReorder: stock <= (item.reorderLevel ?? 0),
        };
      })
      .filter(r => r.needsReorder || r.suggestedQty > 0)
      .sort((a, b) => (a.daysOfStock ?? 9999) - (b.daysOfStock ?? 9999));

    res.json({ rows, asOf: new Date().toISOString(), daysBack });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Profit & Loss ────────────────────────────────────────────────────────────
router.get("/finance/pl", async (req, res) => {
  try {
    const { dateFrom, dateTo, branchId } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });
    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();

    const invWhere: any = { status: "POSTED", date: { gte: from, lte: to } };
    if (branchId) invWhere.branchId = branchId;

    const [invAgg, creditNotes, invoiceItems, expenses] = await Promise.all([
      prisma.invoice.aggregate({ where: { ...invWhere, type: { not: "CREDIT_NOTE" } }, _sum: { total: true, discount: true, taxAmount: true } }),
      prisma.invoice.aggregate({ where: { ...invWhere, type: "CREDIT_NOTE" }, _sum: { total: true } }),
      prisma.invoiceItem.findMany({ where: { invoice: invWhere }, select: { itemId: true, quantity: true } }),
      prisma.cashierEntry.groupBy({
        by: ["type"],
        where: { isReversal: false, isReversed: false, createdAt: { gte: from, lte: to }, ...(branchId ? { shift: { branchId } } : {}) },
        _sum: { amount: true },
      }),
    ]);

    const grossRevenue = toN(invAgg._sum.total);
    const returns = toN(creditNotes._sum.total);
    const netRevenue = grossRevenue - returns;
    const discounts = toN(invAgg._sum.discount);

    // COGS from InvoiceItems × avg batch cost
    const itemQtyMap: Record<string, number> = {};
    for (const ii of invoiceItems) itemQtyMap[ii.itemId] = (itemQtyMap[ii.itemId] ?? 0) + ii.quantity;
    const itemIds = Object.keys(itemQtyMap);
    const avgCosts = itemIds.length > 0 ? await prisma.stockBatch.groupBy({ by: ["itemId"], where: { itemId: { in: itemIds } }, _avg: { costPrice: true } }) : [];
    const costMap = Object.fromEntries(avgCosts.map(a => [a.itemId, toN(a._avg.costPrice)]));
    const cogs = Object.entries(itemQtyMap).reduce((s, [id, qty]) => s + qty * (costMap[id] ?? 0), 0);

    const grossProfit = netRevenue - cogs;
    const gpPct = netRevenue > 0 ? (grossProfit / netRevenue) * 100 : 0;

    const expenseMap = Object.fromEntries(expenses.map(e => [e.type, toN(e._sum.amount)]));
    const operatingExpenses = expenseMap["EXPENSE"] ?? 0;
    const otherOut = expenseMap["PAYMENT_OUT"] ?? 0;
    const totalExpenses = operatingExpenses + otherOut;

    const netProfit = grossProfit - totalExpenses;
    const purchaseValue = 0;

    res.json({
      grossRevenue, returns, netRevenue, discounts,
      cogs, grossProfit, gpPct,
      operatingExpenses, otherOut, totalExpenses,
      netProfit, netProfitPct: netRevenue > 0 ? (netProfit / netRevenue) * 100 : 0,
      purchaseValue,
      dateFrom: from.toISOString().slice(0, 10), dateTo: to.toISOString().slice(0, 10),
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Branch Profitability ─────────────────────────────────────────────────────
router.get("/finance/branch-profit", async (req, res) => {
  try {
    const { dateFrom, dateTo } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });
    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();
    const dateFilter = { gte: from, lte: to };

    const [branches, invByBranch, creditsByBranch] = await Promise.all([
      prisma.branch.findMany({ where: { isActive: true }, select: { id: true, name: true, code: true, isHQ: true } }),
      prisma.invoice.groupBy({
        by: ["branchId"],
        where: { status: "POSTED", type: { not: "CREDIT_NOTE" }, date: dateFilter },
        _sum: { total: true, paid: true, balance: true },
        _count: { id: true },
      }),
      prisma.invoice.groupBy({
        by: ["branchId"],
        where: { status: "POSTED", type: "CREDIT_NOTE", date: dateFilter },
        _sum: { total: true },
      }),
    ]);

    const invMap = Object.fromEntries(invByBranch.map(b => [b.branchId, b]));
    const creditMap = Object.fromEntries(creditsByBranch.map(b => [b.branchId, toN(b._sum.total)]));

    // Per-branch COGS
    const branchItems = await prisma.invoiceItem.groupBy({
      by: ["itemId"],
      where: { invoice: { status: "POSTED", date: dateFilter } },
      _sum: { quantity: true },
    });
    const allItemIds = branchItems.map(b => b.itemId);
    const globalAvgCosts = allItemIds.length > 0
      ? await prisma.stockBatch.groupBy({ by: ["itemId"], where: { itemId: { in: allItemIds } }, _avg: { costPrice: true } })
      : [];
    const globalCostMap = Object.fromEntries(globalAvgCosts.map(a => [a.itemId, toN(a._avg.costPrice)]));

    // Per-branch invoice items
    const branchItemRows = await prisma.invoiceItem.groupBy({
      by: ["itemId"],
      where: { invoice: { status: "POSTED", date: dateFilter } },
      _sum: { quantity: true },
    });
    // Note: Prisma groupBy can't group by multiple non-unique combinations easily without raw query
    // We'll use a simplified approach: use global avg cost across branches
    const globalCOGS = branchItemRows.reduce((s, r) => s + (r._sum.quantity ?? 0) * (globalCostMap[r.itemId] ?? 0), 0);
    const globalRevenue = invByBranch.reduce((s, b) => s + toN(b._sum.total), 0);
    const cogsRatio = globalRevenue > 0 ? globalCOGS / globalRevenue : 0;

    const rows = branches.map(branch => {
      const inv = invMap[branch.id];
      const revenue = toN(inv?._sum?.total);
      const returns = creditMap[branch.id] ?? 0;
      const netRevenue = revenue - returns;
      const cogs = netRevenue * cogsRatio;
      const grossProfit = netRevenue - cogs;
      const invoiceCount = inv?._count?.id ?? 0;
      return { branch, revenue, returns, netRevenue, cogs, grossProfit, gpPct: netRevenue > 0 ? (grossProfit / netRevenue) * 100 : 0, invoiceCount };
    }).filter(r => r.revenue > 0);

    res.json({ rows, dateFrom: from.toISOString().slice(0, 10), dateTo: to.toISOString().slice(0, 10) });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

const r2 = (n: number) => Math.round(n * 100) / 100;

// ─── VAT / Tax Summary ────────────────────────────────────────────────────────
router.get("/sales/vat-summary", async (req, res) => {
  try {
    const { dateFrom, dateTo, branchId } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });
    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();

    const invWhere: any = { status: "POSTED", date: { gte: from, lte: to }, type: { not: "CREDIT_NOTE" } };
    if (branchId) invWhere.branchId = branchId;

    const lines = await prisma.invoiceItem.groupBy({
      by: ["taxRate"],
      where: { invoice: invWhere },
      _sum: { lineTotal: true, taxAmount: true },
      _count: { id: true },
    });

    const rows = lines.map(l => ({
      taxRate: l.taxRate,
      taxableAmount: r2(toN(l._sum.lineTotal) - toN(l._sum.taxAmount)),
      taxAmount: r2(toN(l._sum.taxAmount)),
      grossAmount: r2(toN(l._sum.lineTotal)),
      lineCount: l._count.id,
    })).sort((a, b) => a.taxRate - b.taxRate);

    const totals = rows.reduce(
      (s, r) => ({
        taxableAmount: r2(s.taxableAmount + r.taxableAmount),
        taxAmount: r2(s.taxAmount + r.taxAmount),
        grossAmount: r2(s.grossAmount + r.grossAmount),
      }),
      { taxableAmount: 0, taxAmount: 0, grossAmount: 0 },
    );

    res.json({ rows, totals, dateFrom: from.toISOString().slice(0, 10), dateTo: to.toISOString().slice(0, 10) });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Payment Methods Reconciliation ──────────────────────────────────────────
router.get("/sales/payment-methods", async (req, res) => {
  try {
    const { dateFrom, dateTo, branchId } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });
    const from = new Date(dateFrom + "T00:00:00");
    const to = dateTo ? new Date(dateTo + "T23:59:59") : new Date();

    const where: any = { date: { gte: from, lte: to } };
    if (branchId) where.invoice = { branchId };

    const grouped = await prisma.payment.groupBy({
      by: ["method"],
      where,
      _sum: { amount: true },
      _count: { id: true },
    });

    const rows = grouped.map(p => ({
      method: p.method,
      total: r2(toN(p._sum.amount)),
      count: p._count.id,
    })).sort((a, b) => b.total - a.total);

    const grandTotal = r2(rows.reduce((s, r) => s + r.total, 0));
    res.json({ rows, grandTotal, dateFrom: from.toISOString().slice(0, 10), dateTo: to.toISOString().slice(0, 10) });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Management Audit Log ─────────────────────────────────────────────────────
// Returns immutable AuditLog entries for management-level actions.
router.get("/audit/management-log", async (req, res) => {
  try {
    const { dateFrom, dateTo, action, branchId, userId, limit = "200" } = req.query as Record<string, string>;
    if (!dateFrom) return res.status(400).json({ error: "dateFrom is required" });

    const MANAGEMENT_ACTIONS = [
      "VOID_INVOICE", "CREATE_CREDIT_NOTE", "CLOSE_SHIFT",
      "DISPATCH_TRANSFER", "RECEIVE_TRANSFER", "CANCEL_TRANSFER",
      "POST_PRESCRIPTION", "QUARANTINE_BATCH", "CONTROLLED_DRUG_DISPENSED",
    ];

    const where: any = {
      createdAt: {
        gte: new Date(dateFrom + "T00:00:00"),
        lte: dateTo ? new Date(dateTo + "T23:59:59") : new Date(),
      },
      action: action ? action : { in: MANAGEMENT_ACTIONS },
    };
    if (branchId) where.branchId = branchId;
    if (userId) where.userId = userId;

    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: Math.min(parseInt(limit) || 200, 1000),
    });

    res.json({ logs, count: logs.length });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
