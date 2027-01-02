import dotenv from "dotenv";
import path from "path";
import fs from "fs";
// Load .env from project root regardless of where the server is started from
dotenv.config({ path: path.join(__dirname, "..", "..", ".env") });
import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { errorHandler } from "./middleware/errorHandler";
import routes from "./routes";
import prisma from "./lib/prisma";
import { submitToTIMS } from "./services/etr.service";

const app = express();
const PORT = parseInt(process.env.PORT || "3001");
const isProd = process.env.NODE_ENV === "production";

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "https://etims-sbx.kra.go.ke", "https://etims-api.kra.go.ke"],
    },
  },
}));
const DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];
app.use(cors({
  origin: isProd ? false : (origin, cb) => cb(null, !origin || DEV_ORIGINS.includes(origin)),
}));
app.use(express.json({ limit: "10mb" }));
if (!isProd) app.use(morgan("dev"));

app.use("/api", routes);

// Serve the React build whenever it exists (production) or when explicitly built in dev.
// In development without a build, open http://localhost:5173 (Vite) instead.
const clientDist = path.join(__dirname, "../../client/dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
} else if (!isProd) {
  app.get("/", (_req, res) => {
    res.send(
      '<html><body style="font-family:sans-serif;padding:2rem">' +
      "<h2>MediFlow API is running</h2>" +
      "<p>Frontend not built yet. Run <code>npm run build</code> inside <strong>client/</strong>, " +
      'or open <a href="http://localhost:5173">http://localhost:5173</a> for the Vite dev server.</p>' +
      '<p>API: <a href="/api/health">/api/health</a></p>' +
      "</body></html>"
    );
  });
}

app.use(errorHandler);

// Background eTIMS outbox processor — retries PENDING/FAILED submissions every 5 minutes
setInterval(async () => {
  try {
    const pending = await prisma.etrSubmission.findMany({
      where: { status: { in: ["PENDING", "FAILED"] }, controlNo: null, retryCount: { lt: 10 } },
      include: { invoice: { include: { items: { include: { item: true } } } } },
      take: 20,
      orderBy: { retryCount: "asc" },
    });
    for (const sub of pending) {
      try {
        const result = await submitToTIMS(sub.invoice as any);
        if (result) {
          await prisma.etrSubmission.update({
            where: { invoiceId: sub.invoiceId },
            data: { status: "SUCCESS", controlNo: result.controlNo, qrCode: result.qrCode, retryCount: { increment: 1 }, lastAttemptAt: new Date() },
          });
        }
      } catch (err: any) {
        await prisma.etrSubmission.update({
          where: { invoiceId: sub.invoiceId },
          data: { status: "FAILED", errorMsg: err.message, retryCount: { increment: 1 }, lastAttemptAt: new Date() },
        });
      }
    }
  } catch (err: any) {
    console.warn("[ETR] Background retry error:", err.message);
  }
}, 5 * 60 * 1000);

app.listen(PORT, "0.0.0.0", () => {
  // Refuse to run without a secure JWT secret
  const secret = process.env.JWT_SECRET ?? "";
  if (secret.length < 16) {
    console.error("\n  FATAL: JWT_SECRET missing or too short in .env (minimum 16 characters).\n  Tokens signed with the default secret are not secure. Exiting.\n");
    process.exit(1);
  }
  console.log(`\n  Pharmacy POS server running on http://localhost:${PORT}\n`);
  void initSequences();
});

async function initSequences() {
  try {
    await Promise.all([
      prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS invoice_no_seq`,
      prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS payment_no_seq`,
      prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS credit_note_seq`,
      prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS ap_credit_note_seq`,
      prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS transfer_no_seq`,
      prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS patient_code_seq`,
      prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS rx_no_seq`,
    ]);
    const [lastInv, lastPay, lastCM, lastAP] = await Promise.all([
      prisma.invoice.findFirst({ where: { invoiceNo: { startsWith: "INV-" } }, orderBy: { createdAt: "desc" }, select: { invoiceNo: true } }),
      prisma.payment.findFirst({ orderBy: { createdAt: "desc" }, select: { paymentNo: true } }),
      prisma.invoice.findFirst({ where: { invoiceNo: { startsWith: "CM-" } }, orderBy: { createdAt: "desc" }, select: { invoiceNo: true } }),
      prisma.supplierInvoice.findFirst({ where: { invoiceNo: { startsWith: "APCM-" } }, orderBy: { createdAt: "desc" }, select: { invoiceNo: true } }),
    ]);
    const invNum  = lastInv  ? parseInt(lastInv.invoiceNo.replace(/\D/g, ""))  || 0 : 0;
    const payNum  = lastPay  ? parseInt(lastPay.paymentNo.replace(/\D/g, ""))  || 0 : 0;
    const cmNum   = lastCM   ? parseInt(lastCM.invoiceNo.replace(/\D/g, ""))   || 0 : 0;
    const apCmNum = lastAP   ? parseInt(lastAP.invoiceNo.replace(/\D/g, ""))   || 0 : 0;
    if (invNum  > 0) await prisma.$executeRaw`SELECT setval('invoice_no_seq',       ${invNum})`;
    if (payNum  > 0) await prisma.$executeRaw`SELECT setval('payment_no_seq',       ${payNum})`;
    if (cmNum   > 0) await prisma.$executeRaw`SELECT setval('credit_note_seq',      ${cmNum})`;
    if (apCmNum > 0) await prisma.$executeRaw`SELECT setval('ap_credit_note_seq',   ${apCmNum})`;
  } catch (err) {
    console.warn("  Warning: Could not initialise number sequences:", (err as Error).message);
  }
}
