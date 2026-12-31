import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const ItemSchema = z.object({
  code: z.string().min(1).max(30),
  name: z.string().min(1),
  genericName: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  categoryId: z.string(),
  groupId: z.string().optional().nullable().transform(v => v || null),
  uomGroupId: z.string().optional().nullable().transform(v => v || null),
  uomId: z.string(),
  purchaseUomId: z.string().optional().nullable().transform(v => v || null),
  purchaseUomQty: z.number().min(0).optional().nullable(),
  taxGroupId: z.string().optional().nullable().transform(v => v || null),
  barcode: z.string().optional().nullable(),
  sellingPrice: z.number().min(0),
  wholesalePrice: z.number().min(0).optional().nullable(),
  insurancePrice: z.number().min(0).optional().nullable(),
  reorderLevel: z.number().min(0).optional().nullable(),
  isControlled: z.boolean().optional(),
  requirePrescription: z.boolean().optional(),
  isInventoryItem: z.boolean().optional(),
  isSalesItem: z.boolean().optional(),
  isPurchaseItem: z.boolean().optional(),
  isBatchManaged: z.boolean().optional(),
  notes: z.string().optional().nullable(),
});

// ─── Auto-generate next item code ────────────────────────────────────────────
router.get("/next-code", async (req, res) => {
  const prefix = (req.query.prefix as string) || "I";
  // Find the highest code that starts with this prefix followed by digits
  const items = await prisma.item.findMany({
    where: { code: { startsWith: prefix } },
    select: { code: true },
    orderBy: { code: "desc" },
    take: 1,
  });
  let nextNum = 1;
  if (items.length > 0) {
    const last = items[0].code.replace(/[^0-9]/g, "");
    if (last) nextNum = parseInt(last) + 1;
  }
  res.json({ code: `${prefix}${String(nextNum).padStart(5, "0")}` });
});

router.get("/", async (req, res) => {
  const { search, categoryId, page = "1", limit = "50", lowStock } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where: any = {
    isActive: true,
    ...(categoryId ? { categoryId } : {}),
    ...(search ? {
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search, mode: "insensitive" } },
        { genericName: { contains: search, mode: "insensitive" } },
        { barcode: { contains: search, mode: "insensitive" } },
      ],
    } : {}),
  };
  const [rawData, total] = await Promise.all([
    prisma.item.findMany({
      where,
      skip,
      take: parseInt(limit),
      orderBy: { name: "asc" },
      include: { category: true, group: true, uomGroup: true, uom: true, taxGroup: true },
    }),
    prisma.item.count({ where }),
  ]);
  // Attach stock-on-hand totals
  const itemIds = rawData.map(i => i.id);
  const batches = itemIds.length ? await prisma.stockBatch.groupBy({
    by: ["itemId"],
    where: { itemId: { in: itemIds } },
    _sum: { quantity: true },
  }) : [];
  const stockMap = Object.fromEntries(batches.map(b => [b.itemId, b._sum.quantity ?? 0]));
  const data = rawData.map(i => ({ ...i, stockOnHand: stockMap[i.id] ?? 0 }));
  res.json({ data, total, page: parseInt(page), limit: parseInt(limit) });
});

router.get("/search", async (req, res) => {
  const { q, categoryId, forPurchase, limit: limitQ } = req.query as Record<string, string>;
  if ((!q || q.length < 2) && !categoryId) return res.json([]);
  const items = await prisma.item.findMany({
    where: {
      isActive: true,
      ...(forPurchase === "1" ? { isPurchaseItem: true } : { isSalesItem: true }),
      ...(categoryId ? { categoryId } : {}),
      ...(q && q.length >= 2 ? {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { code: { contains: q, mode: "insensitive" } },
          { genericName: { contains: q, mode: "insensitive" } },
          { barcode: q },
        ],
      } : {}),
    },
    take: Math.min(parseInt(limitQ ?? "30"), 100),
    orderBy: { name: "asc" },
    include: { uom: true, taxGroup: true, uomGroup: { include: { baseUom: true, lines: { include: { uom: true } } } } },
  });
  // Attach stockOnHand
  const ids = items.map(i => i.id);
  const [stockBatches, costBatches] = await Promise.all([
    ids.length ? prisma.stockBatch.groupBy({ by: ["itemId"], where: { itemId: { in: ids } }, _sum: { quantity: true } }) : Promise.resolve([]),
    ids.length ? prisma.stockBatch.groupBy({ by: ["itemId"], where: { itemId: { in: ids }, quantity: { gt: 0 } }, _avg: { costPrice: true } }) : Promise.resolve([]),
  ]);
  const stockMap = Object.fromEntries(stockBatches.map(b => [b.itemId, b._sum.quantity ?? 0]));
  const costMap = Object.fromEntries(costBatches.map(b => [b.itemId, b._avg.costPrice ?? 0]));
  return res.json(items.map(i => ({ ...i, stockOnHand: stockMap[i.id] ?? 0, avgCostPrice: costMap[i.id] ?? 0 })));
});

