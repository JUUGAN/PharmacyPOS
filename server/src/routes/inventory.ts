import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { toN } from "../lib/decimal";

const router = Router();

// ─── STOCK ───────────────────────────────────────────────────────────────────

function getBranchScope(req: any): { branchId?: string } {
  const user = req.user;
  if (["CASHIER", "PHARMACIST"].includes(user?.role) && user?.branchId) return { branchId: user.branchId };
  const { branchId } = req.query as Record<string, string>;
  return branchId ? { branchId } : {};
}

router.get("/stock", async (req, res) => {
  const { warehouseId, expiringDays } = req.query as Record<string, string>;
  // For restricted roles, resolve the branch's default warehouse if no explicit warehouseId
  const scope = getBranchScope(req);
  let resolvedWarehouseId = warehouseId;
  if (!resolvedWarehouseId && scope.branchId) {
    const wh = await prisma.warehouse.findFirst({ where: { branchId: scope.branchId, isDefault: true } });
    if (wh) resolvedWarehouseId = wh.id;
  }
  const batches = await prisma.stockBatch.findMany({
    where: {
      quantity: { gt: 0 },
      ...(resolvedWarehouseId ? { warehouseId: resolvedWarehouseId } : {}),
      ...(expiringDays ? {
        expiryDate: {
          lte: new Date(Date.now() + parseInt(expiringDays) * 86400000),
          gte: new Date(),
        },
      } : {}),
    },
    include: {
      item: { include: { uom: true, category: true } },
      warehouse: { include: { branch: true } },
    },
    orderBy: { expiryDate: "asc" },
  });
  res.json(batches);
});

// Items below reorder level per branch/warehouse
router.get("/stock/low", async (req, res) => {
  const scope = getBranchScope(req);
  // Aggregate stock per item in the branch's warehouses
  const whs = scope.branchId
    ? await prisma.warehouse.findMany({ where: { branchId: scope.branchId }, select: { id: true } })
    : [];
  const whIds = whs.map(w => w.id);
  const groups = await prisma.stockBatch.groupBy({
    by: ["itemId"],
    where: {
      quantity: { gt: 0 },
      ...(whIds.length ? { warehouseId: { in: whIds } } : {}),
    },
    _sum: { quantity: true },
  });
  const itemIds = groups.map(g => g.itemId);
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, isInventoryItem: true, reorderLevel: { gt: 0 } },
    include: { uom: true, category: true },
  });
  const qtyMap = Object.fromEntries(groups.map(g => [g.itemId, g._sum.quantity ?? 0]));
  const low = items
    .filter(i => qtyMap[i.id] <= i.reorderLevel)
    .map(i => ({ ...i, currentStock: qtyMap[i.id], reorderLevel: i.reorderLevel }));
  res.json(low);
});

// Return available batches grouped by itemId — used by Quote→Invoice batch selection
router.get("/item-batches", async (req, res) => {
  const { itemIds, branchId } = req.query as Record<string, string>;
  if (!itemIds) return res.json({});
  const ids = itemIds.split(",").filter(Boolean);
  const wh = branchId ? await prisma.warehouse.findFirst({ where: { branchId, isDefault: true } }) : null;
  const batches = await prisma.stockBatch.findMany({
    where: { itemId: { in: ids }, quantity: { gt: 0 }, ...(wh ? { warehouseId: wh.id } : {}) },
    orderBy: { expiryDate: "asc" },
  });
  const result: Record<string, any[]> = {};
  for (const b of batches) {
    if (!result[b.itemId]) result[b.itemId] = [];
    result[b.itemId].push(b);
  }
  return res.json(result);
});

router.get("/stock/expiring", async (req, res) => {
  const days = parseInt((req.query.days as string) || "90");
  const cutoff = new Date(Date.now() + days * 86400000);
  const batches = await prisma.stockBatch.findMany({
    where: {
      quantity: { gt: 0 },
      expiryDate: { lte: cutoff },
    },
    include: { item: { include: { uom: true, category: true } }, warehouse: { include: { branch: true } } },
    orderBy: { expiryDate: "asc" },
  });
  res.json(batches);
});

