import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { logAudit } from "../lib/audit";
import { requireRole } from "../middleware/authenticate";
import { r2, calcTotals, computeWavg } from "../lib/invoiceCalc";
import { toN } from "../lib/decimal";

const router = Router();

const PAY_METHODS = ["CASH", "MPESA", "INSURANCE", "CREDIT", "CHEQUE", "CARD"] as const;

const InvoiceItemSchema = z.object({
  itemId: z.string(),
  uomId: z.string().optional(),
  uomFactor: z.number().min(0.0001).default(1),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  discount: z.number().min(0).max(100).optional(),
  taxRate: z.number().min(0).optional(),
  batchNo: z.string().optional(),
});

const InvoiceSchema = z.object({
  customerId:     z.string().optional(),
  patientId:      z.string().optional(),
  prescriptionId: z.string().optional(),
  branchId:       z.string(),
  date:           z.string().optional(),
  dueDate:        z.string().optional(),
  prescriptionNo: z.string().optional(),
  doctorName:     z.string().optional(),
  notes:          z.string().optional(),
  invoiceDiscount: z.number().min(0).optional(),
  // draft: true → save without stock deduction; false (default) → post immediately
  draft: z.boolean().optional().default(false),
  // held: true → suspend sale (HELD status) without stock deduction
  held: z.boolean().optional().default(false),
  items: z.array(InvoiceItemSchema).min(1),
  payments: z.array(z.object({
    method: z.enum(PAY_METHODS),
    amount: z.number().positive(),
    mpesaRef: z.string().optional(),
    chequeNo: z.string().optional(),
    insuranceId: z.string().optional(),
    claimNo: z.string().optional(),
    memberNo: z.string().optional(),
    policyNo: z.string().optional(),
    bankRef: z.string().optional(),
    notes: z.string().optional(),
  })).optional(),
});


// For CASHIER/PHARMACIST: forces their own branch; MANAGER+ can query any
function getBranchScope(req: any): { branchId?: string } {
  const user = req.user;
  if (["CASHIER", "PHARMACIST"].includes(user?.role) && user?.branchId) return { branchId: user.branchId };
  const { branchId } = req.query as Record<string, string>;
  return branchId ? { branchId } : {};
}

router.get("/", async (req, res) => {
  const { date, dateFrom, dateTo, status, search, customerId, type, page = "1", limit = "50" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where: any = {
    ...getBranchScope(req),
    ...(status ? { status } : {}),
    ...(customerId ? { customerId } : {}),
    ...(type ? { type } : { type: "INVOICE" }),
    ...(date ? { date: { gte: new Date(date + "T00:00:00"), lte: new Date(date + "T23:59:59") } } : {}),
    ...(dateFrom || dateTo ? { date: { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) } } : {}),
    ...(search ? { OR: [{ invoiceNo: { contains: search, mode: "insensitive" as const } }, { customer: { name: { contains: search, mode: "insensitive" as const } } }] } : {}),
  };
  const [data, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      skip,
      take: parseInt(limit),
      orderBy: { date: "desc" },
      include: { customer: { select: { name: true, code: true } }, branch: { select: { name: true } } },
    }),
    prisma.invoice.count({ where }),
  ]);
  res.json({ data, total, page: parseInt(page), limit: parseInt(limit) });
});

// ─── Payments register ────────────────────────────────────────────────────────
router.get("/payments", async (req, res) => {
  const { dateFrom, dateTo, method, search, page = "1", limit = "100" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const branchScope = getBranchScope(req);
  const where: any = {};
  if (branchScope.branchId) where.invoice = { branchId: branchScope.branchId };
  if (method) where.method = method;
  if (dateFrom || dateTo) where.date = { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) };
  if (search) where.OR = [{ paymentNo: { contains: search, mode: "insensitive" as const } }, { invoice: { invoiceNo: { contains: search, mode: "insensitive" as const } } }, { customer: { name: { contains: search, mode: "insensitive" as const } } }];
  const [data, total] = await Promise.all([
    prisma.payment.findMany({
      where, skip, take: parseInt(limit), orderBy: { date: "desc" },
      include: { invoice: { select: { invoiceNo: true, total: true } }, customer: { select: { name: true, code: true } } },
    }),
    prisma.payment.count({ where }),
  ]);
  res.json({ data, total });
});

