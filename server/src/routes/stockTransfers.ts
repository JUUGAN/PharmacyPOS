import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { logAudit } from "../lib/audit";
import { requireRole } from "../middleware/authenticate";

const router = Router();

const r2 = (n: number) => Math.round(n * 100) / 100;

const TransferItemSchema = z.object({
  itemId:     z.string(),
  batchNo:    z.string().optional(),
  expiryDate: z.string().datetime().optional(),
  requested:  z.number().positive(),
});

const TransferSchema = z.object({
  fromBranchId:    z.string(),
  toBranchId:      z.string(),
  fromWarehouseId: z.string(),
  toWarehouseId:   z.string().optional(),
  notes:           z.string().optional(),
  items:           z.array(TransferItemSchema).min(1),
});

router.get("/", async (req, res) => {
  const { branchId, status, page = "1", limit = "50" } = req.query as Record<string, string>;
  const user = (req as any).user;
  const effectiveBranchId = ["CASHIER", "PHARMACIST"].includes(user?.role) ? user?.branchId : branchId;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where = {
    ...(status ? { status } : {}),
    ...(effectiveBranchId ? {
      OR: [{ fromBranchId: effectiveBranchId }, { toBranchId: effectiveBranchId }],
    } : {}),
  };
  const [data, total] = await Promise.all([
    prisma.stockTransfer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: parseInt(limit),
      include: {
        fromBranch:    { select: { name: true } },
        toBranch:      { select: { name: true } },
        fromWarehouse: { select: { name: true } },
        toWarehouse:   { select: { name: true } },
        _count:        { select: { items: true } },
      },
    }),
    prisma.stockTransfer.count({ where }),
  ]);
  res.json({ data, total, page: parseInt(page) });
});

router.get("/:id", async (req, res) => {
  const id = req.params.id as string;
  const transfer = await prisma.stockTransfer.findUniqueOrThrow({
    where: { id },
    include: {
      fromBranch:    true,
      toBranch:      true,
      fromWarehouse: true,
      toWarehouse:   true,
      requestedBy:   { select: { id: true, name: true } },
      dispatchedBy:  { select: { id: true, name: true } },
      receivedBy:    { select: { id: true, name: true } },
      items: {
        include: {
          item: { select: { id: true, name: true, code: true, uom: { select: { name: true } } } },
        },
      },
    },
  });
  res.json(transfer);
});

router.post("/", async (req, res) => {
  const data = TransferSchema.parse(req.body);
  const userId = (req as any).user?.userId;

  if (data.fromBranchId === data.toBranchId) {
    res.status(400).json({ error: "Source and destination branches must differ" });
    return;
  }

  // Auto-resolve destination warehouse if not provided
  let toWarehouseId = data.toWarehouseId;
  if (!toWarehouseId) {
    const wh = await prisma.warehouse.findFirst({ where: { branchId: data.toBranchId, isDefault: true } });
    if (wh) toWarehouseId = wh.id;
  }

  const [{ nextval: seq }] = await prisma.$queryRaw<[{ nextval: bigint }]>`SELECT nextval('transfer_no_seq')`;
  const transferNo = `TRF-${String(Number(seq)).padStart(6, "0")}`;

  const transfer = await prisma.stockTransfer.create({
    data: {
      transferNo,
      fromBranchId:    data.fromBranchId,
      toBranchId:      data.toBranchId,
      fromWarehouseId: data.fromWarehouseId,
      toWarehouseId,
      requestedById: userId,
      notes: data.notes,
      items: {
        create: data.items.map(i => ({
          itemId:     i.itemId,
          batchNo:    i.batchNo,
          expiryDate: i.expiryDate ? new Date(i.expiryDate) : undefined,
          requested:  i.requested,
        })),
      },
    },
    include: { items: true },
  });
  res.status(201).json(transfer);
});

