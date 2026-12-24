import { Router } from "express";
import prisma from "../lib/prisma";

const router = Router();

const PUBLIC_SETTINGS = ["pharmacy_name", "currency", "vat_rate", "phone", "address", "county"];

router.get("/", async (_req, res) => {
  const settings = await prisma.setting.findMany();
  res.json(settings);
});

router.get("/:key", async (req, res) => {
  const s = await prisma.setting.findUnique({ where: { key: req.params.key } });
  if (!s) { res.status(404).json({ error: "Setting not found" }); return; }
  res.json(s);
});

router.put("/", async (req, res) => {
  const { key, value } = req.body;
  const s = await prisma.setting.upsert({
    where: { key },
    create: { key, value: String(value) },
    update: { value: String(value) },
  });
  res.json(s);
});

router.post("/", async (req, res) => {
  const { key, value } = req.body;
  const s = await prisma.setting.upsert({
    where: { key },
    create: { key, value: String(value) },
    update: { value: String(value) },
  });
  res.json(s);
});

export default router;
