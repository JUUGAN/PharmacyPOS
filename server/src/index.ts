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
  console.log(`\n  Pharmacy POS server running on http://localhost:${PORT}\n`);
});
