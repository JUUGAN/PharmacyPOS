import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const EntrySchema = z.object({
  type: z.enum(["PAYMENT_IN", "PAYMENT_OUT", "EXPENSE", "FLOAT"]),
  method: z.enum(["CASH", "MPESA", "CARD", "BANK"]).default("CASH"),
  amount: z.number().positive(),
  reference: z.string().optional(),
  description: z.string().optional(),
});

// Get current open shift for a branch
router.get("/shifts/current", async (req, res) => {
  const { branchId } = req.query as Record<string, string>;
  const shift = await prisma.cashierShift.findFirst({
    where: { status: "OPEN", ...(branchId ? { branchId } : {}) },
    include: { branch: { select: { name: true } }, entries: { orderBy: { createdAt: "desc" } } },
    orderBy: { openedAt: "desc" },
  });
  res.json(shift);
});

// List shifts
router.get("/shifts", async (req, res) => {
  const { branchId, page = "1", limit = "30" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [data, total] = await Promise.all([
    prisma.cashierShift.findMany({
      where: branchId ? { branchId } : {},
      skip, take: parseInt(limit),
      orderBy: { openedAt: "desc" },
      include: { branch: { select: { name: true } }, _count: { select: { entries: true } } },
    }),
    prisma.cashierShift.count({ where: branchId ? { branchId } : {} }),
  ]);
  res.json({ data, total });
});

// Open shift
router.post("/shifts/open", async (req, res) => {
  const data = z.object({ branchId: z.string(), openingBalance: z.number().min(0).default(0), notes: z.string().optional() }).parse(req.body);
  const userId = (req as any).user?.userId;

  // Ensure no other open shift for this branch
  const existing = await prisma.cashierShift.findFirst({ where: { branchId: data.branchId, status: "OPEN" } });
  if (existing) { res.status(400).json({ error: "A shift is already open for this branch" }); return; }

  const shift = await prisma.cashierShift.create({
    data: { ...data, openedById: userId, status: "OPEN" },
    include: { branch: { select: { name: true } } },
  });
  res.status(201).json(shift);
});

// Close shift
router.put("/shifts/:id/close", async (req, res) => {
  const { closingBalance, notes } = z.object({ closingBalance: z.number().min(0), notes: z.string().optional() }).parse(req.body);
  const userId = (req as any).user?.userId;
  const shift = await prisma.cashierShift.update({
    where: { id: req.params.id },
    data: { status: "CLOSED", closingBalance, closedAt: new Date(), closedById: userId, ...(notes ? { notes } : {}) },
  });
  res.json(shift);
});

// Add entry to shift
router.post("/shifts/:id/entries", async (req, res) => {
  const data = EntrySchema.parse(req.body);
  const shift = await prisma.cashierShift.findUniqueOrThrow({ where: { id: req.params.id } });
  if (shift.status !== "OPEN") { res.status(400).json({ error: "Shift is closed" }); return; }
  const entry = await prisma.cashierEntry.create({ data: { ...data, shiftId: req.params.id } });
  res.status(201).json(entry);
});

// Delete entry
router.delete("/entries/:id", async (req, res) => {
  await prisma.cashierEntry.delete({ where: { id: req.params.id } });
  res.json({ success: true });
});

// Get open invoices (POSTED + UNPAID/PARTIAL) for cashier
router.get("/open-invoices", async (req, res) => {
  const { dateFrom, dateTo } = req.query as Record<string, string>;
  const dateFilter = (dateFrom || dateTo) ? { date: { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) } } : {};
  const invoices = await prisma.invoice.findMany({
    where: { status: "POSTED", paymentStatus: { in: ["UNPAID", "PARTIAL"] }, ...dateFilter },
    orderBy: { date: "asc" },
    include: {
      customer: { select: { name: true, code: true } },
      branch: { select: { name: true } },
      user: { select: { name: true, username: true } },
    },
  });
  res.json(invoices);
});

const PAYMENT_METHODS = ["CASH", "MPESA", "CARD", "BANK", "INSURANCE", "CREDIT", "CHEQUE"] as const;

