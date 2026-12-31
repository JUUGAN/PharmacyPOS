import { Router } from "express";
import prisma from "../lib/prisma";

const router = Router();

// ── Banks ─────────────────────────────────────────────────────────────────────

router.get("/", async (_req, res) => {
  const banks = await prisma.bank.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { accounts: true } } },
  });
  res.json(banks);
});

router.post("/", async (req, res) => {
  const { name, shortCode, swiftCode } = req.body;
  if (!name || !shortCode) return res.status(400).json({ error: "name and shortCode required" });
  const bank = await prisma.bank.create({ data: { name, shortCode: shortCode.toUpperCase(), swiftCode } });
  res.status(201).json(bank);
});

router.patch("/:id", async (req, res) => {
  const { name, shortCode, swiftCode, isActive } = req.body;
  const bank = await prisma.bank.update({
    where: { id: req.params.id },
    data: { name, shortCode: shortCode?.toUpperCase(), swiftCode, isActive },
  });
  res.json(bank);
});

router.delete("/:id", async (req, res) => {
  const count = await prisma.companyBankAccount.count({ where: { bankId: req.params.id } });
  if (count > 0) return res.status(409).json({ error: "Bank has linked accounts — deactivate instead" });
  await prisma.bank.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
});

// ── Company Bank Accounts ─────────────────────────────────────────────────────

router.get("/accounts", async (_req, res) => {
  const accounts = await prisma.companyBankAccount.findMany({
    orderBy: [{ isDefault: "desc" }, { accountName: "asc" }],
    include: {
      bank: { select: { id: true, name: true, shortCode: true } },
      glAccount: { select: { id: true, code: true, name: true } },
      _count: { select: { payments: true } },
    },
  });
  res.json(accounts);
});

router.post("/accounts", async (req, res) => {
  const { bankId, accountName, accountNumber, branch, currency, glAccountId, isDefault, notes } = req.body;
  if (!bankId || !accountName || !accountNumber) {
    return res.status(400).json({ error: "bankId, accountName and accountNumber required" });
  }
  if (isDefault) {
    await prisma.companyBankAccount.updateMany({ data: { isDefault: false } });
  }
  const account = await prisma.companyBankAccount.create({
    data: { bankId, accountName, accountNumber, branch, currency: currency ?? "KES", glAccountId, isDefault: !!isDefault, notes },
    include: { bank: true, glAccount: true },
  });
  res.status(201).json(account);
});

router.patch("/accounts/:id", async (req, res) => {
  const { bankId, accountName, accountNumber, branch, currency, glAccountId, isActive, isDefault, notes } = req.body;
  if (isDefault) {
    await prisma.companyBankAccount.updateMany({ where: { id: { not: req.params.id } }, data: { isDefault: false } });
  }
  const account = await prisma.companyBankAccount.update({
    where: { id: req.params.id },
    data: { bankId, accountName, accountNumber, branch, currency, glAccountId, isActive, isDefault, notes },
    include: { bank: true, glAccount: true },
  });
  res.json(account);
});

router.delete("/accounts/:id", async (req, res) => {
  const count = await prisma.payment.count({ where: { bankAccountId: req.params.id } });
  if (count > 0) return res.status(409).json({ error: "Account has linked payments — deactivate instead" });
  await prisma.companyBankAccount.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
});

export default router;
