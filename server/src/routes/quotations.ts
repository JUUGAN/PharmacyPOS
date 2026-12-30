import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const LineSchema = z.object({
  itemId: z.string(),
  uomId: z.string(),
  uomFactor: z.number().min(0.0001).default(1),
  qty: z.number().positive(),
  unitPrice: z.number().min(0),
  discount: z.number().min(0).max(100).default(0),
  taxRate: z.number().min(0).default(0),
});

const QuotSchema = z.object({
  customerId: z.string().optional(),
  branchId: z.string(),
  validUntil: z.string().optional(),
  notes: z.string().optional(),
  lines: z.array(LineSchema).min(1),
});

function calcLines(lines: z.infer<typeof LineSchema>[]) {
  let subTotal = 0, taxAmount = 0, discount = 0;
  const computed = lines.map(l => {
    const gross = l.qty * l.unitPrice;
    const discAmt = gross * (l.discount / 100);
    const taxable = gross - discAmt;
    const tax = taxable * (l.taxRate / 100);
    const lineTotal = taxable + tax;
    subTotal += gross;
    discount += discAmt;
    taxAmount += tax;
    return { ...l, taxAmount: tax, lineTotal };
  });
  return { computed, subTotal, discount, taxAmount, total: subTotal - discount + taxAmount };
}

// List
router.get("/", async (req, res) => {
  const { status, search, branchId, dateFrom, dateTo, page = "1", limit = "50" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where: any = {
    ...(branchId ? { branchId } : {}),
    ...(status && status !== "ALL" ? { status } : {}),
    ...(search ? { OR: [{ quotNo: { contains: search, mode: "insensitive" as const } }, { customer: { name: { contains: search, mode: "insensitive" as const } } }] } : {}),
    ...(dateFrom || dateTo ? { createdAt: { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) } } : {}),
  };
  const [data, total] = await Promise.all([
    prisma.quotation.findMany({
      where, skip, take: parseInt(limit),
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { name: true, code: true } }, branch: { select: { name: true } }, _count: { select: { lines: true } } },
    }),
    prisma.quotation.count({ where }),
  ]);
  res.json({ data, total });
});