// Near-expiry batches (more explicit endpoint, respects branch scope)
router.get("/stock/expiring", async (req, res) => {
  const { days = "90" } = req.query as Record<string, string>;
  const scope = getBranchScope(req);
  const whIds: string[] = [];
  if (scope.branchId) {
    const whs = await prisma.warehouse.findMany({ where: { branchId: scope.branchId }, select: { id: true } });
    whIds.push(...whs.map(w => w.id));
  }
  const cutoff = new Date(Date.now() + parseInt(days) * 86_400_000);
  const batches = await prisma.stockBatch.findMany({
    where: {
      quantity: { gt: 0 },
      quarantined: false,
      expiryDate: { lte: cutoff, gte: new Date() },
      ...(whIds.length ? { warehouseId: { in: whIds } } : {}),
    },
    include: {
      item:      { include: { uom: true, category: true } },
      warehouse: { include: { branch: true } },
    },
    orderBy: { expiryDate: "asc" },
  });
  res.json(batches);
});

// Quarantine / unquarantine a batch — MANAGER role required
router.patch("/batches/:id/quarantine", async (req, res) => {
  const id = req.params.id as string;
  const { quarantined, reason } = z.object({
    quarantined: z.boolean(),
    reason:      z.string().optional(),
  }).parse(req.body);
  const batch = await prisma.stockBatch.update({
    where: { id },
    data: { quarantined, quarantineReason: quarantined ? (reason ?? null) : null },
  });
  res.json(batch);
});

// Get a single batch
router.get("/batches/:id", async (req, res) => {
  const id = req.params.id as string;
  const batch = await prisma.stockBatch.findUniqueOrThrow({
    where: { id },
    include: { item: { include: { uom: true } }, warehouse: { include: { branch: true } } },
  });
  res.json(batch);
});

// ─── GRN ─────────────────────────────────────────────────────────────────────

router.get("/grn", async (req, res) => {
  const grns = await prisma.goodsReceivedNote.findMany({
    include: {
      supplier: true,
      branch: true,
      createdBy: { select: { id: true, name: true } },
      postedBy: { select: { id: true, name: true } },
      _count: { select: { items: true } },
    },
    orderBy: { date: "desc" },
    take: 100,
  });
  res.json(grns);
});

router.get("/grn/:id", async (req, res) => {
  const grn = await prisma.goodsReceivedNote.findUniqueOrThrow({
    where: { id: req.params.id },
    include: {
      supplier: true,
      branch: true,
      createdBy: { select: { id: true, name: true } },
      postedBy: { select: { id: true, name: true } },
      items: { include: { item: { include: { uom: true } } } },
    },
  });
  res.json(grn);
});

const GRNItemSchema = z.object({
  itemId: z.string(),
  uomId: z.string().optional(),
  uomFactor: z.number().positive().default(1),
  quantity: z.number().positive(),
  unitCost: z.number().min(0),
  batchNo: z.string().optional(),
  expiryDate: z.string().optional(),
  mfgDate: z.string().optional(),
});

const GRNSchema = z.object({
  supplierId: z.string(),
  branchId: z.string(),
  poId: z.string().optional(),
  invoiceRef: z.string().optional(),
  date: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(GRNItemSchema).min(1),
});

router.post("/grn", async (req, res) => {
  const data = GRNSchema.parse(req.body);
  const userId = req.user?.userId;
  const count = await prisma.goodsReceivedNote.count();
  const grnNo = `GRN-${String(count + 1).padStart(6, "0")}`;
  const grn = await prisma.goodsReceivedNote.create({
    data: {
      grnNo,
      supplierId: data.supplierId,
      branchId: data.branchId,
      poId: data.poId,
      invoiceRef: data.invoiceRef,
      date: data.date ? new Date(data.date) : undefined,
      notes: data.notes,
      createdById: userId,
      items: {
        create: data.items.map(i => ({
          itemId: i.itemId,
          uomId: i.uomId,
          uomFactor: i.uomFactor ?? 1,
          quantity: i.quantity,
          unitCost: i.unitCost,
          batchNo: i.batchNo,
          expiryDate: i.expiryDate ? new Date(i.expiryDate) : undefined,
          mfgDate: i.mfgDate ? new Date(i.mfgDate) : undefined,
        })),
      },
    },
    include: { items: true },
  });
  res.status(201).json(grn);
});