// Barcode lookup — must be defined BEFORE /:id to avoid shadowing
router.get("/barcode/:barcode", async (req, res) => {
  const barcode = req.params.barcode as string;
  const item = await prisma.item.findFirst({
    where: { barcode, isActive: true },
    include: {
      uom: true,
      taxGroup: true,
      uomGroup: { include: { lines: { include: { uom: true } } } },
    },
  });
  if (!item) { res.status(404).json({ error: `No item found for barcode ${barcode}` }); return; }
  res.json(item);
});

// Price lookup for a specific pricelist and UoM
router.get("/:id/price", async (req, res) => {
  const itemId = req.params.id as string;
  const { pricelistId, uomId } = req.query as Record<string, string>;
  if (!pricelistId) {
    const item = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { sellingPrice: true, wholesalePrice: true, insurancePrice: true } });
    res.json(item);
    return;
  }
  const entry = await prisma.pricelistEntry.findFirst({
    where: { pricelistId, itemId, ...(uomId ? { uomId } : {}) },
    include: { uom: true },
  });
  if (!entry) {
    const item = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { sellingPrice: true } });
    res.json({ unitPrice: item.sellingPrice, source: "default" });
    return;
  }
  res.json({ unitPrice: entry.unitPrice, uomId: entry.uomId, uomName: entry.uom.name, source: "pricelist" });
});

router.get("/:id", async (req, res) => {
  const [item, stockBatches, costBatches] = await Promise.all([
    prisma.item.findUniqueOrThrow({
      where: { id: req.params.id },
      include: { category: true, group: true, uomGroup: { include: { baseUom: true, lines: { include: { uom: true } } } }, uom: true, purchaseUom: true, taxGroup: true, suppliers: { include: { businessPartner: true } }, uomConversions: { include: { fromUom: true, toUom: true } }, pricelistEntries: { include: { pricelist: true, uom: true } } },
    }),
    prisma.stockBatch.groupBy({ by: ["itemId"], where: { itemId: req.params.id }, _sum: { quantity: true } }),
    prisma.stockBatch.groupBy({ by: ["itemId"], where: { itemId: req.params.id, quantity: { gt: 0 } }, _avg: { costPrice: true } }),
  ]);
  res.json({
    ...item,
    stockOnHand: stockBatches[0]?._sum.quantity ?? 0,
    avgCostPrice: costBatches[0]?._avg.costPrice ?? 0,
  });
});

router.get("/:id/stock", async (req, res) => {
  const batches = await prisma.stockBatch.findMany({
    where: { itemId: req.params.id, quantity: { gt: 0 } },
    include: { warehouse: { include: { branch: true } } },
    orderBy: { expiryDate: "asc" },
  });
  const total = batches.reduce((sum, b) => sum + b.quantity, 0);
  res.json({ total, batches });
});

