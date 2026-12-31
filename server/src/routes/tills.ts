import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { requireRole } from "../middleware/authenticate";

const router = Router();

const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN", "BUSINESS_ADMIN", "MANAGER"];

// List tills for a branch
router.get("/", async (req, res) => {
  const { branchId } = req.query as Record<string, string>;
  const tills = await prisma.till.findMany({
    where: { ...(branchId ? { branchId } : {}), isActive: true },
    include: {
      branch: { select: { name: true } },
      _count: { select: { shifts: true } },
    },
    orderBy: [{ branchId: "asc" }, { code: "asc" }],
  });
  // Attach the open shift if any
  const openShifts = await prisma.cashierShift.findMany({
    where: { tillId: { in: tills.map(t => t.id) }, status: "OPEN" },
    select: { id: true, tillId: true, openedAt: true, openedById: true, openingBalance: true },
  });
  const openMap = Object.fromEntries(openShifts.map(s => [s.tillId, s]));
  res.json(tills.map(t => ({ ...t, openShift: openMap[t.id] ?? null })));
});

// Create till
router.post("/", requireRole(...ADMIN_ROLES), async (req, res) => {
  const data = z.object({
    code: z.string().min(1).toUpperCase(),
    name: z.string().min(1),
    branchId: z.string(),
  }).parse(req.body);
  const till = await prisma.till.create({ data });
  res.status(201).json(till);
});

// Update till
router.patch("/:id", requireRole(...ADMIN_ROLES), async (req, res) => {
  const data = z.object({
    name: z.string().optional(),
    isActive: z.boolean().optional(),
  }).parse(req.body);
  const id = req.params.id as string;
  const till = await prisma.till.update({ where: { id }, data });
  res.json(till);
});

// Get shifts for a till
router.get("/:id/shifts", async (req, res) => {
  const { page = "1", limit = "20" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [data, total] = await Promise.all([
    prisma.cashierShift.findMany({
      where: { tillId: req.params.id },
      skip, take: parseInt(limit),
      orderBy: { openedAt: "desc" },
      include: { _count: { select: { entries: true } } },
    }),
    prisma.cashierShift.count({ where: { tillId: req.params.id } }),
  ]);
  res.json({ data, total });
});

export default router;
