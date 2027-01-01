import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { logAudit } from "../lib/audit";
import { toN } from "../lib/decimal";

const router = Router();

const CreditMemoItemSchema = z.object({
  itemId: z.string(),
  uomFactor: z.number().min(0.0001).default(1),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  discount: z.number().min(0).max(100).optional(),
  taxRate: z.number().min(0).optional(),
  batchNo: z.string().optional(),
});

const ARCreditMemoSchema = z.object({
  baseInvoiceId: z.string().optional(),
  branchId: z.string(),
  customerId: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(CreditMemoItemSchema).min(1),
});

const APCreditMemoSchema = z.object({
  baseSIId: z.string().optional(),
  supplierId: z.string(),
  branchId: z.string(),
  notes: z.string().optional(),
  items: z.array(z.object({
    itemId: z.string(),
    uomFactor: z.number().min(0.0001).default(1),
    quantity: z.number().positive(),
    unitCost: z.number().min(0),
    discount: z.number().min(0).optional(),
    taxRate: z.number().min(0).optional(),
    batchNo: z.string().optional(),
  })).min(1),
});

const r2 = (n: number) => Math.round(n * 100) / 100;

function calcLines(items: { quantity: number; unitPrice?: number; unitCost?: number; discount?: number; taxRate?: number }[]) {
  let subTotal = 0, discount = 0, taxAmount = 0;
  const lines = items.map(i => {
    const price   = i.unitPrice ?? i.unitCost ?? 0;
    const gross   = r2(i.quantity * price);
    const discAmt = r2(gross * ((i.discount ?? 0) / 100));
    const taxable = r2(gross - discAmt);
    const tax     = r2(taxable * ((i.taxRate ?? 0) / 100));
    subTotal += gross; discount += discAmt; taxAmount += tax;
    return { ...i, taxAmount: r2(tax), lineTotal: r2(taxable + tax), discountAmt: r2(discAmt) };
  });
  return { lines, subTotal: r2(subTotal), discount: r2(discount), taxAmount: r2(taxAmount), total: r2(Math.max(0, subTotal - discount + taxAmount)) };
}

// ─── A/R Credit Memos ────────────────────────────────────────────────────────

router.get("/ar", async (req, res) => {
  const { page = "1", limit = "50", search, dateFrom, dateTo } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where: any = { type: "CREDIT_NOTE" };
  if (search) where.OR = [{ invoiceNo: { contains: search, mode: "insensitive" as const } }, { customer: { name: { contains: search, mode: "insensitive" as const } } }];
  if (dateFrom || dateTo) where.date = { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) };
  const [data, total] = await Promise.all([
    prisma.invoice.findMany({ where, skip, take: parseInt(limit), orderBy: { date: "desc" }, include: { customer: { select: { name: true } }, branch: { select: { name: true } }, baseInvoice: { select: { invoiceNo: true } }, items: { include: { item: { select: { name: true, code: true, uom: { select: { code: true } } } } } } } }),
    prisma.invoice.count({ where }),
  ]);
  res.json({ data, total });
});

router.post("/ar", async (req, res) => {
  const data = ARCreditMemoSchema.parse(req.body);
  const userId = (req as any).user?.userId;
  if (!data.baseInvoiceId && !data.notes?.trim()) {
    res.status(400).json({ error: "A reason/notes is required for manual credit memos without a base document" });
    return;
  }
  const baseInv = data.baseInvoiceId
    ? await prisma.invoice.findUniqueOrThrow({ where: { id: data.baseInvoiceId } })
    : null;

  if (baseInv && baseInv.status === "VOID") {
    res.status(400).json({ error: "Cannot issue a credit note against a voided invoice" });
    return;
  }

  const { lines, subTotal, discount, taxAmount, total } = calcLines(data.items as any);
  const [{ nextval: cmSeq }] = await prisma.$queryRaw<[{ nextval: bigint }]>`SELECT nextval('credit_note_seq')`;
  const invoiceNo = `CM-${String(Number(cmSeq)).padStart(7, "0")}`;

  const memo = await prisma.$transaction(async tx => {
    const cm = await tx.invoice.create({
      data: {
        invoiceNo, type: "CREDIT_NOTE",
        baseInvoiceId: data.baseInvoiceId,
        customerId: data.customerId ?? baseInv?.customerId,
        branchId: data.branchId,
        userId, status: "POSTED", paymentStatus: "PAID",
        subTotal, discount, taxAmount,
        total: -total, paid: -total, balance: 0,
        notes: data.notes,
        items: {
          create: lines.map(l => ({
            itemId: (l as any).itemId, quantity: l.quantity,
            unitPrice: (l as any).unitPrice ?? 0,
            discount: l.discount ?? 0, taxRate: l.taxRate ?? 0,
            taxAmount: l.taxAmount, lineTotal: l.lineTotal,
            batchNo: (l as any).batchNo,
          })),
        },
      },
    });

    // Apply credit to the base invoice's outstanding balance
    if (baseInv) {
      const creditApplied = r2(Math.min(total, toN(baseInv.balance)));
      if (creditApplied > 0) {
        const newPaid    = r2(toN(baseInv.paid) + creditApplied);
        const newBalance = r2(Math.max(0, toN(baseInv.total) - newPaid));
        const payStatus  = newBalance <= 0.001 ? "PAID" : newPaid > 0.001 ? "PARTIAL" : baseInv.paymentStatus;
        await tx.invoice.update({
          where: { id: baseInv.id },
          data: { paid: newPaid, balance: newBalance, paymentStatus: payStatus },
        });
      }
    }

    // Return stock (add back to batches)
    const wh = await tx.warehouse.findFirst({ where: { branchId: data.branchId, isDefault: true } });
    for (const line of lines) {
      const itemMeta = await tx.item.findUnique({ where: { id: (line as any).itemId }, select: { isInventoryItem: true } });
      if (itemMeta?.isInventoryItem === false || !wh) continue;
      const batchNo = (line as any).batchNo;
      const baseQty = r2(line.quantity * ((line as any).uomFactor ?? 1));
      if (batchNo) {
        const existing = await tx.stockBatch.findFirst({ where: { itemId: (line as any).itemId, batchNo, warehouseId: wh.id } });
        if (existing) {
          await tx.stockBatch.update({ where: { id: existing.id }, data: { quantity: r2(existing.quantity + baseQty) } });
        } else {
          await tx.stockBatch.create({ data: { batchNo, itemId: (line as any).itemId, warehouseId: wh.id, quantity: baseQty, costPrice: 0 } });
        }
      }
      await tx.stockMovement.create({
        data: { type: "RETURN", itemId: (line as any).itemId, warehouseId: wh.id, quantity: baseQty, reference: invoiceNo, userId, batchNo: batchNo ?? null },
      });
    }
    return cm;
  });

  void logAudit(userId, "CREATE_CREDIT_NOTE", "Invoice", memo.id,
    { invoiceNo, baseInvoiceNo: baseInv?.invoiceNo, total: -total }, data.branchId);
  res.status(201).json(memo);
});