// Stock audit trail — paginated movements with running balance
router.get("/:id/movements", async (req, res) => {
  const { page = "1", limit = "50", dateFrom, dateTo } = req.query as Record<string, string>;
  const pageNum = parseInt(page);
  const pageSize = parseInt(limit);
  const where: any = { itemId: req.params.id };
  if (dateFrom || dateTo) {
    where.date = {
      ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
      ...(dateTo ? { lte: new Date(dateTo + "T23:59:59.999Z") } : {}),
    };
  }
  const [movements, total] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      include: { warehouse: true, user: { select: { name: true, username: true } } },
      orderBy: { date: "asc" },
      skip: (pageNum - 1) * pageSize,
      take: pageSize,
    }),
    prisma.stockMovement.count({ where }),
  ]);
  // Compute running balance from all movements up to this page
  const allBefore = pageNum > 1 ? await prisma.stockMovement.aggregate({
    where: { itemId: req.params.id, date: { lt: movements[0]?.date } },
    _sum: { quantity: true },
  }) : null;
  let balance = allBefore?._sum.quantity ?? 0;
  const rows = movements.map(m => {
    balance += m.quantity;
    return { ...m, balance };
  });
  res.json({ data: rows, total, page: pageNum, limit: pageSize });
});

router.post("/", async (req, res) => {
  const data = ItemSchema.parse(req.body);
  const item = await prisma.item.create({ data: { ...data, purchaseUomQty: data.purchaseUomQty ?? undefined } as any });
  res.status(201).json(item);
});

router.put("/:id", async (req, res) => {
  const data = ItemSchema.partial().parse(req.body);
  const item = await prisma.item.update({ where: { id: req.params.id as string }, data: data as any });
  res.json(item);
});

router.delete("/:id", async (req, res) => {
  await prisma.item.update({ where: { id: req.params.id }, data: { isActive: false } });
  res.json({ success: true });
});

// ─── CATEGORIES ──────────────────────────────────────────────────────────────

router.get("/meta/categories", async (req, res) => {
  const cats = await prisma.itemCategory.findMany({
    where: { isActive: true },
    include: {
      children: true,
      groups: true,
      _count: { select: { items: { where: { isActive: true } } } },
    },
    orderBy: { name: "asc" },
  });
  res.json(cats);
});

router.post("/meta/categories", async (req, res) => {
  const data = z.object({ code: z.string(), name: z.string(), sector: z.string().optional(), parentId: z.string().optional() }).parse(req.body);
  const cat = await prisma.itemCategory.create({ data });
  res.status(201).json(cat);
});

router.put("/meta/categories/:id", async (req, res) => {
  const data = z.object({ code: z.string().optional(), name: z.string().optional(), sector: z.string().optional(), isActive: z.boolean().optional() }).parse(req.body);
  const cat = await prisma.itemCategory.update({ where: { id: req.params.id }, data });
  res.json(cat);
});

// ─── ITEM GROUPS ──────────────────────────────────────────────────────────────

router.get("/meta/item-groups", async (req, res) => {
  const { categoryId } = req.query as Record<string, string>;
  const groups = await prisma.itemGroup.findMany({
    where: { isActive: true, ...(categoryId ? { categoryId } : {}) },
    include: { category: true },
    orderBy: { name: "asc" },
  });
  res.json(groups);
});

router.post("/meta/item-groups", async (req, res) => {
  const data = z.object({ code: z.string(), name: z.string(), categoryId: z.string().optional() }).parse(req.body);
  const g = await prisma.itemGroup.create({ data, include: { category: true } });
  res.status(201).json(g);
});

router.put("/meta/item-groups/:id", async (req, res) => {
  const data = z.object({ code: z.string().optional(), name: z.string().optional(), categoryId: z.string().optional(), isActive: z.boolean().optional() }).parse(req.body);
  const g = await prisma.itemGroup.update({ where: { id: req.params.id }, data, include: { category: true } });
  res.json(g);
});

router.delete("/meta/item-groups/:id", async (req, res) => {
  await prisma.itemGroup.update({ where: { id: req.params.id }, data: { isActive: false } });
  res.json({ success: true });
});

// ─── UOMs ────────────────────────────────────────────────────────────────────

router.get("/meta/uoms", async (req, res) => {
  const uoms = await prisma.unitOfMeasure.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
  res.json(uoms);
});

router.post("/meta/uoms", async (req, res) => {
  const data = z.object({ code: z.string(), name: z.string() }).parse(req.body);
  const uom = await prisma.unitOfMeasure.create({ data });
  res.status(201).json(uom);
});

