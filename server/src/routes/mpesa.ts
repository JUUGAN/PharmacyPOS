import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { initiateSTKPush, querySTKStatus } from "../services/mpesa.service";

const router = Router();

const STKSchema = z.object({
  phone: z.string().min(9),
  amount: z.number().positive(),
  invoiceId: z.string().optional(),
  reference: z.string().default("Payment"),
});

router.post("/stk-push", async (req, res) => {
  const { phone, amount, invoiceId, reference } = STKSchema.parse(req.body);

  const { checkoutRequestId, merchantRequestId } = await initiateSTKPush(phone, amount, reference);

  const tx = await prisma.mpesaTransaction.create({
    data: { checkoutRequestId, merchantRequestId, phone, amount, invoiceId, status: "PENDING" },
  });

  res.json({ checkoutRequestId: tx.checkoutRequestId, message: "STK Push sent. Awaiting customer confirmation." });
});

router.get("/status/:checkoutRequestId", async (req, res) => {
  const tx = await prisma.mpesaTransaction.findUnique({ where: { checkoutRequestId: req.params.checkoutRequestId } });
  if (!tx) { res.status(404).json({ error: "Transaction not found" }); return; }
  res.json({ status: tx.status, mpesaRef: tx.mpesaRef, resultDesc: tx.resultDesc });
});

// Callback from Safaricom (must be publicly accessible)
router.post("/callback", async (req, res) => {
  const body = req.body?.Body?.stkCallback;
  if (!body) { res.json({ ResultCode: 0, ResultDesc: "Accepted" }); return; }

  const { MerchantRequestID, CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = body;
  const data: any = { resultCode: ResultCode, resultDesc: ResultDesc };

  if (ResultCode === 0 && CallbackMetadata?.Item) {
    const items: any[] = CallbackMetadata.Item;
    const mpesaRef = items.find(i => i.Name === "MpesaReceiptNumber")?.Value;
    if (mpesaRef) data.mpesaRef = mpesaRef;
    data.status = "SUCCESS";
  } else {
    data.status = "FAILED";
  }

  await prisma.mpesaTransaction.update({
    where: { checkoutRequestId: CheckoutRequestID },
    data,
  });

  res.json({ ResultCode: 0, ResultDesc: "Accepted" });
});

// Manual confirmation (cashier enters M-Pesa code after customer confirms)
router.post("/confirm", async (req, res) => {
  const { checkoutRequestId, mpesaRef } = req.body;
  const tx = await prisma.mpesaTransaction.update({
    where: { checkoutRequestId },
    data: { status: "SUCCESS", mpesaRef, resultCode: 0, resultDesc: "Manual confirmation" },
  });
  res.json(tx);
});

export default router;
