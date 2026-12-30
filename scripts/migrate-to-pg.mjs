/**
 * Migrate all data from SQLite (data/pharmacy.db) to PostgreSQL.
 *
 * Requirements:
 *   - PostgreSQL installed and running
 *   - Database "pharmacy" created:  psql -U postgres -c "CREATE DATABASE pharmacy;"
 *   - Prisma schema pushed:          cd server && npx prisma db push
 *   - pg package:                   npm install --save-dev pg  (from project root)
 *   - DATABASE_URL set in .env or as an environment variable
 *
 * Usage (from project root):
 *   node scripts/migrate-to-pg.mjs
 */

import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Load .env manually (dotenv may not be installed at root level)
const envPath = join(__dirname, "..", ".env");
if (existsSync(envPath)) {
  const lines = readFileSync(envPath, "utf8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx > 0) {
        const key = trimmed.slice(0, eqIdx).trim();
        let value = trimmed.slice(eqIdx + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        if (!process.env[key]) process.env[key] = value;
      }
    }
  }
}

const { Pool } = require("pg");

const SQLITE_PATH = join(__dirname, "..", "data", "pharmacy.db");
const DB_URL = process.env.DATABASE_URL || "postgresql://postgres:PharmacyDB2024@localhost:5432/pharmacy";

// ── Boolean column names per table ───────────────────────────────────────────
const BOOL_FIELDS = {
  Branch:          ["isHQ", "isActive", "posPaymentsEnabled"],
  Warehouse:       ["isDefault", "isActive"],
  BusinessPartner: ["useMarkup", "isActive"],
  ItemCategory:    ["isActive"],
  ItemGroup:       ["isActive"],
  UnitOfMeasure:   ["isActive"],
  UomGroup:        ["isActive"],
  TaxGroup:        ["isActive"],
  Pricelist:       ["isDefault", "isActive"],
  Item:            ["isControlled", "requirePrescription", "isInventoryItem", "isSalesItem", "isPurchaseItem", "isBatchManaged", "isActive"],
  ItemSupplier:    ["isPreferred"],
  Account:         ["isActive"],
  User:            ["isActive"],
};

// ── Self-referencing FK columns (need two-pass insert) ───────────────────────
const SELF_REFS = {
  ItemCategory:    "parentId",
  Account:         "parentId",
  Invoice:         "baseInvoiceId",
  SupplierInvoice: "baseSIId",
};

// ── Migration order (parent tables before children) ──────────────────────────
const TABLE_ORDER = [
  "Setting", "TaxGroup", "UnitOfMeasure", "UomGroup", "UomGroupLine",
  "Branch", "Warehouse", "BusinessPartner", "Pricelist",
  "ItemCategory", "ItemGroup", "Item", "PricelistEntry", "ItemSupplier", "UomConversion",
  "User", "Account", "JournalEntry", "JournalLine",
  "StockBatch",
  "Quotation", "QuotationLine",
  "PurchaseOrder", "PurchaseOrderItem",
  "GoodsReceivedNote", "GRNItem",
  "SupplierInvoice", "SupplierInvoiceItem",
  "Invoice", "InvoiceItem", "Payment", "EtrSubmission",
  "StockMovement", "StockAdjustment", "StockAdjustmentItem",
  "StockCount", "StockCountItem",
  "CashierShift", "CashierEntry",
  "MpesaTransaction", "Asset",
];

// ── Helpers ───────────────────────────────────────────────────────────────────

// Cache of column types per table: tableName -> { colName -> "DATETIME" | "INTEGER" | ... }
const colTypeCache = {};

function getColTypes(sqlite, tableName) {
  if (colTypeCache[tableName]) return colTypeCache[tableName];
  const info = sqlite.prepare(`PRAGMA table_info("${tableName}")`).all();
  const map = {};
  for (const col of info) map[col.name] = (col.type || "").toUpperCase();
  colTypeCache[tableName] = map;
  return map;
}