router.put("/meta/uoms/:id", async (req, res) => {
  const data = z.object({ code: z.string().optional(), name: z.string().optional(), isActive: z.boolean().optional() }).parse(req.body);
  const uom = await prisma.unitOfMeasure.update({ where: { id: req.params.id }, data });
  res.json(uom);
});

// UoM Conversions (global or per-item)
router.get("/meta/uom-conversions", async (req, res) => {
  const { itemId } = req.query as Record<string, string>;
  const convs = await prisma.uomConversion.findMany({
    where: itemId ? { itemId } : { itemId: null },
    include: { fromUom: true, toUom: true },
  });
  res.json(convs);
});

router.post("/meta/uom-conversions", async (req, res) => {
  const data = z.object({
    fromUomId: z.string(), toUomId: z.string(), factor: z.number().positive(), itemId: z.string().optional(),
  }).parse(req.body);
  const conv = await prisma.uomConversion.create({ data: { ...data, itemId: data.itemId ?? null }, include: { fromUom: true, toUom: true } });
  res.status(201).json(conv);
});

router.delete("/meta/uom-conversions/:id", async (req, res) => {
  await prisma.uomConversion.delete({ where: { id: req.params.id } });
  res.json({ success: true });
});

// ─── TAX GROUPS ───────────────────────────────────────────────────────────────

router.get("/meta/tax-groups", async (req, res) => {
  const tg = await prisma.taxGroup.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
  res.json(tg);
});

router.post("/meta/tax-groups", async (req, res) => {
  const data = z.object({ code: z.string(), name: z.string(), rate: z.number().min(0).max(100) }).parse(req.body);
  const tg = await prisma.taxGroup.create({ data });
  res.status(201).json(tg);
});

router.put("/meta/tax-groups/:id", async (req, res) => {
  const data = z.object({ code: z.string().optional(), name: z.string().optional(), rate: z.number().min(0).max(100).optional(), isActive: z.boolean().optional() }).parse(req.body);
  const tg = await prisma.taxGroup.update({ where: { id: req.params.id }, data });
  res.json(tg);
});

// ─── PRICELISTS ───────────────────────────────────────────────────────────────

router.get("/meta/pricelists", async (req, res) => {
  const lists = await prisma.pricelist.findMany({
    where: { isActive: true },
    include: { entries: { include: { item: true, uom: true } } },
    orderBy: { name: "asc" },
  });
  res.json(lists);
});

router.post("/meta/pricelists", async (req, res) => {
  const data = z.object({ code: z.string(), name: z.string(), description: z.string().optional(), isDefault: z.boolean().optional(), currency: z.string().optional() }).parse(req.body);
  if (data.isDefault) await prisma.pricelist.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
  const pl = await prisma.pricelist.create({ data });
  res.status(201).json(pl);
});

router.put("/meta/pricelists/:id", async (req, res) => {
  const data = z.object({ code: z.string().optional(), name: z.string().optional(), description: z.string().optional(), isDefault: z.boolean().optional(), isActive: z.boolean().optional() }).parse(req.body);
  if (data.isDefault) await prisma.pricelist.updateMany({ where: { isDefault: true, NOT: { id: req.params.id } }, data: { isDefault: false } });
  const pl = await prisma.pricelist.update({ where: { id: req.params.id }, data });
  res.json(pl);
});

// Pricelist entries — bulk upsert for one item
router.get("/meta/pricelists/:id/entries", async (req, res) => {
  const entries = await prisma.pricelistEntry.findMany({
    where: { pricelistId: req.params.id },
    include: { item: true, uom: true },
    orderBy: [{ item: { name: "asc" } }],
  });
  res.json(entries);
});

router.put("/meta/pricelists/:id/entries/item/:itemId", async (req, res) => {
  const rows = z.array(z.object({ uomId: z.string(), unitPrice: z.number().min(0) })).parse(req.body);
  const pricelistId = req.params.id;
  const itemId = req.params.itemId;
  const results = await Promise.all(rows.map(r =>
    prisma.pricelistEntry.upsert({
      where: { pricelistId_itemId_uomId: { pricelistId, itemId, uomId: r.uomId } },
      create: { pricelistId, itemId, uomId: r.uomId, unitPrice: r.unitPrice },
      update: { unitPrice: r.unitPrice },
      include: { uom: true },
    })
  ));
  res.json(results);
});