// ─── Customer statement ───────────────────────────────────────────────────────
router.get("/statement/:customerId", async (req, res) => {
  try {
    const { dateFrom, dateTo } = req.query as Record<string, string>;
    const cid = req.params.customerId;
    const where: any = { customerId: cid, status: { not: "VOID" } };
    if (dateFrom || dateTo) where.date = { ...(dateFrom ? { gte: new Date(dateFrom + "T00:00:00") } : {}), ...(dateTo ? { lte: new Date(dateTo + "T23:59:59") } : {}) };
    const [customer, invoices, pdCheques, paymentsOnAccount] = await Promise.all([
      prisma.businessPartner.findUniqueOrThrow({ where: { id: cid }, select: { id: true, name: true, code: true, phone: true, email: true, address: true } }),
      prisma.invoice.findMany({ where, orderBy: { date: "asc" }, include: { payments: { select: { amount: true, method: true, date: true } } } }),
      prisma.pDCheque.findMany({ where: { customerId: cid, status: { notIn: ["CANCELLED"] } }, orderBy: { chequeDate: "asc" }, include: { invoice: { select: { id: true, invoiceNo: true } } } }),
      prisma.paymentOnAccount.findMany({ where: { customerId: cid, status: { notIn: ["APPLIED", "REFUNDED"] } }, orderBy: { createdAt: "desc" } }),
    ]);
    const now = new Date();
    const rows = invoices.map(inv => {
      const daysPastDue = inv.dueDate ? Math.floor((now.getTime() - inv.dueDate.getTime()) / 86400000) : null;
      return { ...inv, daysPastDue };
    });
    const totalBalance = invoices.reduce((s, i) => s + toN(i.balance), 0);

    // Aging by days (using dueDate)
    const aging = { current: 0, days30: 0, days60: 0, days90: 0, days90plus: 0 };
    for (const r of rows) {
      if (toN(r.balance) <= 0) continue;
      const d = r.daysPastDue ?? 0;
      const bal = toN(r.balance);
      if (d <= 0) aging.current += bal;
      else if (d <= 30) aging.days30 += bal;
      else if (d <= 60) aging.days60 += bal;
      else if (d <= 90) aging.days90 += bal;
      else aging.days90plus += bal;
    }

    // Aging by months (using invoice date)
    const startOfMonth = (d: Date, offset: number) => {
      const m = new Date(d.getFullYear(), d.getMonth() - offset, 1);
      return m;
    };
    const endOfMonth = (d: Date, offset: number) => {
      return new Date(d.getFullYear(), d.getMonth() - offset + 1, 0, 23, 59, 59);
    };
    const agingMonths = { current: 0, m1: 0, m2: 0, m3plus: 0 };
    for (const r of rows) {
      if (toN(r.balance) <= 0) continue;
      const invDate = new Date(r.date);
      const bal = toN(r.balance);
      if (invDate >= startOfMonth(now, 0)) agingMonths.current += bal;
      else if (invDate >= startOfMonth(now, 1) && invDate <= endOfMonth(now, 1)) agingMonths.m1 += bal;
      else if (invDate >= startOfMonth(now, 2) && invDate <= endOfMonth(now, 2)) agingMonths.m2 += bal;
      else agingMonths.m3plus += bal;
    }

    // Totals for PD cheques and POA
    const pdTotal = pdCheques.filter(c => c.status === "PENDING").reduce((s, c) => s + toN(c.amount), 0);
    const poaTotal = paymentsOnAccount.reduce((s, p) => s + toN(p.remaining), 0);

    res.json({ customer, invoices: rows, totalBalance, aging, agingMonths, pdCheques, paymentsOnAccount, pdTotal, poaTotal });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Daily report ─────────────────────────────────────────────────────────────
router.get("/reports/daily", async (req, res) => {
  const { date, dateFrom, dateTo } = req.query as Record<string, string>;
  const from = new Date((dateFrom ?? date ?? new Date().toISOString().slice(0, 10)) + "T00:00:00");
  const to   = new Date((dateTo   ?? date ?? new Date().toISOString().slice(0, 10)) + "T23:59:59");
  const dateFilter = { gte: from, lte: to };
  const branchScope = getBranchScope(req);
  const [invoices, payments, topItems] = await Promise.all([
    prisma.invoice.aggregate({
      where: { status: "POSTED", date: dateFilter, ...branchScope },
      _sum: { total: true, paid: true }, _count: { id: true },
    }),
    prisma.payment.groupBy({
      by: ["method"],
      where: { date: dateFilter, ...(branchScope.branchId ? { invoice: { branchId: branchScope.branchId } } : {}) },
      _sum: { amount: true },
    }),
    prisma.invoiceItem.groupBy({
      by: ["itemId"],
      where: { invoice: { status: "POSTED", date: dateFilter, ...branchScope } },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: "desc" } },
      take: 10,
    }),
  ]);
  const itemIds = topItems.map(t => t.itemId);
  const itemNames = itemIds.length > 0
    ? await prisma.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, name: true } })
    : [];
  const nameMap = Object.fromEntries(itemNames.map(i => [i.id, i.name]));
  const topItemsWithName = topItems.map(t => ({ ...t, name: nameMap[t.itemId] ?? t.itemId }));
  res.json({ dateFrom: from.toISOString().slice(0, 10), dateTo: to.toISOString().slice(0, 10), invoices, paymentBreakdown: payments, topItems: topItemsWithName });
});

