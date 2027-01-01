import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { toN } from "../lib/decimal";

const router = Router();

router.get("/", async (req, res) => {
  const { supplierId, status, dateFrom, dateTo, type, search, page = "1", limit = "100" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where: any = {
    ...(supplierId ? { supplierId } : {}),
    ...(status ? { status } : {}),
    ...(type ? { type } : { type: "INVOICE" }),
    ...(search ? { OR: [{ invoiceNo: { contains: search, mode: "insensitive" as const } }, { supplier: { name: { contains: search, mode: "insensitive" as const } } }] } : {}),
    ...(dateFrom || dateTo ? { date: { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) } } : {}),
  };
  const invoices = await prisma.supplierInvoice.findMany({
    where,
    skip,
    take: parseInt(limit),
    include: {
      supplier: true,
      branch: true,
      createdBy: { select: { id: true, name: true } },
      postedBy: { select: { id: true, name: true } },
      _count: { select: { items: true } },
    },
    orderBy: { date: "desc" },
  });
  res.json(invoices);
});

// Must come before /:id so Express doesn't swallow "from-po" as an id
router.get("/from-po/:poId", async (req, res) => {
  const po = await prisma.purchaseOrder.findUniqueOrThrow({
    where: { id: req.params.poId },
    include: {
      supplier: true,
      items: { include: { item: { include: { uom: true } } } },
    },
  });
  res.json(po);
});

router.get("/:id", async (req, res) => {
  const invoice = await prisma.supplierInvoice.findUniqueOrThrow({
    where: { id: req.params.id },
    include: {
      supplier: true,
      branch: true,
      grn: true,
      po: true,
      createdBy: { select: { id: true, name: true } },
      postedBy: { select: { id: true, name: true } },
      items: { include: { item: { include: { uom: true } } } },
      baseSI: { select: { id: true, invoiceNo: true, type: true } },
      apCreditMemos: { select: { id: true, invoiceNo: true, total: true, date: true, status: true } },
    },
  });
  res.json(invoice);
});

const SIItemSchema = z.object({
  itemId: z.string(),
  uomId: z.string().optional(),
  uomFactor: z.number().min(0.0001).default(1),
  quantity: z.number().positive(),
  unitCost: z.number().min(0),
  discount: z.number().min(0).default(0),
  taxRate: z.number().min(0).default(0),
  batchNo: z.string().optional(),
  expiryDate: z.string().optional(),
  mfgDate: z.string().optional(),
});

const SISchema = z.object({
  supplierId: z.string(),
  branchId: z.string(),
  poId: z.string().optional(),
  grnId: z.string().optional(),
  date: z.string().optional(),
  dueDate: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(SIItemSchema).min(1),
});

function calcSITotals(items: { itemId: string; uomId?: string; uomFactor: number; quantity: number; unitCost: number; discount: number; taxRate: number; batchNo?: string; expiryDate?: string; mfgDate?: string }[]) {
  let subTotal = 0;
  let taxAmount = 0;
  const lines = items.map(i => {
    const lineAmt = i.quantity * i.unitCost * (1 - i.discount / 100);
    const lineTax = lineAmt * (i.taxRate / 100);
    subTotal += lineAmt;
    taxAmount += lineTax;
    return { ...i, taxAmount: lineTax, amount: lineAmt + lineTax };
  });
  return { lines, subTotal, taxAmount, total: subTotal + taxAmount };
}

router.post("/", async (req, res) => {
  const data = SISchema.parse(req.body);
  const userId = req.user?.userId;

  const count = await prisma.supplierInvoice.count();
  const invoiceNo = `SINV-${String(count + 1).padStart(6, "0")}`;

  const { lines, subTotal, taxAmount, total } = calcSITotals(data.items);

  const invoice = await prisma.supplierInvoice.create({
    data: {
      invoiceNo,
      supplierId: data.supplierId,
      branchId: data.branchId,
      poId: data.poId,
      grnId: data.grnId,
      createdById: userId,
      date: data.date ? new Date(data.date) : undefined,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      notes: data.notes,
      subTotal,
      taxAmount,
      total,
      balance: total,
      items: {
        create: lines.map(l => ({
          itemId: l.itemId,
          uomId: l.uomId || null,
          uomFactor: l.uomFactor ?? 1,
          quantity: l.quantity,
          unitCost: l.unitCost,
          discount: l.discount,
          taxRate: l.taxRate,
          taxAmount: l.taxAmount,
          amount: l.amount,
          batchNo: l.batchNo || null,
          expiryDate: l.expiryDate ? new Date(l.expiryDate) : null,
          mfgDate: l.mfgDate ? new Date(l.mfgDate) : null,
        })),
      },
    },
    include: { items: true },
  });
  res.status(201).json(invoice);
});

