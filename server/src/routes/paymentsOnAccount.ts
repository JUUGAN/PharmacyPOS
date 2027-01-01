import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { toN } from "../lib/decimal";

const router = Router();

const PAY_METHODS = ["CASH", "MPESA", "CARD", "BANK", "CHEQUE"] as const;

const CreateSchema = z.object({
  customerId: z.string(),
  branchId: z.string(),
  amount: z.number().positive(),
  method: z.enum(PAY_METHODS),
  date: z.string().optional(),
  mpesaRef: z.string().optional(),
  notes: z.string().optional(),
});

// List
router.get("/", async (req, res) => {
  const { customerId, branchId, status } = req.query as Record<string, string>;
  const where: any = {};
  if (customerId) where.customerId = customerId;
  if (branchId) where.branchId = branchId;
  if (status) where.status = status;
  const list = await prisma.paymentOnAccount.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      applications: { include: { invoice: { select: { id: true, invoiceNo: true } } } },
    },
  });
  res.json(list);
});

// Create payment on account
router.post("/", async (req, res) => {
  const data = CreateSchema.parse(req.body);
  const userId = (req as any).user?.userId;
  const count = await prisma.paymentOnAccount.count();
  const refNo = `POA-${String(count + 1).padStart(6, "0")}`;
  const poa = await prisma.paymentOnAccount.create({
    data: {
      refNo,
      customerId: data.customerId,
      branchId: data.branchId,
      amount: data.amount,
      remaining: data.amount,
      method: data.method,
      date: data.date ? new Date(data.date) : new Date(),
      mpesaRef: data.mpesaRef || null,
      notes: data.notes || null,
      createdById: userId || null,
    },
    include: {
      customer: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, name: true } },
    },
  });
  res.status(201).json(poa);
});

// Apply POA to an invoice
router.post("/:id/apply", async (req, res) => {
  const { invoiceId, amount } = z.object({
    invoiceId: z.string(),
    amount: z.number().positive(),
  }).parse(req.body);
  const userId = (req as any).user?.userId;

  await prisma.$transaction(async (tx) => {
    const poa = await tx.paymentOnAccount.findUniqueOrThrow({ where: { id: req.params.id } });
    if (toN(poa.remaining) < amount - 0.001) {
      throw new Error(`Insufficient balance. Available: ${toN(poa.remaining).toFixed(2)}, requested: ${amount.toFixed(2)}`);
    }
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const apply = Math.min(amount, toN(inv.balance));
    if (apply <= 0) throw new Error("Invoice has no outstanding balance");

    // Create application record
    await tx.pOAApplication.create({
      data: { poaId: poa.id, invoiceId, amount: apply, createdById: userId || null },
    });

    // Update POA remaining
    const newRemaining = toN(poa.remaining) - apply;
    const newStatus = newRemaining <= 0.001 ? "APPLIED" : "PARTIAL";
    await tx.paymentOnAccount.update({
      where: { id: poa.id },
      data: { remaining: newRemaining, status: newStatus },
    });

    // Create payment and update invoice
    const payCount = await tx.payment.count();
    await tx.payment.create({
      data: {
        paymentNo: `PAY-${String(payCount + 1).padStart(7, "0")}`,
        invoiceId,
        customerId: poa.customerId,
        method: poa.method,
        amount: apply,
        notes: `Payment on account ${poa.refNo}`,
        collectedById: userId || null,
      },
    });
    const newPaid = toN(inv.paid) + apply;
    const newBalance = Math.max(0, toN(inv.balance) - apply);
    const paymentStatus = newBalance <= 0.001 ? "PAID" : newPaid > 0 ? "PARTIAL" : "UNPAID";
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { paid: newPaid, balance: newBalance, paymentStatus },
    });
  });
  res.json({ ok: true });
});

export default router;
