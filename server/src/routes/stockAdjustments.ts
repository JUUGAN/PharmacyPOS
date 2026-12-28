import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const AdjItemSchema = z.object({
  itemId: z.string(),
  warehouseId: z.string(),
  batchNo: z.string().optional(),
  expiryDate: z.string().optional(),
  quantity: z.number(),
  costPrice: z.number().min(0).optional(),
});

const AdjSchema = z.object({
  type: z.enum(["INCREASE", "DECREASE", "WRITEOFF", "OPENING", "COUNT_VARIANCE"]),
  reason: z.string().optional(),
  branchId: z.string(),
  notes: z.string().optional(),
  items: z.array(AdjItemSchema).min(1),
});

const CountItemSchema = z.object({
  itemId: z.string(),
  warehouseId: z.string(),
  batchNo: z.string().optional(),
  systemQty: z.number().min(0),
  countedQty: z.number().min(0).optional(),
});

const CountSchema = z.object({
  branchId: z.string(),
  notes: z.string().optional(),
  items: z.array(CountItemSchema).min(1),
});

async function nextAdjNo() {
  const count = await prisma.stockAdjustment.count();
  return `ADJ-${String(count + 1).padStart(5, "0")}`;
}

async function nextCountNo() {
  const count = await prisma.stockCount.count();
  return `CNT-${String(count + 1).padStart(5, "0")}`;
}

// ─── ADJUSTMENTS ─────────────────────────────────────────────────────────────

