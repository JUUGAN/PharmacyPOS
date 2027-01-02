import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { logAudit } from "../lib/audit";
import { toN } from "../lib/decimal";

const router = Router();

const EntrySchema = z.object({
  type: z.enum(["PAYMENT_IN", "PAYMENT_OUT", "EXPENSE", "FLOAT"]),
  method: z.enum(["CASH", "MPESA", "CARD", "BANK"]).default("CASH"),
  amount: z.number().positive(),
  reference: z.string().optional(),
  description: z.string().optional(),
});

// Get current open shift for a branch (or a specific till)
router.get("/shifts/current", async (req, res) => {
  const { branchId, tillId } = req.query as Record<string, string>;
  const shift = await prisma.cashierShift.findFirst({
    where: { status: "OPEN", ...(tillId ? { tillId } : branchId ? { branchId } : {}) },
    include: {
      branch: { select: { name: true } },
      till: { select: { name: true, code: true } },
      entries: { orderBy: { createdAt: "desc" } },
    },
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

// Open shift — supports individual tills so multiple cashiers can work simultaneously
router.post("/shifts/open", async (req, res) => {
  const data = z.object({
    branchId: z.string(),
    tillId: z.string().optional(),
    openingBalance: z.number().min(0).default(0),
    notes: z.string().optional(),
  }).parse(req.body);
  const userId = (req as any).user?.userId;

  // Perform the check+create inside a transaction so the DB partial unique index
  // (migration 20270102000001) provides the final race-free guard.
  try {
    const shift = await prisma.$transaction(async (tx) => {
      if (data.tillId) {
        const existing = await tx.cashierShift.findFirst({ where: { tillId: data.tillId, status: "OPEN" } });
        if (existing) throw Object.assign(new Error("This till already has an open shift. Close it before opening a new one."), { status: 400 });
      } else {
        const existing = await tx.cashierShift.findFirst({ where: { branchId: data.branchId, tillId: null, status: "OPEN" } });
        if (existing) throw Object.assign(new Error("A shift is already open for this branch. Assign a till to allow multiple simultaneous shifts."), { status: 400 });
      }
      return tx.cashierShift.create({
        data: { ...data, openedById: userId, status: "OPEN" },
        include: { branch: { select: { name: true } }, till: { select: { name: true, code: true } } },
      });
    });
    res.status(201).json(shift);
  } catch (err: any) {
    // DB unique constraint fires on concurrent open — same message as the application check
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      res.status(400).json({ error: data.tillId
        ? "This till already has an open shift. Close it before opening a new one."
        : "A shift is already open for this branch. Assign a till to allow multiple simultaneous shifts." });
      return;
    }
    if (err?.status === 400) { res.status(400).json({ error: err.message }); return; }
    throw err;
  }
});

// Close shift — calculates and stores an immutable reconciliation snapshot
router.put("/shifts/:id/close", async (req, res) => {
  const { closingBalance, notes } = z.object({ closingBalance: z.number().min(0), notes: z.string().optional() }).parse(req.body);
  const userId = (req as any).user?.userId;

  const shift = await prisma.cashierShift.findUniqueOrThrow({ where: { id: req.params.id } });
  if (shift.status === "CLOSED") { res.status(400).json({ error: "Shift is already closed" }); return; }

  // Build the reconciliation snapshot from entries — same logic as /summary
  const entries = await prisma.cashierEntry.findMany({ where: { shiftId: req.params.id } });
  const active = entries.filter(e => !e.isReversed);
  const payIn    = active.filter(e => e.type === "PAYMENT_IN"  && toN(e.amount) > 0).reduce((s, e) => s + toN(e.amount), 0);
  const payOut   = active.filter(e => e.type === "PAYMENT_OUT" && toN(e.amount) > 0).reduce((s, e) => s + toN(e.amount), 0);
  const expenses = active.filter(e => e.type === "EXPENSE"     && toN(e.amount) > 0).reduce((s, e) => s + toN(e.amount), 0);
  const floatAmt = active.filter(e => e.type === "FLOAT").reduce((s, e) => s + toN(e.amount), 0);
  const byMethod: Record<string, number> = {};
  for (const e of active.filter(e => e.type === "PAYMENT_IN" && toN(e.amount) > 0)) {
    byMethod[e.method] = (byMethod[e.method] ?? 0) + toN(e.amount);
  }
  const expectedCash = toN(shift.openingBalance) + (byMethod["CASH"] ?? 0) - payOut - expenses + floatAmt;
  const variance     = closingBalance - expectedCash;

  const reconciliationData = {
    closedAt: new Date().toISOString(),
    closedById: userId,
    openingBalance: shift.openingBalance,
    payIn, payOut, expenses, floatAmt,
    byMethod,
    expectedCash,
    closingBalance,
    variance,
    entryCount: entries.length,
  };

  // Write the audit log inside the same transaction so it is never lost if the
  // caller disconnects after the update but before the fire-and-forget completes.
  const updated = await prisma.$transaction(async (tx) => {
    const closed = await tx.cashierShift.update({
      where: { id: req.params.id },
      data: {
        status: "CLOSED",
        closingBalance,
        closedAt: new Date(),
        closedById: userId,
        reconciliationData,
        ...(notes ? { notes } : {}),
      },
    });
    await logAudit(userId, "CLOSE_SHIFT", "CashierShift", req.params.id,
      { closingBalance, variance, payIn, payOut, branchId: shift.branchId }, shift.branchId, tx as any);
    return closed;
  });
  res.json(updated);
});

// Add entry to shift
router.post("/shifts/:id/entries", async (req, res) => {
  const data = EntrySchema.parse(req.body);
  const userId = (req as any).user?.userId;
  const shift = await prisma.cashierShift.findUniqueOrThrow({ where: { id: req.params.id } });
  if (shift.status !== "OPEN") { res.status(400).json({ error: "Shift is closed" }); return; }
  const entry = await prisma.cashierEntry.create({ data: { ...data, shiftId: req.params.id, createdById: userId } });
  res.status(201).json(entry);
});

// Reverse entry (creates a cancelling entry — no hard deletes)
// The conditional update (where: { isReversed: false }) is the atomic guard:
// whichever of two concurrent requests wins the update proceeds; the other
// gets count=0 and receives 409. No separate read-then-write race possible.
router.post("/entries/:id/reverse", async (req, res) => {
  const userId = (req as any).user?.userId;

  // Fetch once to validate the entry exists and is not itself a reversal.
  // isReversal never changes after creation, so reading it outside the
  // transaction is safe; only isReversed needs the atomic guard below.
  const original = await prisma.cashierEntry.findUniqueOrThrow({ where: { id: req.params.id } });
  if (original.isReversal) { res.status(400).json({ error: "Cannot reverse a reversal entry" }); return; }

  const result = await prisma.$transaction(async (tx) => {
    // Atomically mark the original as reversed, but only if it isn't already.
    const { count } = await tx.cashierEntry.updateMany({
      where: { id: original.id, isReversed: false },
      data:  { isReversed: true },
    });
    if (count === 0) return null; // lost the race — already reversed

    return tx.cashierEntry.create({
      data: {
        shiftId:     original.shiftId,
        type:        original.type,
        method:      original.method,
        amount:      -Math.abs(toN(original.amount)),
        reference:   original.reference,
        description: `REVERSAL of: ${original.description || original.id}`,
        createdById: userId,
        isReversal:  true,
        reversalOf:  original.id,
      },
    });
  });

  if (!result) { res.status(409).json({ error: "Entry already reversed" }); return; }
  res.json({ success: true });
});

// Get open invoices (POSTED + UNPAID/PARTIAL) for cashier
router.get("/open-invoices", async (req, res) => {
  const { dateFrom, dateTo } = req.query as Record<string, string>;
  const user = (req as any).user;
  const branchFilter = ["CASHIER", "PHARMACIST"].includes(user?.role) && user?.branchId
    ? { branchId: user.branchId }
    : {};
  const dateFilter = (dateFrom || dateTo) ? { date: { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) } } : {};
  const invoices = await prisma.invoice.findMany({
    where: { status: "POSTED", paymentStatus: { in: ["UNPAID", "PARTIAL"] }, ...branchFilter, ...dateFilter },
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
  const userId = (req as any).user?.userId;
  const data = z.object({
    payments: z.array(z.object({
      method: z.enum(PAYMENT_METHODS),
      amount: z.number().positive(),
      reference: z.string().optional(),
    })).min(1),
  }).parse(req.body);

  const invoiceHeader = await prisma.invoice.findUniqueOrThrow({
    where: { id: req.params.id },
    select: { id: true, status: true, branchId: true },
  });
  if (invoiceHeader.status === "VOID") {
    res.status(400).json({ error: "Cannot collect payment on a voided invoice" });
    return;
  }

  // E: All balance arithmetic and writes run inside one transaction.
  // Balance is re-read with SELECT ... FOR UPDATE so two concurrent collections
  // cannot both read the same stale balance and both succeed.
  const result = await prisma.$transaction(async tx => {
    const locked = (await tx.$queryRaw<Array<{
      id: string; total: number; paid: number; balance: number; customerId: string | null; invoiceNo: string;
    }>>`SELECT id, total, paid, balance, "customerId", "invoiceNo" FROM "Invoice" WHERE id = ${invoiceHeader.id} FOR UPDATE`)[0];

    const totalCollected = data.payments.reduce((s, p) => s + p.amount, 0);
    if (totalCollected > Number(locked.balance) + 0.001) {
      return { error: `Payment total (KES ${totalCollected.toFixed(2)}) exceeds outstanding balance (KES ${Number(locked.balance).toFixed(2)})`, status: 400 as const };
    }

    const newPaid = Number(locked.paid) + totalCollected;
    const newBalance = Math.max(0, Number(locked.total) - newPaid);
    const paymentStatus = newPaid >= Number(locked.total) - 0.001 ? "PAID" : newPaid > 0 ? "PARTIAL" : "UNPAID";

    // F: Scope to the calling user's own open shift so payment lands in the right till
    const openShift = await tx.cashierShift.findFirst({
      where: userId
        ? { status: "OPEN", branchId: invoiceHeader.branchId, openedById: userId }
        : { status: "OPEN", branchId: invoiceHeader.branchId },
      orderBy: { openedAt: "desc" },
    });

    for (const p of data.payments) {
      const [{ nextval: seq }] = await tx.$queryRaw<[{ nextval: bigint }]>`SELECT nextval('payment_no_seq')`;
      await tx.payment.create({
        data: {
          paymentNo: `PAY-${String(Number(seq)).padStart(7, "0")}`,
          invoiceId: locked.id,
          customerId: locked.customerId,
          method: p.method,
          amount: p.amount,
          mpesaRef: p.reference,
          collectedById: userId ?? null,
        },
      });
      if (openShift) {
        await tx.cashierEntry.create({
          data: {
            shiftId: openShift.id,
            type: "PAYMENT_IN",
            method: p.method,
            amount: p.amount,
            reference: p.reference,
            description: `Invoice ${locked.invoiceNo}`,
            createdById: userId ?? null,
          },
        });
      }
    }
    return tx.invoice.update({
      where: { id: locked.id },
      data: { paid: newPaid, balance: newBalance, paymentStatus },
    });
  });
  if (result && "error" in result) { res.status(result.status).json({ error: result.error }); return; }
  res.json(result);
});

// Summary for a shift.  Closed shifts return the immutable reconciliation snapshot stored at close time.
router.get("/shifts/:id/summary", async (req, res) => {
  const shift = await prisma.cashierShift.findUniqueOrThrow({ where: { id: req.params.id } });

  // For closed shifts, return the stored snapshot so the closing report is immutable
  if (shift.status === "CLOSED" && shift.reconciliationData) {
    const entries = await prisma.cashierEntry.findMany({
      where: { shiftId: req.params.id },
      orderBy: { createdAt: "desc" },
      include: { createdBy: { select: { id: true, name: true } } },
    });
    return res.json({ ...shift.reconciliationData as object, entries, isClosed: true });
  }

  // All entries for this shift are the single source of truth.
  // POS sales already create PAYMENT_IN entries (in sales.ts and cashier collect),
  // so we never also query the Payment table — that would double-count.
  const entries = await prisma.cashierEntry.findMany({
    where: { shiftId: req.params.id },
    orderBy: { createdAt: "desc" },
    include: { createdBy: { select: { id: true, name: true } } },
  });

  const activeEntries = entries.filter(e => !e.isReversed); // exclude reversed entries

  const payIn    = activeEntries.filter(e => e.type === "PAYMENT_IN"  && toN(e.amount) > 0).reduce((s, e) => s + toN(e.amount), 0);
  const payOut   = activeEntries.filter(e => e.type === "PAYMENT_OUT" && toN(e.amount) > 0).reduce((s, e) => s + toN(e.amount), 0);
  const expenses = activeEntries.filter(e => e.type === "EXPENSE"     && toN(e.amount) > 0).reduce((s, e) => s + toN(e.amount), 0);
  const floatAmt = activeEntries.filter(e => e.type === "FLOAT").reduce((s, e) => s + toN(e.amount), 0);

  // Break down pay-ins by payment method
  const byMethod: Record<string, number> = {};
  for (const e of activeEntries.filter(e => e.type === "PAYMENT_IN" && toN(e.amount) > 0)) {
    byMethod[e.method] = (byMethod[e.method] ?? 0) + toN(e.amount);
  }
  const cashTotal  = byMethod["CASH"]  ?? 0;
  const mpesaTotal = byMethod["MPESA"] ?? 0;
  const cardTotal  = byMethod["CARD"]  ?? 0;
  const otherTotal = Object.entries(byMethod)
    .filter(([m]) => !["CASH", "MPESA", "CARD"].includes(m))
    .reduce((s, [, v]) => s + v, 0);

  const net = toN(shift.openingBalance) + payIn - payOut - expenses + floatAmt;

  res.json({
    openingBalance: toN(shift.openingBalance),
    payIn, payOut, expenses, floatAmt, net,
    cashTotal, mpesaTotal, cardTotal, otherTotal, byMethod,
    closingBalance: shift.closingBalance != null ? toN(shift.closingBalance) : null,
    variance: shift.closingBalance != null ? toN(shift.closingBalance) - net : null,
    entries,
  });
});

export default router;
