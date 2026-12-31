import { Router } from "express";
import prisma from "../lib/prisma";
import { requireRole } from "../middleware/authenticate";
import { submitToTIMS } from "../services/etr.service";

const router = Router();

router.post("/submit/:invoiceId", async (req, res) => {
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: req.params.invoiceId },
    include: { items: { include: { item: true } } },
  });

  let submission = await prisma.etrSubmission.findUnique({ where: { invoiceId: invoice.id } });

  if (!submission) {
    submission = await prisma.etrSubmission.create({
      data: { invoiceId: invoice.id, status: "PENDING" },
    });
  }

  try {
    const result = await submitToTIMS(invoice as any);
    if (result) {
      submission = await prisma.etrSubmission.update({
        where: { invoiceId: invoice.id },
        data: {
          status: "SUCCESS",
          controlNo: result.controlNo,
          qrCode: result.qrCode,
          retryCount: { increment: 1 },
          lastAttemptAt: new Date(),
        },
      });
    }
  } catch (err: any) {
    submission = await prisma.etrSubmission.update({
      where: { invoiceId: invoice.id },
      data: {
        status: "FAILED",
        errorMsg: err.message,
        retryCount: { increment: 1 },
        lastAttemptAt: new Date(),
      },
    });
  }

  res.json(submission);
});

router.get("/status/:invoiceId", async (req, res) => {
  const submission = await prisma.etrSubmission.findUnique({ where: { invoiceId: req.params.invoiceId } });
  res.json(submission ?? { status: "NOT_SUBMITTED" });
});

// Pending count — for dashboard badge
router.get("/pending-count", async (_req, res) => {
  const count = await prisma.etrSubmission.count({
    where: { status: { in: ["PENDING", "FAILED"] }, controlNo: null },
  });
  res.json({ count });
});

// Retry all PENDING/FAILED outbox records (up to 10 attempts each). Requires MANAGER+.
router.post("/retry-pending", requireRole("MANAGER", "ADMIN"), async (req, res) => {
  const pending = await prisma.etrSubmission.findMany({
    where: {
      status: { in: ["PENDING", "FAILED"] },
      controlNo: null,
      retryCount: { lt: 10 },
    },
    include: { invoice: { include: { items: { include: { item: true } } } } },
    take: 50,
    orderBy: { retryCount: "asc" },
  });

  const results: { invoiceId: string; status: string; controlNo?: string; error?: string }[] = [];

  for (const sub of pending) {
    try {
      const result = await submitToTIMS(sub.invoice as any);
      if (result) {
        await prisma.etrSubmission.update({
          where: { invoiceId: sub.invoiceId },
          data: {
            status: "SUCCESS",
            controlNo: result.controlNo,
            qrCode: result.qrCode,
            retryCount: { increment: 1 },
            lastAttemptAt: new Date(),
          },
        });
        results.push({ invoiceId: sub.invoiceId, status: "SUCCESS", controlNo: result.controlNo });
      }
    } catch (err: any) {
      await prisma.etrSubmission.update({
        where: { invoiceId: sub.invoiceId },
        data: {
          status: "FAILED",
          errorMsg: err.message,
          retryCount: { increment: 1 },
          lastAttemptAt: new Date(),
        },
      });
      results.push({ invoiceId: sub.invoiceId, status: "FAILED", error: err.message });
    }
  }

  res.json({ processed: results.length, results });
});

export default router;