router.post("/grn/:id/post", async (req, res) => {
  const userId = req.user?.userId;
  const grn = await prisma.goodsReceivedNote.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { items: true, branch: { include: { warehouses: { where: { isDefault: true } } } } },
  });
  if (grn.status === "POSTED") {
    return res.status(400).json({ error: "GRN already posted" });
  }
  const warehouse = grn.branch.warehouses[0];
  if (!warehouse) return res.status(400).json({ error: "No default warehouse for this branch" });

  const valuationSetting = await prisma.setting.findUnique({ where: { key: "inventory_valuation" } });
  const valuation = valuationSetting?.value ?? "WAVG";

  await prisma.$transaction(async (tx) => {
    for (const item of grn.items) {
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
            newCost = costPerPCS;
          }
          await tx.stockBatch.update({
            where: { id: existing.id },
            data: { quantity: existing.quantity + baseQty, costPrice: +newCost.toFixed(6) },
          });
        } else {
          const batch = await tx.stockBatch.create({
            data: {
              batchNo: item.batchNo,
              itemId: item.itemId,
              warehouseId: warehouse.id,
              quantity: baseQty,
              costPrice: +costPerPCS.toFixed(6),
              supplierId: grn.supplierId,
              expiryDate: item.expiryDate ?? undefined,
              mfgDate: item.mfgDate ?? undefined,
            },
          });
          await tx.gRNItem.update({ where: { id: item.id }, data: { batchId: batch.id } });
        }
      }
      await tx.stockMovement.create({
        data: {
          type: "GRN",
          itemId: item.itemId,
          warehouseId: warehouse.id,
          quantity: baseQty,
          userId,
          reference: grn.grnNo,
          batchNo: item.batchNo,
          costPrice: +costPerPCS.toFixed(6),
        },
      });
    }
    await tx.goodsReceivedNote.update({
      where: { id: grn.id },
      data: { status: "POSTED", postedById: userId },
    });
  });

  res.json({ success: true });
});

// ─── GOODS RECEIPT (direct stock in) ─────────────────────────────────────────

const ReceiptItemSchema = z.object({
  itemId: z.string(),
  uomFactor: z.number().positive().default(1),
  quantity: z.number().positive(),
  unitCost: z.number().min(0),
  batchNo: z.string().optional(),
  expiryDate: z.string().optional(),
  mfgDate: z.string().optional(),
});

const GoodsReceiptSchema = z.object({
  branchId: z.string(),
  reference: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(ReceiptItemSchema).min(1),
});

router.get("/goods-receipt/:ref", async (req, res) => {
  const movements = await prisma.stockMovement.findMany({
    where: { type: "RECEIPT", reference: req.params.ref },
    include: { item: { select: { id: true, code: true, name: true, uom: { select: { name: true } } } }, warehouse: true, user: { select: { name: true } } },
    orderBy: { date: "asc" },
  });
  if (!movements.length) return res.status(404).json({ error: "Receipt not found" });
  res.json({ reference: req.params.ref, date: movements[0].date, warehouse: movements[0].warehouse, user: movements[0].user, lines: movements });
});

router.get("/goods-issue/:ref", async (req, res) => {
  const movements = await prisma.stockMovement.findMany({
    where: { type: "ISSUE", reference: req.params.ref },
    include: { item: { select: { id: true, code: true, name: true, uom: { select: { name: true } } } }, warehouse: true, user: { select: { name: true } } },
    orderBy: { date: "asc" },
  });
  if (!movements.length) return res.status(404).json({ error: "Issue not found" });
  res.json({ reference: req.params.ref, date: movements[0].date, warehouse: movements[0].warehouse, user: movements[0].user, lines: movements });
});

