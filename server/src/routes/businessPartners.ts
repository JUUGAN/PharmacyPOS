import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";

const router = Router();

const BP_TYPES = ["CUSTOMER", "SUPPLIER", "INSURANCE", "BOTH"] as const;

const BpSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1),
  type: z.enum(BP_TYPES),
  phone: z.string().nullish(),
  phone2: z.string().nullish(),
  email: z.string().email().nullish().or(z.literal("")).or(z.null()),
  address: z.string().nullish(),
  county: z.string().nullish(),
  kraPin: z.string().nullish(),
  nhifNo: z.string().nullish(),
  creditLimit: z.number().min(0).optional(),
  markup: z.number().min(0).optional(),
  useMarkup: z.boolean().optional(),
  notes: z.string().nullish(),
});

router.get("/next-code", async (req, res) => {
  const { type = "CUSTOMER" } = req.query as { type?: string };
  const prefix = type === "SUPPLIER" ? "S" : type === "INSURANCE" ? "I" : "C";
  const count = await prisma.businessPartner.count({ where: { type } });
  const code = `${prefix}${String(count + 1).padStart(5, "0")}`;
  res.json({ code });
});

router.get("/", async (req, res) => {
  const { type, search, page = "1", limit = "50" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where = {
    isActive: true,
    ...(type ? { type } : {}),
    ...(search ? {
      OR: [
        { name: { contains: search, mode: "insensitive" as const } },
        { code: { contains: search, mode: "insensitive" as const } },
        { phone: { contains: search, mode: "insensitive" as const } },
      ],
    } : {}),
  };
  const [data, total] = await Promise.all([
    prisma.businessPartner.findMany({ where, skip, take: parseInt(limit), orderBy: { name: "asc" } }),
    prisma.businessPartner.count({ where }),
  ]);
  res.json({ data, total, page: parseInt(page), limit: parseInt(limit) });
});

router.get("/:id", async (req, res) => {
  const bp = await prisma.businessPartner.findUniqueOrThrow({ where: { id: req.params.id } });
  res.json(bp);
});

router.post("/", async (req, res) => {
  const data = BpSchema.parse(req.body);
  const bp = await prisma.businessPartner.create({ data });
  res.status(201).json(bp);
});

router.put("/:id", async (req, res) => {
  const data = BpSchema.partial().parse(req.body);
  const bp = await prisma.businessPartner.update({ where: { id: req.params.id }, data });
  res.json(bp);
});

router.delete("/:id", async (req, res) => {
  await prisma.businessPartner.update({ where: { id: req.params.id }, data: { isActive: false } });
  res.json({ success: true });
});

export default router;
