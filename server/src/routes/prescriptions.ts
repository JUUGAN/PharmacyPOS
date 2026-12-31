import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { logAudit } from "../lib/audit";

const router = Router();

const RxItemSchema = z.object({
  itemId:       z.string(),
  quantity:     z.number().positive(),
  instructions: z.string().optional(),
});

const PrescriptionSchema = z.object({
  rxNo:         z.string().min(1),
  patientId:    z.string(),
  branchId:     z.string().optional(),
  doctorName:   z.string().min(1),
  doctorPin:    z.string().optional(),
  facilityName: z.string().optional(),
  date:         z.string().datetime().optional(),
  expiryDate:   z.string().datetime().optional(),
  notes:        z.string().optional(),
  items:        z.array(RxItemSchema).min(1),
});

router.get("/", async (req, res) => {
  const { patientId, status, branchId, q, page = "1", limit = "50" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where = {
    ...(patientId ? { patientId } : {}),
    ...(status   ? { status }    : {}),
    ...(branchId ? { branchId }  : {}),
    ...(q ? {
      OR: [
        { rxNo:        { contains: q, mode: "insensitive" as const } },
        { doctorName:  { contains: q, mode: "insensitive" as const } },
        { patient: { name: { contains: q, mode: "insensitive" as const } } },
      ],
    } : {}),
  };
  const [data, total] = await Promise.all([
    prisma.prescription.findMany({
      where,
      orderBy: { date: "desc" },
      skip,
      take: parseInt(limit),
      include: {
        patient: { select: { id: true, name: true, phone: true } },
        items:   { include: { item: { select: { name: true, code: true, isControlled: true } } } },
        _count:  { select: { invoices: true } },
      },
    }),
    prisma.prescription.count({ where }),
  ]);
  res.json({ data, total, page: parseInt(page) });
});

router.get("/:id", async (req, res) => {
  const id = req.params.id as string;
  const rx = await prisma.prescription.findUniqueOrThrow({
    where: { id },
    include: {
      patient: true,
      items:   { include: { item: { select: { id: true, name: true, code: true, isControlled: true, uom: { select: { name: true } } } } } },
      invoices: {
        select: { id: true, invoiceNo: true, date: true, total: true },
        orderBy: { date: "desc" },
      },
    },
  });
  res.json(rx);
});

router.post("/", async (req, res) => {
  const data = PrescriptionSchema.parse(req.body);
  const { items, ...rest } = data;
  const rx = await prisma.prescription.create({
    data: {
      ...rest,
      date:       rest.date       ? new Date(rest.date)       : undefined,
      expiryDate: rest.expiryDate ? new Date(rest.expiryDate) : undefined,
      items: { create: items },
    },
    include: { patient: { select: { name: true } }, items: true },
  });
  res.status(201).json(rx);
});

router.patch("/:id/status", async (req, res) => {
  const id = req.params.id as string;
  const { status } = z.object({
    status: z.enum(["OPEN", "PARTIAL", "FULFILLED", "EXPIRED", "CANCELLED"]),
  }).parse(req.body);
  const userId = (req as any).user?.userId;
  const rx = await prisma.prescription.update({ where: { id }, data: { status } });
  void logAudit(userId, "UPDATE_PRESCRIPTION_STATUS", "Prescription", id, { status });
  res.json(rx);
});

// Record a dispensing event (called by sales route when selling Rx items)
// and update dispensed quantities on each PrescriptionItem
router.post("/:id/dispense", async (req, res) => {
  const rxId = req.params.id as string;
  const { invoiceId, items } = z.object({
    invoiceId: z.string(),
    items: z.array(z.object({ prescriptionItemId: z.string(), dispensed: z.number().positive() })),
  }).parse(req.body);

  const rx = await prisma.$transaction(async tx => {
    for (const line of items) {
      const rxItem = await tx.prescriptionItem.findUniqueOrThrow({ where: { id: line.prescriptionItemId } });
      await tx.prescriptionItem.update({
        where: { id: rxItem.id },
        data: { dispensed: rxItem.dispensed + line.dispensed },
      });
    }
    // Check if fully fulfilled
    const updated = await tx.prescription.findUniqueOrThrow({
      where: { id: rxId },
      include: { items: true },
    });
    const allFulfilled = updated.items.every(i => i.dispensed >= i.quantity);
    const anyDispensed = updated.items.some(i => i.dispensed > 0);
    const newStatus = allFulfilled ? "FULFILLED" : anyDispensed ? "PARTIAL" : updated.status;
    return tx.prescription.update({
      where: { id: rxId },
      data: { status: newStatus },
    });
  });
  res.json(rx);
});

export default router;