router.post("/goods-receipt", async (req, res) => {
  const data = GoodsReceiptSchema.parse(req.body);
  const userId = req.user?.userId;

  const branch = await prisma.branch.findUniqueOrThrow({
    where: { id: data.branchId },
    include: { warehouses: { where: { isDefault: true } } },
  });
  const warehouse = branch.warehouses[0];
  if (!warehouse) return res.status(400).json({ error: "No default warehouse for this branch" });

  const count = await prisma.stockMovement.count({ where: { type: "RECEIPT" } });
  const ref = data.reference || `RCP-${String(count + 1).padStart(6, "0")}`;

  await prisma.$transaction(async (tx) => {
    for (const item of data.items) {
      const factor = item.uomFactor ?? 1;
      const baseQty = item.quantity * factor;
      const costPerBase = factor > 1 ? item.unitCost / factor : item.unitCost;
      if (item.batchNo) {
        const existing = await tx.stockBatch.findFirst({
          where: { batchNo: item.batchNo, itemId: item.itemId, warehouseId: warehouse.id },
        });
        if (existing) {
          await tx.stockBatch.update({
            where: { id: existing.id },
            data: { quantity: existing.quantity + baseQty, costPrice: costPerBase },
          });
        } else {
          await tx.stockBatch.create({
            data: {
              batchNo: item.batchNo,
              itemId: item.itemId,
              warehouseId: warehouse.id,
              quantity: baseQty,
              costPrice: costPerBase,
              expiryDate: item.expiryDate ? new Date(item.expiryDate) : undefined,
              mfgDate: item.mfgDate ? new Date(item.mfgDate) : undefined,
            },
          });
        }
      } else {
        // No batch — add to a default "NOBATCH" batch for this item
        const noBatch = await tx.stockBatch.findFirst({
          where: { batchNo: "NOBATCH", itemId: item.itemId, warehouseId: warehouse.id },
        });
        if (noBatch) {
          await tx.stockBatch.update({
            where: { id: noBatch.id },
            data: { quantity: noBatch.quantity + baseQty, costPrice: costPerBase },
          });
        } else {
          await tx.stockBatch.create({
            data: {
              batchNo: "NOBATCH",
              itemId: item.itemId,
              warehouseId: warehouse.id,
              quantity: baseQty,
              costPrice: costPerBase,
            },
          });
        }
      }
      await tx.stockMovement.create({
        data: {
          type: "RECEIPT",
          itemId: item.itemId,
          warehouseId: warehouse.id,
          quantity: baseQty,
          userId,
          reference: ref,
          batchNo: item.batchNo || "NOBATCH",
          costPrice: costPerBase,
        },
      });
    }
  });

  res.status(201).json({ success: true, reference: ref });
});

// ─── GOODS ISSUE (direct stock out) ──────────────────────────────────────────

const IssueItemSchema = z.object({
  itemId: z.string(),
  batchNo: z.string(),
  quantity: z.number().positive(),
  reason: z.string().optional(),
});

const GoodsIssueSchema = z.object({
  branchId: z.string(),
  reference: z.string().optional(),
  reason: z.string().optional(),
  items: z.array(IssueItemSchema).min(1),
});

router.get("/goods-issue/batches/:itemId", async (req, res) => {
  const { branchId } = req.query as Record<string, string>;
  const batches = await prisma.stockBatch.findMany({
    where: {
      itemId: req.params.itemId,
      quantity: { gt: 0 },
      ...(branchId ? { warehouse: { branchId } } : {}),
    },
    include: { warehouse: true },
    orderBy: { expiryDate: "asc" },
  });
  res.json(batches);
});

router.post("/goods-issue", async (req, res) => {
  const data = GoodsIssueSchema.parse(req.body);
  const userId = req.user?.userId;

  const branch = await prisma.branch.findUniqueOrThrow({
    where: { id: data.branchId },
    include: { warehouses: { where: { isDefault: true } } },
  });
  const warehouse = branch.warehouses[0];
  if (!warehouse) return res.status(400).json({ error: "No default warehouse for this branch" });

  const count = await prisma.stockMovement.count({ where: { type: "ISSUE" } });
  const ref = data.reference || `ISS-${String(count + 1).padStart(6, "0")}`;

  await prisma.$transaction(async (tx) => {
    for (const item of data.items) {
      const batch = await tx.stockBatch.findFirst({
        where: { batchNo: item.batchNo, itemId: item.itemId, warehouseId: warehouse.id },
      });
      if (!batch) throw new Error(`Batch "${item.batchNo}" not found for this item`);
      if (batch.quantity < item.quantity) {
        throw new Error(`Insufficient stock in batch "${item.batchNo}". Available: ${batch.quantity}`);
      }
      await tx.stockBatch.update({
        where: { id: batch.id },
        data: { quantity: batch.quantity - item.quantity },
      });
      await tx.stockMovement.create({
        data: {
          type: "ISSUE",
          itemId: item.itemId,
          warehouseId: warehouse.id,
          quantity: -item.quantity,
          userId,
          reference: ref,
          batchNo: item.batchNo,
          costPrice: batch.costPrice,
        },
      });
    }
  });

  res.status(201).json({ success: true, reference: ref });
});

export default router;
