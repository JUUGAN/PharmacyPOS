import { Router } from "express";
import { requireRole } from "../middleware/authenticate";
import { syncItemsFromSap, syncCustomersFromSap, postInvoiceToSap, postGrnToSap, isSapConfigured } from "../services/sap.service";

const router = Router();

/** GET /api/sap/status — connection status and feature flag */
router.get("/status", requireRole("MANAGER", "ADMIN"), (_req, res) => {
  res.json({ configured: isSapConfigured(), message: isSapConfigured() ? "SAP B1 credentials found" : "Set SAP_B1_URL, SAP_B1_COMPANY, SAP_B1_USER, SAP_B1_PASSWORD in .env to enable" });
});

/** POST /api/sap/sync/items — pull items from SAP B1 into POS */
router.post("/sync/items", requireRole("ADMIN"), async (_req, res) => {
  try {
    const result = await syncItemsFromSap();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/** POST /api/sap/sync/customers — pull customers from SAP B1 into POS */
router.post("/sync/customers", requireRole("ADMIN"), async (_req, res) => {
  try {
    const result = await syncCustomersFromSap();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/** POST /api/sap/invoice/:invoiceId — post a POS invoice to SAP B1 */
router.post("/invoice/:invoiceId", requireRole("MANAGER"), async (req, res) => {
  try {
    const result = await postInvoiceToSap(req.params.invoiceId as string);
    if (result.error) { res.status(422).json(result); return; }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/** POST /api/sap/grn/:grnId — post a GRN to SAP B1 */
router.post("/grn/:grnId", requireRole("MANAGER"), async (req, res) => {
  try {
    const result = await postGrnToSap(req.params.grnId as string);
    if (result.error) { res.status(422).json(result); return; }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
