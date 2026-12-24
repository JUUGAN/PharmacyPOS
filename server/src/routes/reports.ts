import { Router } from "express";
import prisma from "../lib/prisma";

const router = Router();

// Purchases report — POs, GRNs, Supplier Invoices in a date range
router.get("/purchases", async (req, res) => {
  const { from, to, supplierId, branchId } = req.query as Record<string, string>;

  const dateFilter = {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(new Date(to).setHours(23, 59, 59, 999)) } : {}),
  };
  const hasDate = from || to;

  const [pos, grns, invoices] = await Promise.all([
    // Purchase Orders
    prisma.purchaseOrder.findMany({
      where: {
        ...(supplierId ? { supplierId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(hasDate ? { date: dateFilter } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
        items: { include: { item: { select: { id: true, name: true, code: true, uom: { select: { name: true } } } } } },
      },
      orderBy: { date: "desc" },
    }),

    // GRNs
    prisma.gRN.findMany({
      where: {
        ...(supplierId ? { supplierId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(hasDate ? { date: dateFilter } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
        items: { include: { item: { select: { id: true, name: true, code: true } } } },
      },
      orderBy: { date: "desc" },
    }),

    // Supplier Invoices
    prisma.supplierInvoice.findMany({
      where: {
        ...(supplierId ? { supplierId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(hasDate ? { date: dateFilter } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
        items: { include: { item: { select: { id: true, name: true, code: true } } } },
      },
      orderBy: { date: "desc" },
    }),
  ]);

  // Compute totals
  const poTotal = pos.reduce((s, p) => s + p.items.reduce((si, i) => si + i.quantity * i.unitCost, 0), 0);
  const grnTotal = grns.reduce((s, g) => s + g.items.reduce((si, i) => si + i.quantity * i.unitCost, 0), 0);
  const invoiceTotal = invoices.reduce((s, i) => s + (i.total ?? 0), 0);

  res.json({
    summary: {
      poCount: pos.length, poTotal,
      grnCount: grns.length, grnTotal,
      invoiceCount: invoices.length, invoiceTotal,
    },
    pos, grns, invoices,
  });
});

export default router;
