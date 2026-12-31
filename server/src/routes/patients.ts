import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const PatientSchema = z.object({
  code:      z.string().min(1),
  name:      z.string().min(1),
  phone:     z.string().optional(),
  phone2:    z.string().optional(),
  email:     z.string().email().optional().or(z.literal("")),
  dob:       z.string().datetime().optional().or(z.literal("")).transform(v => v || undefined),
  gender:    z.enum(["M", "F", "OTHER"]).optional(),
  nhifNo:    z.string().optional(),
  kraPin:    z.string().optional(),
  address:   z.string().optional(),
  allergies: z.string().optional(),
  notes:     z.string().optional(),
  branchId:  z.string().optional(),
  isActive:  z.boolean().default(true),
});

router.get("/", async (req, res) => {
  const { q, branchId, page = "1", limit = "50" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where = {
    ...(branchId ? { branchId } : {}),
    ...(q ? {
      OR: [
        { name:    { contains: q, mode: "insensitive" as const } },
        { phone:   { contains: q } },
        { nhifNo:  { contains: q } },
        { code:    { contains: q, mode: "insensitive" as const } },
      ],
    } : {}),
  };
  const [data, total] = await Promise.all([
    prisma.patient.findMany({
      where,
      orderBy: { name: "asc" },
      skip,
      take: parseInt(limit),
      include: { _count: { select: { prescriptions: true, invoices: true } } },
    }),
    prisma.patient.count({ where }),
  ]);
  res.json({ data, total, page: parseInt(page) });
});

router.get("/:id", async (req, res) => {
  const id = req.params.id as string;
  const patient = await prisma.patient.findUniqueOrThrow({
    where: { id },
    include: {
      prescriptions: {
        orderBy: { date: "desc" },
        take: 10,
        include: { items: { include: { item: { select: { name: true, code: true } } } } },
      },
      invoices: {
        where: { type: "INVOICE" },
        orderBy: { date: "desc" },
        take: 10,
        select: { id: true, invoiceNo: true, date: true, total: true, paymentStatus: true },
      },
    },
  });
  res.json(patient);
});

router.post("/", async (req, res) => {
  const data = PatientSchema.parse(req.body);
  const patient = await prisma.patient.create({ data });
  res.status(201).json(patient);
});

router.patch("/:id", async (req, res) => {
  const id = req.params.id as string;
  const data = PatientSchema.partial().parse(req.body);
  const patient = await prisma.patient.update({ where: { id }, data });
  res.json(patient);
});

export default router;
