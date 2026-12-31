import dotenv from "dotenv";
import path from "path";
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

const app = express();
const PORT = parseInt(process.env.PORT || "3001");
const isProd = process.env.NODE_ENV === "production";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: isProd ? false : true }));
app.use(express.json({ limit: "10mb" }));
if (!isProd) app.use(morgan("dev"));

app.use("/api", routes);

if (isProd) {
  const clientDist = path.join(__dirname, "../../client/dist");
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use(errorHandler);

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
    await prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS invoice_no_seq`;
    await prisma.$executeRaw`CREATE SEQUENCE IF NOT EXISTS payment_no_seq`;
    const [lastInv, lastPay] = await Promise.all([
      prisma.invoice.findFirst({ orderBy: { createdAt: "desc" }, select: { invoiceNo: true } }),
      prisma.payment.findFirst({ orderBy: { createdAt: "desc" }, select: { paymentNo: true } }),
    ]);
    const invNum = lastInv ? parseInt(lastInv.invoiceNo.replace(/\D/g, "")) || 0 : 0;
    const payNum = lastPay ? parseInt(lastPay.paymentNo.replace(/\D/g, "")) || 0 : 0;
    if (invNum > 0) await prisma.$executeRaw`SELECT setval('invoice_no_seq', ${invNum})`;
    if (payNum > 0) await prisma.$executeRaw`SELECT setval('payment_no_seq', ${payNum})`;
  } catch (err) {
    console.warn("  Warning: Could not initialise number sequences:", (err as Error).message);
  }
}
