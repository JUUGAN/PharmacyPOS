import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import prisma from "../lib/prisma";
import { authenticate, requireRole, getJwtSecret } from "../middleware/authenticate";

const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN", "BUSINESS_ADMIN"];
const SUPER_ROLES = ["SUPER_ADMIN", "ADMIN"];

function stripPassword<T extends { password?: unknown }>(obj: T): Omit<T, "password"> {
  const { password: _pw, ...rest } = obj;
  return rest;
}

const router = Router();

const LoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

router.post("/login", async (req, res) => {
  const { username, password } = LoginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { username }, include: { branch: true } });
  if (!user || !user.isActive) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const payload = { userId: user.id, username: user.username, name: user.name, role: user.role, branchId: user.branchId ?? undefined };
  const token = jwt.sign(payload, getJwtSecret(), { expiresIn: "24h" });
  res.json({ token, user: { ...payload, branch: user.branch } });
});

router.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    include: { branch: true },
  });
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(stripPassword(user));
});

router.get("/users", authenticate, requireRole(...ADMIN_ROLES), async (_req, res) => {
  const users = await prisma.user.findMany({
    include: { branch: { select: { id: true, name: true } } },
    orderBy: { name: "asc" },
  });
  res.json(users.map(stripPassword));
});

router.post("/users", authenticate, requireRole(...ADMIN_ROLES), async (req, res) => {
  const { username, name, email, password, role, branchId } = req.body;
  if (!SUPER_ROLES.includes(req.user!.role) && SUPER_ROLES.includes(role)) {
    res.status(403).json({ error: "Insufficient permissions to create this role" });
    return;
  }
  if (!password || password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters" });
    return;
  }
  const hashed = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { username, name, email, password: hashed, role: role || "CASHIER", branchId: branchId || null },
  });
  res.status(201).json(stripPassword(user));
});

router.put("/users/:id/password", authenticate, requireRole(...ADMIN_ROLES), async (req, res) => {
  const { password } = req.body;
  if (!password || password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters" });
    return;
  }
  const hashed = await bcrypt.hash(password, 10);
  await prisma.user.update({ where: { id: req.params.id as string }, data: { password: hashed } });
  res.json({ ok: true });
});

router.put("/users/:id", authenticate, requireRole(...ADMIN_ROLES), async (req, res) => {
  const { name, email, role, branchId, isActive } = req.body;
  if (!SUPER_ROLES.includes(req.user!.role) && role && SUPER_ROLES.includes(role)) {
    res.status(403).json({ error: "Insufficient permissions to assign this role" });
    return;
  }
  const user = await prisma.user.update({
    where: { id: req.params.id as string },
    data: { name, email, role, branchId: branchId || null, isActive },
  });
  res.json(stripPassword(user));
});

export default router;
