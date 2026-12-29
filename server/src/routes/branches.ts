import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const BranchSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  county: z.string().optional(),
  isHQ: z.boolean().optional(),
  posPaymentsEnabled: z.boolean().optional(),
});

router.get("/", async (req, res) => {
  const branches = await prisma.branch.findMany({
    where: { isActive: req.query.all === "true" ? undefined : true },
    include: { _count: { select: { users: true, warehouses: true } } },
    orderBy: { name: "asc" },
  });
  res.json(branches);
});

router.get("/:id", async (req, res) => {
  const branch = await prisma.branch.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { warehouses: true, _count: { select: { users: true } } },
  });
  res.json(branch);
});

router.post("/", async (req, res) => {
  const data = BranchSchema.parse(req.body);
  const branch = await prisma.branch.create({ data });
  res.status(201).json(branch);
});

router.put("/:id", async (req, res) => {
  const data = BranchSchema.partial().parse(req.body);
  const branch = await prisma.branch.update({ where: { id: req.params.id }, data });
  res.json(branch);
});

router.delete("/:id", async (req, res) => {
  await prisma.branch.update({ where: { id: req.params.id }, data: { isActive: false } });
  res.json({ success: true });
});

// Warehouses sub-resource
router.get("/:id/warehouses", async (req, res) => {
  const warehouses = await prisma.warehouse.findMany({
    where: { branchId: req.params.id, isActive: true },
    orderBy: { name: "asc" },
  });
  res.json(warehouses);
});

router.post("/:id/warehouses", async (req, res) => {
  const data = z.object({ code: z.string(), name: z.string(), isDefault: z.boolean().optional() }).parse(req.body);
  const wh = await prisma.warehouse.create({ data: { ...data, branchId: req.params.id } });
  res.status(201).json(wh);
});

export default router;