router.get("/:id", async (req, res) => {
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: req.params.id },
    include: {
      customer: true,
      branch: true,
      user: { select: { id: true, name: true } },
      items: { include: { item: { include: { uom: true } }, uom: true } },
      payments: { include: { collectedBy: { select: { id: true, name: true } } } },
      baseInvoice: { select: { id: true, invoiceNo: true, type: true } },
      creditMemos: { select: { id: true, invoiceNo: true, total: true, date: true, status: true } },
    },
  });
  const userRole = (req as any).user?.role;
  const userBranchId = (req as any).user?.branchId;
  if (["CASHIER", "PHARMACIST"].includes(userRole) && userBranchId && invoice.branchId !== userBranchId) {
    res.status(403).json({ error: "Access denied" });
    return;
  }
  // quotationId is a plain FK — fetch the quotation separately
  let quotation = null;
  if (invoice.quotationId) {
    quotation = await prisma.quotation.findUnique({
      where: { id: invoice.quotationId },
      select: { id: true, quotNo: true, status: true, createdAt: true },
    });
  }
  res.json({ ...invoice, quotation });
});

router.post("/", async (req, res) => {
  const data = InvoiceSchema.parse(req.body);
  const userId = (req as any).user?.userId;
  // Block selling below average cost price
  const itemIds = data.items.map(i => i.itemId);
  const sellingWh = await prisma.warehouse.findFirst({ where: { branchId: data.branchId, isDefault: true } });
  const [costBatchRaw, itemMetas] = await Promise.all([
    // Fetch per-batch cost + quantity so computeWavg can weight correctly.
    // Each batch's costPrice is the running WAVG stored at receipt time (inventory.ts).
    prisma.stockBatch.findMany({
      where: { itemId: { in: itemIds }, quantity: { gt: 0 }, ...(sellingWh ? { warehouseId: sellingWh.id } : {}) },
      select: { itemId: true, quantity: true, costPrice: true },
    }),
    prisma.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, name: true, isControlled: true, requirePrescription: true, interactionWarning: true },
    }),
  ]);
  // WAVG = SUM(qty × costPrice) / SUM(qty) per item — see computeWavg in invoiceCalc.ts
  const costMap: Record<string, number> = {};
  for (const id of itemIds) {
    costMap[id] = computeWavg(
      costBatchRaw.filter(b => b.itemId === id).map(b => ({ quantity: b.quantity, costPrice: toN(b.costPrice) }))
    );
  }
  const nameMap      = Object.fromEntries(itemMetas.map(i => [i.id, i.name]));
  const itemMetaMap  = Object.fromEntries(itemMetas.map(i => [i.id, i]));

  for (const item of data.items) {
    const avgCost = costMap[item.itemId] ?? 0;
    const unitPricePerBase = item.unitPrice / (item.uomFactor ?? 1);
    if (avgCost > 0 && unitPricePerBase < avgCost * 0.999) {
      res.status(400).json({ error: `Price for "${nameMap[item.itemId] ?? item.itemId}" (KES ${item.unitPrice.toFixed(2)}) is below cost (KES ${(avgCost * (item.uomFactor ?? 1)).toFixed(2)})` });
      return;
    }
    // Controlled drugs: prescription number is mandatory at sale time (not for drafts/held)
    const meta = itemMetaMap[item.itemId];
    if (!data.draft && !data.held && meta?.isControlled && !data.prescriptionNo && !data.prescriptionId) {
      res.status(400).json({ error: `"${meta.name}" is a controlled drug. A prescription number is required to dispense it.` });
      return;
    }
    if (!data.draft && !data.held && meta?.requirePrescription && !data.prescriptionNo && !data.prescriptionId) {
      res.status(400).json({ error: `"${meta.name}" requires a valid prescription.` });
      return;
    }
  }

  const { lines, subTotal, discount, taxAmount, total, invoiceDiscount } = calcTotals(data.items, data.invoiceDiscount ?? 0);

  // Determine lifecycle status
  const isSave = data.draft || data.held; // DRAFT or HELD — no stock deduction, no payments
  const invoiceStatus = data.held ? "HELD" : data.draft ? "DRAFT" : "POSTED";

  // A: Require a default warehouse for any posted sale — prevents stock leaking across branches
  if (!isSave && !sellingWh) {
    res.status(400).json({ error: "This branch has no default warehouse configured. Cannot post a sale." });
    return;
  }

  // Validate payment does not exceed invoice total (only for immediate POST)
  const paid = isSave ? 0 : (data.payments ?? []).reduce((s, p) => s + p.amount, 0);
  if (!isSave && paid > total + 0.001) {
    res.status(400).json({ error: `Payment total (KES ${paid.toFixed(2)}) exceeds invoice total (KES ${total.toFixed(2)})` });
    return;
  }

  // Concurrency-safe invoice number via DB sequence
  const [{ nextval: invSeq }] = await prisma.$queryRaw<[{ nextval: bigint }]>`SELECT nextval('invoice_no_seq')`;
  const invoiceNo = `INV-${String(Number(invSeq)).padStart(7, "0")}`;

  const paymentStatus = paid >= total ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";

  const invoice = await prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.create({
      data: {
        invoiceNo,
        customerId:     data.customerId,
        patientId:      data.patientId,
        prescriptionId: data.prescriptionId,
        branchId: data.branchId,
        userId,
        date: data.date ? new Date(data.date) : undefined,
        dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
        prescriptionNo: data.prescriptionNo,
        doctorName: data.doctorName,
        notes: data.notes,
        status: invoiceStatus,
        paymentStatus,
        subTotal,
        discount,
        invoiceDiscount,
        taxAmount,
        total,
        paid,
        balance: total - paid,
      },
    });
    // C: Create invoice items one-by-one to capture IDs in line order.
    // A nested bulk create would need a follow-up findFirst by itemId, which
    // assigns both allocations to the first row when the same item appears twice.
    const invoiceItemIds: string[] = [];
    for (const l of lines) {
      const ii = await tx.invoiceItem.create({
        data: {
          invoiceId: inv.id,
          itemId: l.itemId,
          uomId: l.uomId || null,
          uomFactor: l.uomFactor ?? 1,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          discount: l.discount ?? 0,
          taxRate: l.taxRate ?? 0,
          taxAmount: l.taxAmount,
          lineTotal: l.lineTotal,
          batchNo: l.batchNo,
        },
        select: { id: true },
      });
      invoiceItemIds.push(ii.id);
    }
    if (!isSave) {
      // ── Payments ────────────────────────────────────────────────────────────
      if (data.payments?.length) {
        // Each call to nextval is atomic — no race condition for concurrent sales
        const payNos = await Promise.all(
          data.payments.map(() => tx.$queryRaw<[{ nextval: bigint }]>`SELECT nextval('payment_no_seq')`)
        );
        await tx.payment.createMany({
          data: data.payments.map((p, i) => ({
            paymentNo: `PAY-${String(Number(payNos[i][0].nextval)).padStart(7, "0")}`,
            invoiceId: inv.id,
            customerId: data.customerId,
            method: p.method,
            amount: p.amount,
            mpesaRef: p.mpesaRef,
            chequeNo: p.chequeNo,
            bankRef: p.bankRef,
            insuranceId: p.insuranceId,
            claimNo: p.claimNo,
            memberNo: p.memberNo,
            policyNo: p.policyNo,
            collectedById: userId ?? null,
          })),
        });
        // Record each payment as a cashier entry in the current open shift
        // F: scope to the calling user's own shift so payments land on the right till
        const openShift = await tx.cashierShift.findFirst({
          where: userId
            ? { status: "OPEN", branchId: data.branchId, openedById: userId }
            : { status: "OPEN", branchId: data.branchId },
          orderBy: { openedAt: "desc" },
        });
        if (openShift) {
          for (const p of data.payments) {
            if (p.amount > 0) {
              await tx.cashierEntry.create({
                data: {
                  shiftId: openShift.id,
                  type: "PAYMENT_IN",
                  method: p.method,
                  amount: p.amount,
                  reference: p.mpesaRef || p.chequeNo || undefined,
                  description: `POS Sale ${invoiceNo}`,
                  createdById: userId ?? null,
                },
              });
            }
          }
        }
      }
      // ── Stock deduction: FEFO + warehouse scope ──────────────────────────────
      const wh = sellingWh!; // guaranteed non-null by the guard above
      const now = new Date();
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const invoiceItemId = invoiceItemIds[li]; // C: index-matched, no findFirst needed
        const baseQty = line.quantity * (line.uomFactor ?? 1);
        const itemMeta = await tx.item.findUnique({ where: { id: line.itemId }, select: { isInventoryItem: true, name: true } });
        if (itemMeta?.isInventoryItem !== false) {
          const stock = await tx.stockBatch.aggregate({
            where: {
              itemId: line.itemId,
              quantity: { gt: 0 },
              warehouseId: wh.id,
              OR: [{ expiryDate: null }, { expiryDate: { gt: now } }],
            },
            _sum: { quantity: true },
          });
          const available = stock._sum.quantity ?? 0;
          if (available < baseQty) {
            throw new Error(`Insufficient stock for "${itemMeta?.name ?? line.itemId}" in this branch. Available: ${available} PCS, required: ${baseQty} PCS`);
          }
        }
        // ── FEFO batch allocation — record every batch consumed ─────────────
        let remaining = baseQty;
        const allocations: { batchNo: string; expiryDate: Date | null; quantity: number; costPrice: number }[] = [];
        const batches = await tx.stockBatch.findMany({
          where: {
            itemId: line.itemId,
            quantity: { gt: 0 },
            warehouseId: wh.id,
            OR: [{ expiryDate: null }, { expiryDate: { gt: now } }],
          },
          orderBy: { expiryDate: "asc" }, // FEFO
        });
        // D: Strict batch selection — when caller names a batch, it must exist and
        //    have enough stock; no silent FEFO spill-over to other batches.
        let sortedBatches: typeof batches;
        if (line.batchNo) {
          const requestedBatch = batches.find(b => b.batchNo === line.batchNo);
          if (!requestedBatch) {
            throw new Error(`Batch "${line.batchNo}" for "${itemMeta?.name ?? line.itemId}" not found in this warehouse or has no stock`);
          }
          if (requestedBatch.quantity < baseQty) {
            throw new Error(`Batch "${line.batchNo}" for "${itemMeta?.name ?? line.itemId}" has insufficient stock (${requestedBatch.quantity} PCS available, ${baseQty} PCS required)`);
          }
          sortedBatches = [requestedBatch];
        } else {
          sortedBatches = batches; // FEFO: already ordered by expiryDate asc
        }
        for (const batch of sortedBatches) {
          if (remaining <= 0) break;
          const take = Math.min(batch.quantity, remaining);
          // B: Atomic conditional decrement — prevents concurrent sales from overselling the same batch
          const deducted = await tx.stockBatch.updateMany({
            where: { id: batch.id, quantity: { gte: take } },
            data: { quantity: { decrement: take } },
          });
          if (deducted.count === 0) throw new Error(`Concurrent sale on batch ${batch.batchNo} — please retry`);
          allocations.push({ batchNo: batch.batchNo, expiryDate: batch.expiryDate, quantity: take, costPrice: toN(batch.costPrice) });
          remaining -= take;
        }
        if (allocations.length > 0) {
          const first = allocations[0];
          await tx.invoiceItem.update({
            where: { id: invoiceItemId },
            data: { batchNo: first.batchNo, batchQty: allocations.reduce((s, a) => s + a.quantity, 0), expiryDate: first.expiryDate },
          });
          await tx.invoiceBatchAllocation.createMany({
            data: allocations.map(a => ({
              invoiceId: inv.id,
              invoiceItemId,
              itemId: line.itemId,
              warehouseId: wh.id,
              batchNo: a.batchNo,
              expiryDate: a.expiryDate,
              quantity: a.quantity,
              costPrice: a.costPrice,
            })),
          });
        }
        await tx.stockMovement.create({
          data: { type: "SALE", itemId: line.itemId, warehouseId: wh.id, quantity: -baseQty, reference: invoiceNo, userId: req.user?.userId },
        });
      }
      // H: Controlled drug audit log — transactional; sale must not commit without it
      const controlledLines = data.items.filter(i => itemMetaMap[i.itemId]?.isControlled);
      for (const cdLine of controlledLines) {
        await tx.controlledDrugLog.create({
          data: {
            invoiceId: inv.id,
            itemId: cdLine.itemId,
            patientId: data.patientId ?? null,
            prescriptionNo: data.prescriptionNo ?? data.prescriptionId ?? "N/A",
            quantity: cdLine.quantity,
            pharmacistId: userId ?? null,
            branchId: data.branchId,
          },
        });
      }
      // I: eTIMS compliance outbox — same transaction so the invoice cannot commit without it
      await tx.etrSubmission.upsert({
        where:  { invoiceId: inv.id },
        create: { invoiceId: inv.id, status: "PENDING" },
        update: { status: "PENDING", errorMsg: null },
      });
    }
    return inv;
  });

  // Re-fetch so the response includes batch data written by the FIFO updateMany
  const freshInvoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoice.id },
    include: {
      customer: true,
      branch: true,
      user: { select: { id: true, name: true } },
      items: { include: { item: { include: { uom: true } }, uom: true } },
      payments: { include: { collectedBy: { select: { id: true, name: true } } } },
    },
  });
  res.status(201).json(freshInvoice);
});

