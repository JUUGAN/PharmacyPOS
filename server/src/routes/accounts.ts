import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const ACC_TYPES = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;

const AccountSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1),
  type: z.enum(ACC_TYPES),
  parentId: z.string().optional(),
});

router.get("/", async (req, res) => {
  const accounts = await prisma.account.findMany({
    where: { isActive: true },
    include: { parent: { select: { code: true, name: true } }, _count: { select: { children: true } } },
    orderBy: { code: "asc" },
  });
  res.json(accounts);
});

router.get("/:id", async (req, res) => {
  const account = await prisma.account.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { parent: true, children: true },
  });
  res.json(account);
});

router.post("/", async (req, res) => {
  const data = AccountSchema.parse(req.body);
  const account = await prisma.account.create({ data: { ...data, parentId: data.parentId || null } });
  res.status(201).json(account);
});

router.put("/:id", async (req, res) => {
  const data = AccountSchema.partial().parse(req.body);
  const account = await prisma.account.update({ where: { id: req.params.id }, data });
  res.json(account);
});

router.delete("/:id", async (req, res) => {
  await prisma.account.update({ where: { id: req.params.id }, data: { isActive: false } });
  res.json({ success: true });
});

export default router;
