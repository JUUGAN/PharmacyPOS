import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const POItemSchema = z.object({
  itemId: z.string(),
  uomId: z.string().optional(),
  uomFactor: z.number().min(0.0001).default(1),
  quantity: z.number().positive(),
  unitCost: z.number().min(0),
});

const POSchema = z.object({
  supplierId: z.string(),
  branchId: z.string(),
  expectedDate: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(POItemSchema).min(1),
});

async function nextPoNo() {
  const count = await prisma.purchaseOrder.count();
  return `PO-${String(count + 1).padStart(5, "0")}`;
}

router.get("/", async (req, res) => {
  const { status, supplierId, branchId, dateFrom, dateTo, page = "1", limit = "20" } = req.query as Record<string, string>;
  const where: any = {};
  if (status) where.status = status;
  if (supplierId) where.supplierId = supplierId;
  if (branchId) where.branchId = branchId;
  if (dateFrom || dateTo) where.createdAt = { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) };
  const skip = (Number(page) - 1) * Number(limit);
  const [data, total] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where, skip, take: Number(limit),
      include: { supplier: { select: { id: true, name: true, code: true } }, branch: { select: { id: true, name: true } }, _count: { select: { items: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.purchaseOrder.count({ where }),
  ]);
  res.json({ data, total, page: Number(page), limit: Number(limit) });
});

router.get("/:id", async (req, res) => {
  const po = await prisma.purchaseOrder.findUniqueOrThrow({
    where: { id: req.params.id },
    include: {
      supplier: true, branch: true,
      items: { include: { item: { include: { uom: true } } } },
      grnList: { select: { id: true, grnNo: true, date: true, status: true } },
    },
  });
  res.json(po);
});

router.post("/", async (req, res) => {
  const data = POSchema.parse(req.body);
  const poNo = await nextPoNo();
  const po = await prisma.purchaseOrder.create({
    data: {
      poNo, supplierId: data.supplierId, branchId: data.branchId,
      expectedDate: data.expectedDate ? new Date(data.expectedDate) : undefined,
      notes: data.notes,
      items: { create: data.items.map(i => ({ itemId: i.itemId, uomId: i.uomId, uomFactor: i.uomFactor ?? 1, quantity: i.quantity, unitCost: i.unitCost })) },
    },
    include: { supplier: true, branch: true, items: { include: { item: true } } },
  });
  res.status(201).json(po);
});

router.put("/:id", async (req, res) => {
  const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: req.params.id } });
  if (po.status !== "DRAFT") {
    res.status(400).json({ error: "Only DRAFT purchase orders can be edited" });
    return;
  }
  const data = POSchema.parse(req.body);
  await prisma.purchaseOrderItem.deleteMany({ where: { poId: req.params.id } });
  const updated = await prisma.purchaseOrder.update({
    where: { id: req.params.id },
    data: {
      supplierId: data.supplierId, branchId: data.branchId,
      expectedDate: data.expectedDate ? new Date(data.expectedDate) : undefined,
      notes: data.notes,
      items: { create: data.items.map(i => ({ itemId: i.itemId, uomId: i.uomId, uomFactor: i.uomFactor ?? 1, quantity: i.quantity, unitCost: i.unitCost })) },
    },
    include: { supplier: true, branch: true, items: { include: { item: true } } },
  });
  res.json(updated);
});

router.post("/:id/submit", async (req, res) => {
  const po = await prisma.purchaseOrder.update({
    where: { id: req.params.id }, data: { status: "SUBMITTED" },
  });
  res.json(po);
});

router.post("/:id/cancel", async (req, res) => {
  const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: req.params.id } });
  if (po.status === "RECEIVED") {
    res.status(400).json({ error: "Cannot cancel a fully received PO" });
    return;
  }
  const updated = await prisma.purchaseOrder.update({
    where: { id: req.params.id }, data: { status: "CANCELLED" },
  });
  res.json(updated);
});

// Suggested POs: items below reorder level + their preferred supplier
router.get("/suggested", async (req, res) => {
  const { branchId } = req.query as Record<string, string>;
  const whIds: string[] = [];
  if (branchId) {
    const whs = await prisma.warehouse.findMany({ where: { branchId }, select: { id: true } });
    whIds.push(...whs.map(w => w.id));
  }
  const groups = await prisma.stockBatch.groupBy({
    by: ["itemId"],
    where: { quantity: { gt: 0 }, ...(whIds.length ? { warehouseId: { in: whIds } } : {}) },
    _sum: { quantity: true },
  });
  const qtyMap = Object.fromEntries(groups.map(g => [g.itemId, g._sum.quantity ?? 0]));
  const items = await prisma.item.findMany({
    where: { id: { in: Object.keys(qtyMap) }, isInventoryItem: true, isPurchaseItem: true, reorderLevel: { gt: 0 } },
    include: {
      uom: true,
      suppliers: { where: { isPreferred: true }, include: { businessPartner: { select: { id: true, name: true } } }, take: 1 },
    },
  });
  const low = items
    .filter(i => qtyMap[i.id] <= i.reorderLevel)
    .map(i => ({
      itemId:         i.id,
      itemCode:       i.code,
      itemName:       i.name,
      uom:            i.uom.name,
      currentStock:   qtyMap[i.id],
      reorderLevel:   i.reorderLevel,
      suggestedQty:   Math.max(1, i.reorderLevel * 2 - qtyMap[i.id]),
      preferredSupplier: i.suppliers[0]?.businessPartner ?? null,
      lastCost:       i.suppliers[0]?.lastCost ?? null,
    }));
  res.json(low);
});

export default router;