// Collect payment(s) on a posted invoice — supports split payment across multiple methods
router.post("/invoices/:id/collect", async (req, res) => {
  const data = z.object({
    payments: z.array(z.object({
      method: z.enum(PAYMENT_METHODS),
      amount: z.number().positive(),
      reference: z.string().optional(),
    })).min(1),
  }).parse(req.body);

  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: req.params.id } });
  const totalCollected = data.payments.reduce((s, p) => s + p.amount, 0);
  const newPaid = invoice.paid + totalCollected;
  const newBalance = invoice.total - newPaid;
  const paymentStatus = newPaid >= invoice.total ? "PAID" : newPaid > 0 ? "PARTIAL" : "UNPAID";

  // Find open shift for this invoice's branch to record entries
  const openShift = await prisma.cashierShift.findFirst({
    where: { status: "OPEN", branchId: invoice.branchId },
    orderBy: { openedAt: "desc" },
  });

  const result = await prisma.$transaction(async tx => {
    for (const p of data.payments) {
      const payCount = await tx.payment.count();
      await tx.payment.create({
        data: {
          paymentNo: `PAY-${String(payCount + 1).padStart(7, "0")}`,
          invoiceId: invoice.id,
          customerId: invoice.customerId,
          method: p.method,
          amount: p.amount,
          mpesaRef: p.reference,
        },
      });
      // Record in cashier shift entries so it shows up in the cashier ledger
      if (openShift) {
        await tx.cashierEntry.create({
          data: {
            shiftId: openShift.id,
            type: "PAYMENT_IN",
            method: p.method,
            amount: p.amount,
            reference: p.reference,
            description: `Invoice ${invoice.invoiceNo}`,
          },
        });
      }
    }
    return tx.invoice.update({
      where: { id: invoice.id },
      data: { paid: newPaid, balance: newBalance, paymentStatus },
    });
  });
  res.json(result);
});

// Summary for a shift (totals by type + POS payments)
router.get("/shifts/:id/summary", async (req, res) => {
  const shift = await prisma.cashierShift.findUniqueOrThrow({ where: { id: req.params.id } });
  const shiftStart = new Date(shift.openedAt);
  const shiftEnd = shift.closedAt ? new Date(shift.closedAt) : new Date();

  const [entries, posPayments] = await Promise.all([
    prisma.cashierEntry.findMany({ where: { shiftId: req.params.id }, orderBy: { createdAt: "desc" } }),
    prisma.payment.groupBy({
      by: ["method"],
      where: { date: { gte: shiftStart, lte: shiftEnd } },
      _sum: { amount: true },
    }),
  ]);

  const manualPayIn  = entries.filter(e => e.type === "PAYMENT_IN").reduce((s, e) => s + e.amount, 0);
  const payOut       = entries.filter(e => e.type === "PAYMENT_OUT").reduce((s, e) => s + e.amount, 0);
  const expenses     = entries.filter(e => e.type === "EXPENSE").reduce((s, e) => s + e.amount, 0);
  const floatAmt     = entries.filter(e => e.type === "FLOAT").reduce((s, e) => s + e.amount, 0);

  // POS sales payments received during the shift
  const posByMethod: Record<string, number> = {};
  for (const p of posPayments) posByMethod[p.method] = (p._sum.amount ?? 0);
  const posCash  = posByMethod["CASH"]  ?? 0;
  const posMpesa = posByMethod["MPESA"] ?? 0;
  const posOther = Object.entries(posByMethod).filter(([m]) => m !== "CASH" && m !== "MPESA").reduce((s, [, v]) => s + v, 0);
  const posTotal = Object.values(posByMethod).reduce((s, v) => s + v, 0);

  const payIn = manualPayIn + posTotal;
  const net   = shift.openingBalance + payIn - payOut - expenses + floatAmt;

  res.json({
    openingBalance: shift.openingBalance,
    payIn, manualPayIn, posTotal, posCash, posMpesa, posOther, posByMethod,
    payOut, expenses, floatAmt, net,
    entries,
  });
});

export default router;