// DISPATCH: deduct stock from source warehouse and mark DISPATCHED
router.post("/:id/dispatch", requireRole("SUPER_ADMIN", "ADMIN", "BUSINESS_ADMIN", "MANAGER"), async (req, res) => {
  const id = req.params.id as string;
  const userId = (req as any).user?.userId;

  const transfer = await prisma.stockTransfer.findUniqueOrThrow({
    where: { id },
    include: { items: true },
  });
  if (transfer.status !== "DRAFT") {
    res.status(400).json({ error: `Cannot dispatch a transfer with status ${transfer.status}` });
    return;
  }

  // Validate stock availability for each line
  for (const line of transfer.items) {
    if (!line.batchNo) continue; // batch-less items checked on receive
    const batch = await prisma.stockBatch.findFirst({
      where: { itemId: line.itemId, batchNo: line.batchNo, warehouseId: transfer.fromWarehouseId, quarantined: false },
    });
    if (!batch || batch.quantity < line.requested) {
      const item = await prisma.item.findUnique({ where: { id: line.itemId }, select: { name: true } });
      res.status(400).json({ error: `Insufficient stock for ${item?.name ?? line.itemId} (batch ${line.batchNo})` });
      return;
    }
  }

  await prisma.$transaction(async tx => {
    for (const line of transfer.items) {
      const qty = r2(line.requested);
      if (line.batchNo) {
        await tx.stockBatch.updateMany({
          where: { itemId: line.itemId, batchNo: line.batchNo, warehouseId: transfer.fromWarehouseId },
          data: { quantity: { decrement: qty } },
        });
      }
      await tx.stockMovement.create({
        data: {
          type: "TRANSFER",
          itemId: line.itemId,
          warehouseId: transfer.fromWarehouseId,
          quantity: -qty,
          reference: transfer.transferNo,
          userId,
          batchNo: line.batchNo ?? null,
          notes: `Transfer to ${transfer.toBranchId}`,
        },
      });
      await tx.stockTransferItem.update({
        where: { id: line.id },
        data: { dispatched: qty },
      });
    }
    await tx.stockTransfer.update({
      where: { id },
      data: { status: "DISPATCHED", dispatchedById: userId, dispatchedAt: new Date() },
    });
  });
  void logAudit(userId, "DISPATCH_TRANSFER", "StockTransfer", id, { transferNo: transfer.transferNo }, transfer.fromBranchId);
  res.json({ success: true });
});

// RECEIVE: add stock to destination warehouse and mark RECEIVED
router.post("/:id/receive", requireRole("SUPER_ADMIN", "ADMIN", "BUSINESS_ADMIN", "MANAGER"), async (req, res) => {
  const id = req.params.id as string;
  const userId = (req as any).user?.userId;
  const { items } = z.object({
    items: z.array(z.object({
      transferItemId: z.string(),
      received:       z.number().nonnegative(),
      batchNo:        z.string().optional(),
    })).optional(),
  }).parse(req.body);

  const transfer = await prisma.stockTransfer.findUniqueOrThrow({
    where: { id },
    include: { items: true },
  });
  if (transfer.status !== "DISPATCHED") {
    res.status(400).json({ error: `Cannot receive a transfer with status ${transfer.status}` });
    return;
  }
  if (!transfer.toWarehouseId) {
    res.status(400).json({ error: "Destination warehouse not set on this transfer" });
    return;
  }

  const receivedMap = new Map((items ?? []).map(i => [i.transferItemId, i]));

  await prisma.$transaction(async tx => {
    for (const line of transfer.items) {
      const override  = receivedMap.get(line.id);
      const qty       = r2(override?.received ?? line.dispatched);
      const batchNo   = override?.batchNo ?? line.batchNo ?? `TRF-${transfer.transferNo}`;

      const existing = await tx.stockBatch.findFirst({
        where: { itemId: line.itemId, batchNo, warehouseId: transfer.toWarehouseId! },
      });
      if (existing) {
        await tx.stockBatch.update({
          where: { id: existing.id },
          data: { quantity: r2(existing.quantity + qty) },
        });
      } else {
        await tx.stockBatch.create({
          data: { batchNo, itemId: line.itemId, warehouseId: transfer.toWarehouseId!, quantity: qty, costPrice: 0,
                  expiryDate: line.expiryDate ?? null },
        });
      }
      await tx.stockMovement.create({
        data: {
          type: "TRANSFER",
          itemId: line.itemId,
          warehouseId: transfer.toWarehouseId!,
          quantity: qty,
          reference: transfer.transferNo,
          userId,
          batchNo,
          notes: `Transfer from ${transfer.fromBranchId}`,
        },
      });
      await tx.stockTransferItem.update({ where: { id: line.id }, data: { received: qty } });
    }
    await tx.stockTransfer.update({
      where: { id },
      data: { status: "RECEIVED", receivedById: userId, receivedAt: new Date() },
    });
  });
  void logAudit(userId, "RECEIVE_TRANSFER", "StockTransfer", id, { transferNo: transfer.transferNo }, transfer.toBranchId);
  res.json({ success: true });
});

// CANCEL: only DRAFT transfers can be cancelled
router.post("/:id/cancel", requireRole("SUPER_ADMIN", "ADMIN", "BUSINESS_ADMIN", "MANAGER"), async (req, res) => {
  const id = req.params.id as string;
  const userId = (req as any).user?.userId;
  const transfer = await prisma.stockTransfer.findUniqueOrThrow({ where: { id } });
  if (transfer.status !== "DRAFT") {
    res.status(400).json({ error: "Only DRAFT transfers can be cancelled" });
    return;
  }
  await prisma.stockTransfer.update({ where: { id }, data: { status: "CANCELLED" } });
  void logAudit(userId, "CANCEL_TRANSFER", "StockTransfer", id, { transferNo: transfer.transferNo }, transfer.fromBranchId);
  res.json({ success: true });
});

export default router;