// ─── Record payment on existing invoice ──────────────────────────────────────
router.post("/:id/payment", async (req, res) => {
  const schema = z.object({
    method: z.enum(PAY_METHODS),
    amount: z.number().positive(),
    mpesaRef: z.string().optional(),
    chequeNo: z.string().optional(),
    insuranceId: z.string().optional(),
    claimNo: z.string().optional(),
    memberNo: z.string().optional(),
    policyNo: z.string().optional(),
    bankRef: z.string().optional(),
    notes: z.string().optional(),
  });
  const body = schema.parse(req.body);

  // Validate status before entering the transaction (isReversal-style: these
  // fields never change once set, so reading them outside is safe).
  const invoiceHeader = await prisma.invoice.findUniqueOrThrow({
    where: { id: req.params.id },
    select: { id: true, status: true, total: true, customerId: true },
  });
  if (invoiceHeader.status === "VOID") { res.status(400).json({ error: "Cannot receive payment on a voided invoice" }); return; }

  // All balance arithmetic and the payment + invoice update run in ONE
  // serialisable-equivalent transaction so concurrent POST requests can't
  // both read the same balance, both pass the check, and both succeed.
  const [{ nextval: paySeq }] = await prisma.$queryRaw<[{ nextval: bigint }]>`SELECT nextval('payment_no_seq')`;

  const result = await prisma.$transaction(async (tx) => {
    // Re-read the invoice inside the transaction; Prisma's interactive
    // transactions use PostgreSQL's READ COMMITTED isolation, so we lock
    // the row explicitly with a raw SELECT ... FOR UPDATE to prevent
    // concurrent payments from reading a stale balance.
    const inv = await tx.$queryRaw<Array<{ id: string; total: number; paid: number; balance: number }>>`
      SELECT id, total, paid, balance FROM "Invoice" WHERE id = ${invoiceHeader.id} FOR UPDATE
    `;
    const locked = inv[0];
    if (locked.balance <= 0.001) return { error: "Invoice is already fully paid", status: 400 };
    if (body.amount > locked.balance + 0.001) {
      return { error: `Payment amount (${body.amount}) exceeds outstanding balance (${locked.balance.toFixed(2)})`, status: 400 };
    }

    const payment = await tx.payment.create({
      data: {
        paymentNo: `PAY-${String(Number(paySeq)).padStart(7, "0")}`,
        invoiceId: invoiceHeader.id,
        customerId: invoiceHeader.customerId ?? undefined,
        method: body.method,
        amount: body.amount,
        mpesaRef: body.mpesaRef,
        chequeNo: body.chequeNo,
        bankRef: body.bankRef,
        insuranceId: body.insuranceId,
        claimNo: body.claimNo,
        memberNo: body.memberNo,
        policyNo: body.policyNo,
        notes: body.notes,
      },
    });

    const newPaid = r2(locked.paid + body.amount);
    const newBalance = r2(Math.max(0, locked.total - newPaid));
    const paymentStatus = newBalance <= 0.001 ? "PAID" : "PARTIAL";
    await tx.invoice.update({
      where: { id: invoiceHeader.id },
      data: { paid: newPaid, balance: newBalance, paymentStatus },
    });

    return { payment, paymentStatus, paid: newPaid, balance: newBalance, status: 201 };
  });

  if ("error" in result) { res.status(result.status).json({ error: result.error }); return; }
  res.status(201).json({ payment: result.payment, paymentStatus: result.paymentStatus, paid: result.paid, balance: result.balance });
});