// Get single
router.get("/:id", async (req, res) => {
  const q = await prisma.quotation.findUniqueOrThrow({
    where: { id: req.params.id },
    include: {
      customer: true,
      branch: true,
      lines: {
        include: {
          item: { include: { uom: true, uomGroup: { include: { baseUom: true, lines: { include: { uom: true } } } } } },
          uom: true,
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  // invoiceId is a plain FK — fetch the invoice separately
  let invoice = null;
  if (q.invoiceId) {
    invoice = await prisma.invoice.findUnique({
      where: { id: q.invoiceId },
      select: {
        id: true, invoiceNo: true, total: true, date: true, status: true, paymentStatus: true, paid: true, balance: true,
        payments: { select: { id: true, paymentNo: true, method: true, amount: true, date: true } },
        creditMemos: { select: { id: true, invoiceNo: true, total: true, date: true } },
      },
    });
  }
  res.json({ ...q, invoice });
});

// Create
router.post("/", async (req, res) => {
  const data = QuotSchema.parse(req.body);
  const { computed, subTotal, discount, taxAmount, total } = calcLines(data.lines);
  const year = new Date().getFullYear();
  const count = await prisma.quotation.count();
  const quotNo = `QT-${year}-${String(count + 1).padStart(4, "0")}`;

  const q = await prisma.quotation.create({
    data: {
      quotNo,
      customerId: data.customerId,
      branchId: data.branchId,
      validUntil: data.validUntil ? new Date(data.validUntil) : undefined,
      notes: data.notes,
      subTotal, discount, taxAmount, total,
      lines: { create: computed.map(l => ({ itemId: l.itemId, uomId: l.uomId, uomFactor: l.uomFactor ?? 1, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, taxRate: l.taxRate, taxAmount: l.taxAmount, lineTotal: l.lineTotal })) },
    },
    include: { customer: true, lines: { include: { item: true, uom: true } } },
  });
  res.status(201).json(q);
});

// Update (DRAFT only)
router.put("/:id", async (req, res) => {
  const existing = await prisma.quotation.findUniqueOrThrow({ where: { id: req.params.id } });
  if (existing.status !== "DRAFT") { res.status(400).json({ error: "Only DRAFT quotations can be edited" }); return; }

  const data = QuotSchema.parse(req.body);
  const { computed, subTotal, discount, taxAmount, total } = calcLines(data.lines);

  const q = await prisma.$transaction(async tx => {
    await tx.quotationLine.deleteMany({ where: { quotationId: req.params.id } });
    return tx.quotation.update({
      where: { id: req.params.id },
      data: {
        customerId: data.customerId,
        branchId: data.branchId,
        validUntil: data.validUntil ? new Date(data.validUntil) : null,
        notes: data.notes,
        subTotal, discount, taxAmount, total,
        lines: { create: computed.map(l => ({ itemId: l.itemId, uomId: l.uomId, uomFactor: l.uomFactor ?? 1, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, taxRate: l.taxRate, taxAmount: l.taxAmount, lineTotal: l.lineTotal })) },
      },
      include: { customer: true, lines: { include: { item: true, uom: true } } },
    });
  });
  res.json(q);
});

// Confirm
router.post("/:id/confirm", async (req, res) => {
  const q = await prisma.quotation.update({ where: { id: req.params.id }, data: { status: "CONFIRMED" } });
  res.json(q);
});

// Convert to Invoice — accepts batchAssignments from the batch selection dialog
// batchAssignments: { [lineId]: { batchId: string; batchNo: string } }
router.post("/:id/convert", async (req, res) => {
  const quot = await prisma.quotation.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { lines: true },
  });
  if (quot.status === "CONVERTED") { res.status(400).json({ error: "Already converted" }); return; }
  if (quot.status === "CANCELLED") { res.status(400).json({ error: "Cannot convert cancelled quotation" }); return; }

  const userId = (req as any).user?.userId;
  // batchAssignments: Record<lineId, batchNo>
  const batchMap: Record<string, string> = req.body?.batchAssignments ?? {};

  const count = await prisma.invoice.count();
  const invoiceNo = `INV-${String(count + 1).padStart(7, "0")}`;

  const result = await prisma.$transaction(async tx => {
    const inv = await tx.invoice.create({
      data: {
        invoiceNo,
        quotationId: quot.id,
        customerId: quot.customerId,
        branchId: quot.branchId,
        userId,
        status: "POSTED",
        paymentStatus: "UNPAID",
        subTotal: quot.subTotal,
        discount: quot.discount,
        taxAmount: quot.taxAmount,
        total: quot.total,
        paid: 0,
        balance: quot.total,
        notes: quot.notes,
        items: {
          create: quot.lines.map(l => ({
            itemId: l.itemId,
            uomId: l.uomId,
            uomFactor: l.uomFactor ?? 1,
            quantity: l.qty,
            unitPrice: l.unitPrice,
            discount: l.discount,
            taxRate: l.taxRate,
            taxAmount: l.taxAmount,
            lineTotal: l.lineTotal,
            batchNo: batchMap[l.id] || undefined,
          })),
        },
      },
    });
    await tx.quotation.update({ where: { id: quot.id }, data: { status: "CONVERTED", invoiceId: inv.id } });

    // Deduct stock (FIFO by expiry, respecting user batch selection)
    for (const line of quot.lines) {
      const itemMeta = await tx.item.findUnique({ where: { id: line.itemId }, select: { isInventoryItem: true, name: true } });
      if (itemMeta?.isInventoryItem === false) continue;

      const factor = line.uomFactor ?? 1;
      const baseQty = line.qty * factor;
      const chosenBatchNo = batchMap[line.id];
      let remaining = baseQty;

      if (chosenBatchNo) {
        // Deduct from the user-selected batch first, then fall back to FIFO
        const chosen = await tx.stockBatch.findFirst({ where: { itemId: line.itemId, batchNo: chosenBatchNo, quantity: { gt: 0 } } });
        if (chosen) {
          const take = Math.min(chosen.quantity, remaining);
          await tx.stockBatch.update({ where: { id: chosen.id }, data: { quantity: chosen.quantity - take } });
          remaining -= take;
        }
      }
      if (remaining > 0) {
        const batches = await tx.stockBatch.findMany({ where: { itemId: line.itemId, quantity: { gt: 0 } }, orderBy: { expiryDate: "asc" } });
        for (const batch of batches) {
          if (remaining <= 0) break;
          const take = Math.min(batch.quantity, remaining);
          await tx.stockBatch.update({ where: { id: batch.id }, data: { quantity: batch.quantity - take } });
          remaining -= take;
        }
      }

      const wh = await tx.warehouse.findFirst({ where: { branchId: quot.branchId, isDefault: true } });
      if (wh) {
        await tx.stockMovement.create({
          data: { type: "SALE", itemId: line.itemId, warehouseId: wh.id, quantity: -baseQty, reference: invoiceNo, userId: userId ?? undefined, batchNo: batchMap[line.id] || undefined },
        });
      }
    }
    return inv;
  });
  res.json(result);
});

// Cancel
router.post("/:id/cancel", async (req, res) => {
  const q = await prisma.quotation.update({ where: { id: req.params.id }, data: { status: "CANCELLED" } });
  res.json(q);
});

export default router;