router.put("/:id", async (req, res) => {
  const existing = await prisma.supplierInvoice.findUniqueOrThrow({ where: { id: req.params.id } });
  if (existing.status === "POSTED") return res.status(400).json({ error: "Cannot edit a posted invoice" });

  const data = SISchema.parse(req.body);
  const { lines, subTotal, taxAmount, total } = calcSITotals(data.items);

  await prisma.supplierInvoiceItem.deleteMany({ where: { invoiceId: req.params.id } });
  const invoice = await prisma.supplierInvoice.update({
    where: { id: req.params.id },
    data: {
      supplierId: data.supplierId,
      branchId: data.branchId,
      poId: data.poId,
      grnId: data.grnId,
      date: data.date ? new Date(data.date) : undefined,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      notes: data.notes,
      subTotal,
      taxAmount,
      total,
      balance: total - toN(existing.paid),
      items: {
        create: lines.map(l => ({
          itemId: l.itemId,
          uomId: l.uomId || null,
          uomFactor: l.uomFactor ?? 1,
          quantity: l.quantity,
          unitCost: l.unitCost,
          discount: l.discount,
          taxRate: l.taxRate,
          taxAmount: l.taxAmount,
          amount: l.amount,
          batchNo: l.batchNo || null,
          expiryDate: l.expiryDate ? new Date(l.expiryDate) : null,
          mfgDate: l.mfgDate ? new Date(l.mfgDate) : null,
        })),
      },
    },
    include: { items: true },
  });
  res.json(invoice);
});

router.post("/:id/post", async (req, res) => {
  const userId = req.user?.userId;
  const invoice = await prisma.supplierInvoice.findUniqueOrThrow({
    where: { id: req.params.id },
    include: {
      items: true,
      branch: { include: { warehouses: { where: { isDefault: true } } } },
    },
  });
  if (invoice.status === "POSTED") return res.status(400).json({ error: "Already posted" });

  const warehouse = invoice.branch.warehouses[0];
  if (!warehouse) return res.status(400).json({ error: "No default warehouse for this branch" });

  const valuationSetting = await prisma.setting.findUnique({ where: { key: "inventory_valuation" } });
  const valuation = valuationSetting?.value ?? "WAVG";

  await prisma.$transaction(async (tx) => {
    for (const item of invoice.items) {
      const factor = item.uomFactor ?? 1;
      const baseQty = item.quantity * factor;
      const costPerPCS = factor > 1 ? toN(item.unitCost) / factor : toN(item.unitCost);

      if (item.batchNo) {
        const existing = await tx.stockBatch.findFirst({
          where: { batchNo: item.batchNo, itemId: item.itemId, warehouseId: warehouse.id },
        });
        if (existing) {
          let newCost: number;
          if (valuation === "WAVG") {
            newCost = (existing.quantity * toN(existing.costPrice) + baseQty * costPerPCS) / (existing.quantity + baseQty);
          } else {
            newCost = costPerPCS; // FIFO or LAST_COST: store the per-PCS cost
          }
          await tx.stockBatch.update({
            where: { id: existing.id },
            data: { quantity: existing.quantity + baseQty, costPrice: +newCost.toFixed(6) },
          });
        } else {
          await tx.stockBatch.create({
            data: {
              batchNo: item.batchNo,
              itemId: item.itemId,
              warehouseId: warehouse.id,
              quantity: baseQty,
              costPrice: +costPerPCS.toFixed(6),
              supplierId: invoice.supplierId,
              expiryDate: item.expiryDate ?? undefined,
              mfgDate: item.mfgDate ?? undefined,
            },
          });
        }
      }
      await tx.stockMovement.create({
        data: {
          type: "PURCHASE",
          itemId: item.itemId,
          warehouseId: warehouse.id,
          quantity: baseQty,
          userId,
          reference: invoice.invoiceNo,
          batchNo: item.batchNo ?? undefined,
          costPrice: +costPerPCS.toFixed(6),
        },
      });
    }
    await tx.supplierInvoice.update({
      where: { id: invoice.id },
      data: { status: "POSTED", postedById: userId },
    });
  });
  res.json({ success: true });
});

router.post("/:id/cancel", async (req, res) => {
  const invoice = await prisma.supplierInvoice.findUniqueOrThrow({ where: { id: req.params.id } });
  if (invoice.status === "POSTED") return res.status(400).json({ error: "Cannot cancel a posted invoice" });
  await prisma.supplierInvoice.update({ where: { id: req.params.id }, data: { status: "CANCELLED" } });
  res.json({ success: true });
});

export default router;