// ─── Void invoice — MANAGER or above, mandatory reason ───────────────────────
router.post("/:id/void", requireRole("SUPER_ADMIN", "ADMIN", "BUSINESS_ADMIN", "MANAGER"), async (req, res) => {
  const { reason } = z.object({ reason: z.string().min(3, "A reason of at least 3 characters is required to void an invoice") }).parse(req.body);
  const userId = (req as any).user?.userId;

  const invoiceId = req.params.id as string;
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { items: true },
  });

  if (invoice.status === "VOID") { res.status(400).json({ error: "Invoice already voided" }); return; }
  // J: Any payment — full or partial — must be reversed via a credit note, not a void.
  // Voiding a partially-paid invoice would restore stock but leave orphaned payment records.
  if (toN(invoice.paid) > 0) {
    res.status(400).json({ error: "Cannot void an invoice that has received payment — issue a credit note instead" });
    return;
  }
  if (["DRAFT", "HELD"].includes(invoice.status)) {
    // Drafts/held have no stock deduction — just cancel them
    await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "VOID", notes: (invoice.notes ? invoice.notes + " | " : "") + `VOID: ${reason}` } });
    void logAudit(userId, "VOID_INVOICE", "Invoice", invoice.id, { invoiceNo: invoice.invoiceNo, reason, status: invoice.status }, invoice.branchId);
    res.json({ success: true });
    return;
  }

  // Restore stock to the exact batches originally consumed (FEFO trace).
  // Group allocations by (itemId, warehouseId, batchNo, expiryDate, costPrice)
  // so we can upsert each original batch entry back.
  const allocations = await prisma.invoiceBatchAllocation.findMany({
    where: { invoiceId },
  });

  await prisma.$transaction(async (tx) => {
    if (allocations.length > 0) {
      for (const alloc of allocations) {
        // Allocations created without a warehouse (edge case) are skipped —
        // we cannot restore to a specific StockBatch without a warehouseId.
        if (!alloc.warehouseId) continue;
        const whId = alloc.warehouseId;

        const existing = await tx.stockBatch.findFirst({
          where: { itemId: alloc.itemId, warehouseId: whId, batchNo: alloc.batchNo },
        });
        if (existing) {
          await tx.stockBatch.update({ where: { id: existing.id }, data: { quantity: { increment: alloc.quantity } } });
        } else {
          // Batch was fully consumed — recreate it with the original cost and expiry
          await tx.stockBatch.create({
            data: {
              batchNo: alloc.batchNo,
              itemId: alloc.itemId,
              warehouseId: whId,
              quantity: alloc.quantity,
              costPrice: alloc.costPrice,
              expiryDate: alloc.expiryDate,
            },
          });
        }
        await tx.stockMovement.create({
          data: {
            type: "VOID",
            itemId: alloc.itemId,
            warehouseId: whId,
            quantity: alloc.quantity,
            reference: invoice.invoiceNo,
            notes: `Void: ${reason} (batch ${alloc.batchNo})`,
            userId,
          },
        });
      }
    } else {
      // Fallback for invoices posted before batch allocation was introduced:
      // restore line totals to a VOID-RET holding batch so stock is not lost
      const wh = await tx.warehouse.findFirst({ where: { branchId: invoice.branchId, isDefault: true } });
      if (wh) {
        for (const line of invoice.items) {
          const baseQty = r2(line.quantity * (line.uomFactor ?? 1));
          const existing = await tx.stockBatch.findFirst({ where: { itemId: line.itemId, warehouseId: wh.id, batchNo: "VOID-RET" } });
          if (existing) {
            await tx.stockBatch.update({ where: { id: existing.id }, data: { quantity: { increment: baseQty } } });
          } else {
            await tx.stockBatch.create({ data: { batchNo: "VOID-RET", itemId: line.itemId, warehouseId: wh.id, quantity: baseQty, costPrice: 0 } });
          }
          await tx.stockMovement.create({
            data: { type: "VOID", itemId: line.itemId, warehouseId: wh.id, quantity: baseQty, reference: invoice.invoiceNo, notes: `Void (legacy): ${reason}`, userId },
          });
        }
      }
    }
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { status: "VOID", notes: (invoice.notes ? invoice.notes + " | " : "") + `VOID: ${reason}` },
    });
  });
  void logAudit(userId, "VOID_INVOICE", "Invoice", invoice.id, { invoiceNo: invoice.invoiceNo, reason, total: invoice.total }, invoice.branchId);
  res.json({ success: true });
});