function convertValue(colType, bools, key, v) {
  if (v === null || v === undefined) return null;
  if (bools.includes(key)) return Boolean(v);
  if (colType === "DATETIME" || colType === "TIMESTAMP" || colType === "TIMESTAMPTZ") {
    // SQLite stores dates as Unix ms integers or ISO strings
    if (typeof v === "number") return new Date(v);
    if (typeof v === "string") return new Date(v);
  }
  return v;
}

function convertRow(sqlite, tableName, row) {
  const bools = BOOL_FIELDS[tableName] || [];
  const selfRef = SELF_REFS[tableName];
  const colTypes = getColTypes(sqlite, tableName);
  const result = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === selfRef) {
      result[k] = null;
      result["__selfRef__"] = v;
    } else {
      result[k] = convertValue(colTypes[k] || "", bools, k, v);
    }
  }
  return result;
}

async function insertRows(client, sqlite, tableName, rows) {
  if (!rows.length) return 0;
  let inserted = 0;
  const selfRefCol = SELF_REFS[tableName];

  for (const rawRow of rows) {
    const row = convertRow(sqlite, tableName, rawRow);
    const originalSelfRef = row["__selfRef__"];
    delete row["__selfRef__"];

    const keys = Object.keys(row);
    const cols = keys.map(k => `"${k}"`).join(", ");
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(", ");
    const values = keys.map(k => row[k]);

    try {
      await client.query(
        `INSERT INTO "${tableName}" (${cols}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
        values
      );
      inserted++;

      // Second pass: update self-referencing FK
      if (selfRefCol && originalSelfRef !== null && originalSelfRef !== undefined) {
        await client.query(
          `UPDATE "${tableName}" SET "${selfRefCol}" = $1 WHERE "id" = $2`,
          [originalSelfRef, row.id]
        );
      }
    } catch (err) {
      console.error(`  Error inserting into ${tableName}:`, err.message);
      console.error(`  Row:`, JSON.stringify(rawRow).slice(0, 200));
    }
  }
  return inserted;
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  if (!existsSync(SQLITE_PATH)) {
    console.error(`SQLite database not found at: ${SQLITE_PATH}`);
    process.exit(1);
  }

  console.log("Opening SQLite:", SQLITE_PATH);
  const sqlite = new DatabaseSync(SQLITE_PATH);

  console.log("Connecting to PostgreSQL:", DB_URL.replace(/:([^:@]+)@/, ":***@"));
  const pool = new Pool({ connectionString: DB_URL });
  const client = await pool.connect();

  try {
    // Verify PostgreSQL tables exist (prisma db push must have been run)
    const tableCheck = await client.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'User'`
    );
    if (!tableCheck.rows.length) {
      console.error('\nTables not found in PostgreSQL. Run: cd server && npx prisma db push');
      process.exit(1);
    }

    console.log("\nStarting migration...\n");
    const summary = {};

    for (const tableName of TABLE_ORDER) {
      let rows;
      try {
        rows = sqlite.prepare(`SELECT * FROM "${tableName}"`).all();
      } catch {
        console.log(`  ${tableName}: (table not found in SQLite — skipping)`);
        continue;
      }

      if (!rows.length) {
        console.log(`  ${tableName}: 0 rows (skipping)`);
        summary[tableName] = 0;
        continue;
      }

      const count = await insertRows(client, sqlite, tableName, rows);
      console.log(`  ${tableName}: ${count}/${rows.length} rows migrated`);
      summary[tableName] = count;
    }

    console.log("\n── Migration complete ──");
    const total = Object.values(summary).reduce((a, b) => a + b, 0);
    console.log(`Total rows migrated: ${total}`);
  } finally {
    client.release();
    await pool.end();
    sqlite.close();
  }
}

main().catch(err => {
  console.error("Migration failed:", err);
  process.exit(1);
});
