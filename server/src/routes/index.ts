import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import auth from "./auth";
import settings from "./settings";
import branches from "./branches";
import businessPartners from "./businessPartners";
import items from "./items";
import accounts from "./accounts";
import inventory from "./inventory";
import sales from "./sales";
import purchaseOrders from "./purchaseOrders";
import stockAdjustments from "./stockAdjustments";
import quotations from "./quotations";
import cashier from "./cashier";
import mpesa, { mpesaCallbackHandler } from "./mpesa";
import sap from "./sap";
import etr from "./etr";
import supplierInvoices from "./supplierInvoices";
import reports from "./reports";
import assets from "./assets";
import creditMemos from "./creditMemos";
import dataImport from "./dataImport";
import pdCheques from "./pdCheques";
import paymentsOnAccount from "./paymentsOnAccount";
import banks from "./banks";
import tills from "./tills";
import patients from "./patients";
import prescriptions from "./prescriptions";
import stockTransfers from "./stockTransfers";
import prisma from "../lib/prisma";

const router = Router();

// Public routes (no auth)
router.use("/auth", auth);
router.use("/settings", settings);
router.get("/health", async (_req, res) => {
  const m = process.memoryUsage();
  const result: Record<string, any> = {
    status: "ok",
    version: (() => { try { return require("../../package.json").version; } catch { return "1.0.0"; } })(),
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    memory: {
      heapUsedMB: Math.round(m.heapUsed / 1024 / 1024),
      heapTotalMB: Math.round(m.heapTotal / 1024 / 1024),
      rssMB: Math.round(m.rss / 1024 / 1024),
    },
    checks: {} as Record<string, any>,
  };
  // Database connectivity
  try {
    await prisma.$queryRaw`SELECT 1`;
    result.checks.database = "ok";
  } catch (e: any) {
    result.checks.database = "error";
    result.checks.databaseError = e.message?.slice(0, 120);
    result.status = "degraded";
  }
  // eTIMS outbox — pending/failed submissions that need retry
  try {
    result.checks.etrPending = await prisma.etrSubmission.count({
      where: { status: { in: ["PENDING", "FAILED"] }, controlNo: null },
    });
  } catch { result.checks.etrPending = -1; }
  // M-Pesa — transactions pending confirmation in the last 24 hours
  try {
    result.checks.mpesaPending = await prisma.mpesaTransaction.count({
      where: { status: "PENDING", createdAt: { gte: new Date(Date.now() - 86400000) } },
    });
  } catch { result.checks.mpesaPending = -1; }
  res.status(result.status === "ok" ? 200 : 503).json(result);
});

// Safaricom STK callback — public, hardened handler with IP check and idempotency
router.post("/mpesa/callback", mpesaCallbackHandler);

// All routes below require JWT
router.use(authenticate);

router.use("/branches", branches);
router.use("/business-partners", businessPartners);
router.use("/items", items);
router.use("/accounts", accounts);
router.use("/inventory", inventory);
router.use("/sales", sales);
router.use("/purchase-orders", purchaseOrders);
router.use("/stock-adjustments", stockAdjustments);
router.use("/quotations", quotations);
router.use("/cashier", cashier);
router.use("/mpesa", mpesa);
router.use("/etr", etr);
router.use("/supplier-invoices", supplierInvoices);
router.use("/reports", reports);
router.use("/sap", sap);
router.use("/assets", assets);
router.use("/credit-memos", creditMemos);
router.use("/import", dataImport);
router.use("/pd-cheques", pdCheques);
router.use("/payments-on-account", paymentsOnAccount);
router.use("/banks", banks);
router.use("/tills", tills);
router.use("/patients", patients);
router.use("/prescriptions", prescriptions);
router.use("/stock-transfers", stockTransfers);

export default router;