// ─── Post a DRAFT or HELD invoice (runs stock deduction) ─────────────────────
router.post("/:id/post", async (req, res) => {
  const userId = (req as any).user?.userId;
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { items: true },
  });
  if (!["DRAFT", "HELD"].includes(invoice.status)) {
    res.status(400).json({ error: `Invoice is already ${invoice.status} and cannot be posted again` });
    return;
  }

  const wh = await prisma.warehouse.findFirst({ where: { branchId: invoice.branchId, isDefault: true } });
  // A: Require a default warehouse before touching stock
  if (!wh) {
    res.status(400).json({ error: "This branch has no default warehouse configured." });
    return;
  }

  // Pre-fetch item metadata in bulk — avoids N+1 in the transaction and carries isControlled
  const postItemIds = [...new Set(invoice.items.map(l => l.itemId))];
  const postItemMetas = await prisma.item.findMany({
    where: { id: { in: postItemIds } },
    select: { id: true, isInventoryItem: true, isControlled: true, name: true },
  });
  const postItemMetaMap = Object.fromEntries(postItemMetas.map(m => [m.id, m]));

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    for (const line of invoice.items) {
      const baseQty = line.quantity * (line.uomFactor ?? 1);
      const itemMeta = postItemMetaMap[line.itemId];
      if (itemMeta?.isInventoryItem !== false) {
        const stock = await tx.stockBatch.aggregate({
          where: { itemId: line.itemId, quantity: { gt: 0 }, warehouseId: wh.id, OR: [{ expiryDate: null }, { expiryDate: { gt: now } }] },
          _sum: { quantity: true },
        });
        const available = stock._sum.quantity ?? 0;
        if (available < baseQty) {
          throw new Error(`Insufficient stock for "${itemMeta?.name ?? line.itemId}". Available: ${available}, required: ${baseQty}`);
        }
      }
      let remaining = baseQty;
      const allocations: { batchNo: string; expiryDate: Date | null; quantity: number; costPrice: number }[] = [];
      const batches = await tx.stockBatch.findMany({
        where: { itemId: line.itemId, quantity: { gt: 0 }, warehouseId: wh.id, OR: [{ expiryDate: null }, { expiryDate: { gt: now } }] },
        orderBy: { expiryDate: "asc" },
      });
      // D: Strict batch selection — same rule as POST /
      let sortedBatches: typeof batches;
      if (line.batchNo) {
        const requestedBatch = batches.find(b => b.batchNo === line.batchNo);
        if (!requestedBatch) {
          throw new Error(`Batch "${line.batchNo}" for "${itemMeta?.name ?? line.itemId}" not found in this warehouse or has no stock`);
        }
        if (requestedBatch.quantity < baseQty) {
          throw new Error(`Batch "${line.batchNo}" for "${itemMeta?.name ?? line.itemId}" has insufficient stock (${requestedBatch.quantity} PCS available, ${baseQty} PCS required)`);
        }
        sortedBatches = [requestedBatch];
      } else {
        sortedBatches = batches; // FEFO: already ordered by expiryDate asc
      }
      for (const batch of sortedBatches) {
        if (remaining <= 0) break;
        const take = Math.min(batch.quantity, remaining);
        // B: Atomic conditional decrement — prevents concurrent stock overselling
        const deducted = await tx.stockBatch.updateMany({
          where: { id: batch.id, quantity: { gte: take } },
          data: { quantity: { decrement: take } },
        });
        if (deducted.count === 0) throw new Error(`Concurrent update on batch ${batch.batchNo} — please retry`);
        allocations.push({ batchNo: batch.batchNo, expiryDate: batch.expiryDate, quantity: take, costPrice: toN(batch.costPrice) });
        remaining -= take;
      }
      if (allocations.length > 0) {
        const first = allocations[0];
        await tx.invoiceItem.update({
          where: { id: line.id },
          data: { batchNo: first.batchNo, batchQty: allocations.reduce((s, a) => s + a.quantity, 0), expiryDate: first.expiryDate },
        });
        await tx.invoiceBatchAllocation.createMany({
          data: allocations.map(a => ({
            invoiceId: invoice.id,
            invoiceItemId: line.id,
            itemId: line.itemId,
            warehouseId: wh.id,
            batchNo: a.batchNo,
            expiryDate: a.expiryDate,
            quantity: a.quantity,
            costPrice: a.costPrice,
          })),
        });
      }
      await tx.stockMovement.create({
        data: { type: "SALE", itemId: line.itemId, warehouseId: wh.id, quantity: -baseQty, reference: invoice.invoiceNo, userId },
      });
    }
    // H: Controlled drug audit log — same rule as immediate POST; draft post cannot bypass it
    for (const line of invoice.items.filter(l => postItemMetaMap[l.itemId]?.isControlled)) {
      await tx.controlledDrugLog.create({
        data: {
          invoiceId: invoice.id,
          itemId: line.itemId,
          patientId: invoice.patientId ?? null,
          prescriptionNo: invoice.prescriptionNo ?? invoice.prescriptionId ?? "N/A",
          quantity: line.quantity,
          pharmacistId: userId ?? null,
          branchId: invoice.branchId,
        },
      });
    }
    // I: eTIMS compliance outbox — same rule as immediate POST
    await tx.etrSubmission.upsert({
      where:  { invoiceId: invoice.id },
      create: { invoiceId: invoice.id, status: "PENDING" },
      update: { status: "PENDING", errorMsg: null },
    });
    await tx.invoice.update({ where: { id: invoice.id }, data: { status: "POSTED" } });
  });

  const updated = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoice.id },
    include: { customer: true, branch: true, items: { include: { item: { include: { uom: true } }, uom: true, batchAllocations: { orderBy: { createdAt: "asc" } } } }, payments: true },
  });
  res.json(updated);
});

