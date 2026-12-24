import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import path from "path";
import { errorHandler } from "./middleware/errorHandler";
import routes from "./routes";

const app = express();
const PORT = parseInt(process.env.PORT || "3001");
const isProd = process.env.NODE_ENV === "production";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: isProd ? false : (process.env.CLIENT_URL || "http://localhost:5173") }));
app.use(express.json({ limit: "10mb" }));
if (!isProd) app.use(morgan("dev"));

app.use("/api", routes);

if (isProd) {
  const clientDist = path.join(__dirname, "../../client/dist");
  app.use(express.static(clientDist));
  app.get("*", (req, res) => {
    if (!req.path.startsWith("/api")) {
      res.sendFile(path.join(clientDist, "index.html"));
    }
  });
}

app.use(errorHandler);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`\n  Pharmacy POS server running on http://localhost:${PORT}\n`);
});