router.get("/", async (req, res) => {
  const { branchId, type, page = "1", limit = "20" } = req.query as Record<string, string>;
  const where: any = {};
  if (branchId) where.branchId = branchId;
  if (type) where.type = type;
  const skip = (Number(page) - 1) * Number(limit);
  const [data, total] = await Promise.all([
    prisma.stockAdjustment.findMany({
      where, skip, take: Number(limit),
      include: { branch: { select: { name: true } }, user: { select: { name: true } }, _count: { select: { items: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.stockAdjustment.count({ where }),
  ]);
  res.json({ data, total, page: Number(page), limit: Number(limit) });
});

router.get("/:id", async (req, res) => {
  const adj = await prisma.stockAdjustment.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { branch: true, user: { select: { name: true } }, items: { include: { item: { include: { uom: true } }, warehouse: true } } },
  });
  res.json(adj);
});

router.post("/", async (req, res) => {
  const data = AdjSchema.parse(req.body);
  const adjNo = await nextAdjNo();
  const userId = (req as any).user?.userId;

  const adj = await prisma.$transaction(async tx => {
    const created = await tx.stockAdjustment.create({
      data: {
        adjNo, type: data.type, reason: data.reason,
        branchId: data.branchId, userId, notes: data.notes,
        items: {
          create: data.items.map(i => ({
            itemId: i.itemId, warehouseId: i.warehouseId,
            batchNo: i.batchNo, expiryDate: i.expiryDate ? new Date(i.expiryDate) : undefined,
            quantity: i.quantity, costPrice: i.costPrice ?? 0,
          })),
        },
      },
      include: { items: true },
    });

    for (const item of data.items) {
      const isIncrease = ["INCREASE", "OPENING", "COUNT_VARIANCE"].includes(data.type)
        ? item.quantity > 0
        : false;
      const qty = data.type === "COUNT_VARIANCE" ? item.quantity : Math.abs(item.quantity);
      const signedQty = ["INCREASE", "OPENING"].includes(data.type) ? qty :
        data.type === "COUNT_VARIANCE" ? item.quantity : -qty;

      // Guard: prevent negative inventory for decrease/write-off
      if (signedQty < 0) {
        const stock = await tx.stockBatch.aggregate({ where: { itemId: item.itemId }, _sum: { quantity: true } });
        const available = stock._sum.quantity ?? 0;
        if (available + signedQty < 0) {
          const meta = await tx.item.findUnique({ where: { id: item.itemId }, select: { name: true } });
          throw new Error(`Insufficient stock for "${meta?.name ?? item.itemId}". Available: ${available}, adjustment: ${signedQty}`);
        }
      }

      if (item.batchNo) {
        const existing = await tx.stockBatch.findFirst({
          where: { batchNo: item.batchNo, itemId: item.itemId, warehouseId: item.warehouseId },
        });
        if (existing) {
          await tx.stockBatch.update({
            where: { id: existing.id },
            data: { quantity: { increment: signedQty } },
          });
        } else if (signedQty > 0) {
          await tx.stockBatch.create({
            data: {
              batchNo: item.batchNo, itemId: item.itemId, warehouseId: item.warehouseId,
              expiryDate: item.expiryDate ? new Date(item.expiryDate) : undefined,
              quantity: signedQty, costPrice: item.costPrice ?? 0,
            },
          });
        }
      } else {
        const batches = await tx.stockBatch.findMany({
          where: { itemId: item.itemId, warehouseId: item.warehouseId },
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        });
        if (batches.length === 0 && signedQty > 0) {
          await tx.stockBatch.create({
            data: {
              batchNo: `ADJ-${adjNo}`, itemId: item.itemId, warehouseId: item.warehouseId,
              quantity: signedQty, costPrice: item.costPrice ?? 0,
            },
          });
        } else {
          let remaining = Math.abs(signedQty);
          for (const batch of batches) {
            if (remaining <= 0) break;
            const change = signedQty > 0 ? remaining : -Math.min(remaining, batch.quantity);
            await tx.stockBatch.update({ where: { id: batch.id }, data: { quantity: { increment: change } } });
            remaining -= Math.abs(change);
          }
        }
      }

      await tx.stockMovement.create({
        data: {
          type: "ADJUSTMENT", itemId: item.itemId, warehouseId: item.warehouseId,
          quantity: signedQty, reference: adjNo, notes: data.reason,
          batchNo: item.batchNo, userId: req.user?.userId,
        },
      });
    }
    return created;
  });

  res.status(201).json(adj);
});

// ─── STOCK COUNTS ─────────────────────────────────────────────────────────────

router.get("/counts", async (req, res) => {
  const { branchId, status, page = "1", limit = "20" } = req.query as Record<string, string>;
  const where: any = {};
  if (branchId) where.branchId = branchId;
  if (status) where.status = status;
  const skip = (Number(page) - 1) * Number(limit);
  const [data, total] = await Promise.all([
    prisma.stockCount.findMany({
      where, skip, take: Number(limit),
      include: { branch: { select: { name: true } }, user: { select: { name: true } }, _count: { select: { items: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.stockCount.count({ where }),
  ]);
  res.json({ data, total, page: Number(page), limit: Number(limit) });
});

router.get("/counts/:id", async (req, res) => {
  const count = await prisma.stockCount.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { branch: true, user: { select: { name: true } }, items: { include: { item: { include: { uom: true } }, warehouse: true } } },
  });
  res.json(count);
});

router.post("/counts", async (req, res) => {
  const data = CountSchema.parse(req.body);
  const countNo = await nextCountNo();
  const userId = (req as any).user?.userId;

  const stockCount = await prisma.stockCount.create({
    data: {
      countNo, branchId: data.branchId, userId, notes: data.notes,
      status: "DRAFT",
      items: {
        create: data.items.map(i => ({
          itemId: i.itemId, warehouseId: i.warehouseId,
          batchNo: i.batchNo, systemQty: i.systemQty,
          countedQty: i.countedQty,
          variance: i.countedQty !== undefined ? i.countedQty - i.systemQty : null,
        })),
      },
    },
    include: { items: { include: { item: true } } },
  });
  res.status(201).json(stockCount);
});

router.put("/counts/:id/items/:itemId", async (req, res) => {
  const { countedQty } = req.body;
  const item = await prisma.stockCountItem.findUniqueOrThrow({ where: { id: req.params.itemId } });
  const updated = await prisma.stockCountItem.update({
    where: { id: req.params.itemId },
    data: { countedQty, variance: countedQty - item.systemQty },
  });
  res.json(updated);
});

router.post("/counts/:id/post", async (req, res) => {
  const stockCount = await prisma.stockCount.findUniqueOrThrow({
    where: { id: req.params.id }, include: { items: true },
  });
  if (stockCount.status === "POSTED") {
    res.status(400).json({ error: "Already posted" });
    return;
  }

  const adjNo = await nextAdjNo();
  const userId = (req as any).user?.userId;
  const variances = stockCount.items.filter(i => i.countedQty !== null && i.variance !== 0);

  await prisma.$transaction(async tx => {

    if (variances.length > 0) {
      await tx.stockAdjustment.create({
        data: {
          adjNo, type: "COUNT_VARIANCE", reason: `Posted from count ${stockCount.countNo}`,
          branchId: stockCount.branchId, userId, status: "POSTED",
          items: {
            create: variances.map(i => ({
              itemId: i.itemId, warehouseId: i.warehouseId,
              batchNo: i.batchNo, quantity: i.variance ?? 0,
            })),
          },
        },
      });

      for (const item of variances) {
        if (!item.variance) continue;
        const batches = await tx.stockBatch.findMany({
          where: { itemId: item.itemId, warehouseId: item.warehouseId },
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        });
        if (batches.length > 0) {
          await tx.stockBatch.update({ where: { id: batches[0].id }, data: { quantity: { increment: item.variance } } });
        } else if (item.variance > 0) {
          await tx.stockBatch.create({
            data: {
              batchNo: `CNT-${stockCount.countNo}`, itemId: item.itemId,
              warehouseId: item.warehouseId, quantity: item.variance,
            },
          });
        }
        await tx.stockMovement.create({
          data: {
            type: "COUNT_VARIANCE", itemId: item.itemId, warehouseId: item.warehouseId,
            quantity: item.variance, reference: stockCount.countNo,
          },
        });
      }
    }

    await tx.stockCount.update({ where: { id: req.params.id }, data: { status: "POSTED" } });
  });

  res.json({ ok: true, adjNo: variances.length > 0 ? adjNo : null });
});

export default router;