// ─── A/P Credit Memos ────────────────────────────────────────────────────────

router.get("/ap", async (req, res) => {
  const { page = "1", limit = "50", search, dateFrom, dateTo } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where: any = { type: "CREDIT_NOTE" };
  if (search) where.OR = [{ invoiceNo: { contains: search } }, { supplier: { name: { contains: search } } }];
  if (dateFrom || dateTo) where.date = { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) };
  const [data, total] = await Promise.all([
    prisma.supplierInvoice.findMany({
      where, skip, take: parseInt(limit), orderBy: { date: "desc" },
      include: { supplier: { select: { name: true } }, branch: { select: { name: true } }, baseSI: { select: { invoiceNo: true } } },
    }),
    prisma.supplierInvoice.count({ where }),
  ]);
  res.json({ data, total });
});

router.post("/ap", async (req, res) => {
  const data = APCreditMemoSchema.parse(req.body);
  const userId = (req as any).user?.userId;

  const { lines, subTotal, discount, taxAmount, total } = calcLines(data.items.map(i => ({ ...i, unitPrice: i.unitCost })));
  const [{ nextval: apSeq }] = await prisma.$queryRaw<[{ nextval: bigint }]>`SELECT nextval('ap_credit_note_seq')`;
  const invoiceNo = `APCM-${String(Number(apSeq)).padStart(6, "0")}`;

  const memo = await prisma.$transaction(async tx => {
    const cm = await tx.supplierInvoice.create({
      data: {
        invoiceNo, type: "CREDIT_NOTE",
        baseSIId: data.baseSIId,
        supplierId: data.supplierId,
        branchId: data.branchId,
        createdById: userId, status: "POSTED", paymentStatus: "PAID",
        subTotal, taxAmount, total: -total, paid: -total, balance: 0,
        notes: data.notes,
        items: {
          create: lines.map((l, i) => ({
            itemId: (data.items[i] as any).itemId, quantity: l.quantity,
            unitCost: (data.items[i] as any).unitCost ?? 0,
            discount: l.discount ?? 0, taxRate: l.taxRate ?? 0,
            taxAmount: l.taxAmount, amount: l.lineTotal,
            batchNo: (data.items[i] as any).batchNo,
          })),
        },
      },
    });
    // Deduct returned stock from supplier (remove from warehouse)
    for (const item of data.items) {
      const itemMeta = await tx.item.findUnique({ where: { id: item.itemId }, select: { isInventoryItem: true } });
      if (itemMeta?.isInventoryItem === false) continue;
      const wh = await tx.warehouse.findFirst({ where: { branchId: data.branchId, isDefault: true } });
      if (!wh) continue;
      const factor = item.uomFactor ?? 1;
      const baseQty = item.quantity * factor;
      let remaining = baseQty;
      const batches = await tx.stockBatch.findMany({ where: { itemId: item.itemId, quantity: { gt: 0 }, warehouseId: wh.id }, orderBy: { expiryDate: "asc" } });
      for (const b of batches) {
        if (remaining <= 0) break;
        const take = Math.min(b.quantity, remaining);
        await tx.stockBatch.update({ where: { id: b.id }, data: { quantity: b.quantity - take } });
        remaining -= take;
      }
      await tx.stockMovement.create({
        data: { type: "RETURN", itemId: item.itemId, warehouseId: wh.id, quantity: -baseQty, reference: invoiceNo, userId },
      });
    }
    return cm;
  });
  void logAudit(userId, "CREATE_AP_CREDIT_NOTE", "SupplierInvoice", memo.id,
    { invoiceNo, baseSIId: data.baseSIId, total: -total }, data.branchId);
  res.status(201).json(memo);
});

export default router;
