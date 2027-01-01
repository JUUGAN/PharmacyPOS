import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { toN } from "../lib/decimal";

const router = Router();

const CreateSchema = z.object({
  customerId: z.string(),
  branchId: z.string(),
  invoiceId: z.string().optional(),
  amount: z.number().positive(),
  chequeDate: z.string(),
  bank: z.string().optional(),
  chequeNo: z.string().optional(),
  notes: z.string().optional(),
});

// List PD cheques — optional ?customerId, ?branchId, ?status, ?due (today's due)
router.get("/", async (req, res) => {
  const { customerId, branchId, status, due } = req.query as Record<string, string>;
  const where: any = {};
  if (customerId) where.customerId = customerId;
  if (branchId) where.branchId = branchId;
  if (status) where.status = status;
  if (due === "1") {
    const today = new Date(); today.setHours(23, 59, 59, 999);
    where.chequeDate = { lte: today };
    where.status = "PENDING";
  }
  const cheques = await prisma.pDCheque.findMany({
    where,
    orderBy: { chequeDate: "asc" },
    include: {
      customer: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, name: true } },
      invoice: { select: { id: true, invoiceNo: true } },
      createdBy: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
    },
  });
  res.json(cheques);
});

// Create PD cheque
router.post("/", async (req, res) => {
  const data = CreateSchema.parse(req.body);
  const userId = (req as any).user?.userId;
  const count = await prisma.pDCheque.count();
  const chequeRef = `PDC-${String(count + 1).padStart(6, "0")}`;
  const cheque = await prisma.pDCheque.create({
    data: {
      chequeRef,
      customerId: data.customerId,
      branchId: data.branchId,
      invoiceId: data.invoiceId || null,
      amount: data.amount,
      chequeDate: new Date(data.chequeDate),
      bank: data.bank || null,
      chequeNo: data.chequeNo || null,
      notes: data.notes || null,
      createdById: userId || null,
    },
    include: {
      customer: { select: { id: true, name: true, code: true } },
      branch: { select: { id: true, name: true } },
      invoice: { select: { id: true, invoiceNo: true } },
    },
  });
  res.status(201).json(cheque);
});

// Approve PD cheque — converts to a real payment and reduces invoice balance
router.post("/:id/approve", async (req, res) => {
  const userId = (req as any).user?.userId;
  const cheque = await prisma.pDCheque.findUniqueOrThrow({ where: { id: req.params.id } });
  if (cheque.status !== "PENDING") {
    res.status(400).json({ error: `Cheque is already ${cheque.status}` }); return;
  }

  await prisma.$transaction(async (tx) => {
    // Mark cheque approved
    await tx.pDCheque.update({
      where: { id: cheque.id },
      data: { status: "APPROVED", approvedById: userId || null, approvedAt: new Date() },
    });
    // Create payment record
    const payCount = await tx.payment.count();
    const payment = await tx.payment.create({
      data: {
        paymentNo: `PAY-${String(payCount + 1).padStart(7, "0")}`,
        invoiceId: cheque.invoiceId || null,
        customerId: cheque.customerId,
        method: "CHEQUE",
        amount: cheque.amount,
        chequeNo: cheque.chequeNo || null,
        notes: `Approved PD Cheque ${cheque.chequeRef}`,
        collectedById: userId || null,
      },
    });
    // Reduce invoice balance if linked
    if (cheque.invoiceId) {
      const inv = await tx.invoice.findUniqueOrThrow({ where: { id: cheque.invoiceId } });
      const newPaid = toN(inv.paid) + toN(cheque.amount);
      const newBalance = Math.max(0, toN(inv.balance) - toN(cheque.amount));
      const paymentStatus = newBalance <= 0.001 ? "PAID" : newPaid > 0 ? "PARTIAL" : "UNPAID";
      await tx.invoice.update({
        where: { id: cheque.invoiceId },
        data: { paid: newPaid, balance: newBalance, paymentStatus },
      });
    }
    return payment;
  });
  res.json({ ok: true });
});

// Bounce or cancel
router.post("/:id/status", async (req, res) => {
  const { status } = z.object({ status: z.enum(["BOUNCED", "CANCELLED"]) }).parse(req.body);
  const cheque = await prisma.pDCheque.findUniqueOrThrow({ where: { id: req.params.id } });
  if (cheque.status !== "PENDING") {
    res.status(400).json({ error: `Cheque is already ${cheque.status}` }); return;
  }
  await prisma.pDCheque.update({ where: { id: cheque.id }, data: { status } });
  res.json({ ok: true });
});

export default router;