// ─── Hold / Unhold a sale ─────────────────────────────────────────────────────
router.post("/:id/hold", async (req, res) => {
  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: req.params.id } });
  if (!["DRAFT", "HELD"].includes(invoice.status)) {
    res.status(400).json({ error: "Only DRAFT invoices can be placed on hold" });
    return;
  }
  const updated = await prisma.invoice.update({ where: { id: req.params.id }, data: { status: "HELD" } });
  res.json(updated);
});

router.post("/:id/unhold", async (req, res) => {
  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: req.params.id } });
  if (invoice.status !== "HELD") { res.status(400).json({ error: "Invoice is not on hold" }); return; }
  const updated = await prisma.invoice.update({ where: { id: req.params.id }, data: { status: "DRAFT" } });
  res.json(updated);
});

// GET /api/sales/batch-trace/:batchNo — all invoices that consumed a given batch
// Supports product recalls, expiry investigations and supplier claims
router.get("/batch-trace/:batchNo", requireRole("MANAGER"), async (req, res) => {
  const allocations = await prisma.invoiceBatchAllocation.findMany({
    where: { batchNo: req.params.batchNo as string },
    include: {
      invoice: { select: { id: true, invoiceNo: true, date: true, status: true, customer: { select: { name: true } } } },
      item:    { select: { id: true, name: true, code: true } },
      warehouse: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  res.json(allocations);
});

export default router;
