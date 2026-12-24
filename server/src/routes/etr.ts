import { Router } from "express";
import prisma from "../lib/prisma";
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
        data: { status: "SUCCESS", controlNo: result.controlNo, qrCode: result.qrCode },
      });
    }
  } catch (err: any) {
    submission = await prisma.etrSubmission.update({
      where: { invoiceId: invoice.id },
      data: { status: "FAILED", errorMsg: err.message },
    });
  }

  res.json(submission);
});

router.get("/status/:invoiceId", async (req, res) => {
  const submission = await prisma.etrSubmission.findUnique({ where: { invoiceId: req.params.invoiceId } });
  res.json(submission ?? { status: "NOT_SUBMITTED" });
});

export default router;
