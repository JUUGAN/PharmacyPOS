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
import mpesa from "./mpesa";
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
  const result: Record<string, any> = {
    status: "ok",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date(),
    memory: (() => {
      const m = process.memoryUsage();
      return { heapUsedMB: Math.round(m.heapUsed / 1024 / 1024), heapTotalMB: Math.round(m.heapTotal / 1024 / 1024), rssMB: Math.round(m.rss / 1024 / 1024) };
    })(),
    checks: {} as Record<string, string>,
  };
  // Database check
  try {
    await prisma.$queryRaw`SELECT 1`;
    result.checks.database = "ok";
  } catch (e: any) {
    result.checks.database = "error";
    result.checks.databaseError = e.message?.slice(0, 120);
    result.status = "degraded";
  }
  res.status(result.status === "ok" ? 200 : 503).json(result);
});

// Safaricom callback — must be reachable without auth
router.post("/mpesa/callback", async (req, res) => {
  const body = req.body?.Body?.stkCallback;
  if (!body) { res.json({ ResultCode: 0, ResultDesc: "Accepted" }); return; }
  const { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = body;
  const data: any = { resultCode: ResultCode, resultDesc: ResultDesc };
  if (ResultCode === 0 && CallbackMetadata?.Item) {
    const mpesaRef = CallbackMetadata.Item.find((i: any) => i.Name === "MpesaReceiptNumber")?.Value;
    if (mpesaRef) data.mpesaRef = mpesaRef;
    data.status = "SUCCESS";
  } else {
    data.status = "FAILED";
  }
  await prisma.mpesaTransaction.updateMany({ where: { checkoutRequestId: CheckoutRequestID }, data });
  res.json({ ResultCode: 0, ResultDesc: "Accepted" });
});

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