// ─── UOM GROUPS ───────────────────────────────────────────────────────────────

router.get("/meta/uom-groups", async (req, res) => {
  const groups = await prisma.uomGroup.findMany({
    where: { isActive: true },
    include: { baseUom: true, lines: { include: { uom: true }, orderBy: { factor: "asc" } } },
    orderBy: { name: "asc" },
  });
  res.json(groups);
});

router.post("/meta/uom-groups", async (req, res) => {
  const data = z.object({ code: z.string(), name: z.string(), baseUomId: z.string() }).parse(req.body);
  const g = await prisma.uomGroup.create({ data, include: { baseUom: true, lines: { include: { uom: true } } } });
  res.status(201).json(g);
});

router.put("/meta/uom-groups/:id", async (req, res) => {
  const data = z.object({ code: z.string().optional(), name: z.string().optional(), baseUomId: z.string().optional(), isActive: z.boolean().optional() }).parse(req.body);
  const g = await prisma.uomGroup.update({ where: { id: req.params.id }, data, include: { baseUom: true, lines: { include: { uom: true } } } });
  res.json(g);
});

router.delete("/meta/uom-groups/:id", async (req, res) => {
  await prisma.uomGroup.update({ where: { id: req.params.id }, data: { isActive: false } });
  res.json({ success: true });
});

// UomGroup lines
router.post("/meta/uom-groups/:id/lines", async (req, res) => {
  const data = z.object({ uomId: z.string(), factor: z.number().positive() }).parse(req.body);
  const line = await prisma.uomGroupLine.upsert({
    where: { uomGroupId_uomId: { uomGroupId: req.params.id, uomId: data.uomId } },
    create: { ...data, uomGroupId: req.params.id },
    update: { factor: data.factor },
    include: { uom: true },
  });
  res.status(201).json(line);
});

router.put("/meta/uom-groups/:id/lines/:lineId", async (req, res) => {
  const { factor } = z.object({ factor: z.number().positive() }).parse(req.body);
  const line = await prisma.uomGroupLine.update({ where: { id: req.params.lineId }, data: { factor }, include: { uom: true } });
  res.json(line);
});

router.delete("/meta/uom-groups/:id/lines/:lineId", async (req, res) => {
  await prisma.uomGroupLine.delete({ where: { id: req.params.lineId } });
  res.json({ success: true });
});

// ─── ITEM SUPPLIERS ───────────────────────────────────────────────────────────

router.get("/:id/suppliers", async (req, res) => {
  const suppliers = await prisma.itemSupplier.findMany({
    where: { itemId: req.params.id },
    include: { businessPartner: true },
    orderBy: [{ isPreferred: "desc" }, { createdAt: "asc" }],
  });
  res.json(suppliers);
});

router.post("/:id/suppliers", async (req, res) => {
  const data = z.object({
    businessPartnerId: z.string(),
    isPreferred: z.boolean().optional(),
    supplierCode: z.string().optional(),
    leadTimeDays: z.number().int().min(0).optional(),
    lastCost: z.number().min(0).optional(),
    notes: z.string().optional(),
  }).parse(req.body);
  if (data.isPreferred) {
    await prisma.itemSupplier.updateMany({ where: { itemId: req.params.id }, data: { isPreferred: false } });
  }
  const s = await prisma.itemSupplier.upsert({
    where: { itemId_businessPartnerId: { itemId: req.params.id, businessPartnerId: data.businessPartnerId } },
    create: { ...data, itemId: req.params.id },
    update: data,
    include: { businessPartner: true },
  });
  res.status(201).json(s);
});

router.delete("/:id/suppliers/:supplierId", async (req, res) => {
  await prisma.itemSupplier.delete({ where: { id: req.params.supplierId } });
  res.json({ success: true });
});

export default router;
