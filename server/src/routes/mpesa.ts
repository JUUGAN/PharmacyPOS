import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { initiateSTKPush } from "../services/mpesa.service";
import { toN } from "../lib/decimal";

const router = Router();

const r2 = (n: number) => Math.round(n * 100) / 100;

// Safaricom Daraja callback IP ranges
function isSafaricomIp(ip: string): boolean {
  if (process.env.MPESA_SKIP_IP_CHECK === "true") return true;
  return ip.startsWith("196.201.214.") || ip.startsWith("196.201.213.");
}

const STKSchema = z.object({
  phone: z.string().min(9),
  amount: z.number().positive(),
  invoiceId: z.string().optional(),
  reference: z.string().default("Payment"),
});

router.post("/stk-push", async (req, res) => {
  const { phone, amount, invoiceId, reference } = STKSchema.parse(req.body);

  // Duplicate guard: don't push again if invoice already has a PENDING push
  if (invoiceId) {
    const pending = await prisma.mpesaTransaction.findFirst({
      where: { invoiceId, status: "PENDING" },
    });
    if (pending) {
      res.json({ checkoutRequestId: pending.checkoutRequestId, message: "STK Push already pending." });
      return;
    }
  }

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

// Callback from Safaricom.
// Exported so routes/index.ts can register it at the public (pre-auth) level.
export const mpesaCallbackHandler: import("express").RequestHandler = async (req, res) => {
  // Always ACK 200 immediately — Safaricom will retry on non-200
  res.json({ ResultCode: 0, ResultDesc: "Accepted" });

  // IP allowlist: only process from known Safaricom ranges
  const rawIp = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim()
    ?? req.socket.remoteAddress ?? "";
  if (!isSafaricomIp(rawIp)) {
    console.warn(`[M-Pesa] Callback rejected from untrusted IP: ${rawIp}`);
    return;
  }

  const body = req.body?.Body?.stkCallback;
  if (!body) return;

  const { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = body;

  try {
    // Idempotency: skip if this checkout was already processed successfully
    const tx = await prisma.mpesaTransaction.findUnique({ where: { checkoutRequestId: CheckoutRequestID } });
    if (!tx || tx.status === "SUCCESS") return;

    if (ResultCode === 0 && CallbackMetadata?.Item) {
      const items: any[] = CallbackMetadata.Item;
      const mpesaRef = items.find((i: any) => i.Name === "MpesaReceiptNumber")?.Value as string | undefined;
      if (!mpesaRef) {
        console.warn("[M-Pesa] Callback ResultCode=0 but no MpesaReceiptNumber");
        return;
      }

      await prisma.mpesaTransaction.update({
        where: { checkoutRequestId: CheckoutRequestID },
        data: { status: "SUCCESS", mpesaRef, resultCode: ResultCode, resultDesc: ResultDesc },
      });

      // Auto-apply payment to invoice on confirmed callback (not on STK Push)
      if (tx.invoiceId) {
        await applyMpesaPaymentToInvoice(tx.invoiceId, toN(tx.amount), mpesaRef, tx.phone);
      }
    } else {
      await prisma.mpesaTransaction.update({
        where: { checkoutRequestId: CheckoutRequestID },
        data: { status: "FAILED", resultCode: ResultCode, resultDesc: ResultDesc },
      });
    }
  } catch (err: any) {
    console.error("[M-Pesa] Callback processing error:", err.message);
  }
};

// Register callback within the mpesa router too (authenticated context uses same handler)
router.post("/callback", mpesaCallbackHandler);

// Auto-apply M-Pesa payment to a posted invoice (idempotent — checks for duplicate mpesaRef)
async function applyMpesaPaymentToInvoice(invoiceId: string, amount: number, mpesaRef: string, phone: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice || invoice.status !== "POSTED" || toN(invoice.balance) <= 0) return;

  // Guard: don't double-apply same M-Pesa receipt
  const dup = await prisma.payment.findFirst({ where: { mpesaRef } });
  if (dup) return;

  const apply = r2(Math.min(amount, toN(invoice.balance)));
  if (apply <= 0) return;

  const seq: { nextval: bigint }[] = await prisma.$queryRaw`SELECT nextval('payment_no_seq')`;
  const paymentNo = `PAY-${String(seq[0].nextval).padStart(6, "0")}`;

  await prisma.$transaction([
    prisma.payment.create({
      data: {
        paymentNo,
        invoiceId,
        customerId: invoice.customerId ?? undefined,
        method: "MPESA",
        amount: apply,
        mpesaRef,
        notes: `STK Push from ${phone}`,
        date: new Date(),
      },
    }),
    prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        paid: r2(toN(invoice.paid) + apply),
        balance: r2(toN(invoice.balance) - apply),
        paymentStatus: toN(invoice.balance) - apply <= 0.001 ? "PAID" : "PARTIAL",
      },
    }),
  ]);
}

// Manual confirmation: cashier enters M-Pesa receipt code after customer confirms on their phone
router.post("/confirm", async (req, res) => {
  const { checkoutRequestId, mpesaRef } = z.object({
    checkoutRequestId: z.string(),
    mpesaRef: z.string().min(1),
  }).parse(req.body);

  const tx = await prisma.mpesaTransaction.findUnique({ where: { checkoutRequestId } });
  if (!tx) { res.status(404).json({ error: "Transaction not found" }); return; }
  if (tx.status === "SUCCESS") { res.json({ message: "Already confirmed", mpesaRef: tx.mpesaRef }); return; }

  await prisma.mpesaTransaction.update({
    where: { checkoutRequestId },
    data: { status: "SUCCESS", mpesaRef, resultCode: 0, resultDesc: "Manual confirmation" },
  });

  if (tx.invoiceId) {
    await applyMpesaPaymentToInvoice(tx.invoiceId, toN(tx.amount), mpesaRef, tx.phone);
  }

  res.json({ status: "SUCCESS", mpesaRef });
});

export default router;
