import { Router } from "express";
import prisma from "../lib/prisma";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const { status, category } = req.query as Record<string, string>;
    const assets = await prisma.asset.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(category ? { category } : {}),
      },
      orderBy: { code: "asc" },
    });
    res.json(assets);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const asset = await prisma.asset.findUnique({ where: { id: req.params.id } });
    if (!asset) return res.status(404).json({ error: "Not found" });
    res.json(asset);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const { purchaseDate, disposalDate, ...rest } = req.body;
    const asset = await prisma.asset.create({
      data: {
        ...rest,
        purchaseDate: new Date(purchaseDate),
        disposalDate: disposalDate ? new Date(disposalDate) : null,
      },
    });
    res.json(asset);
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const { purchaseDate, disposalDate, ...rest } = req.body;
    const asset = await prisma.asset.update({
      where: { id: req.params.id },
      data: {
        ...rest,
        ...(purchaseDate ? { purchaseDate: new Date(purchaseDate) } : {}),
        ...(disposalDate !== undefined ? { disposalDate: disposalDate ? new Date(disposalDate) : null } : {}),
      },
    });
    res.json(asset);
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

router.delete("/:id", async (req, res) => {
  await prisma.asset.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
});

export default router;
