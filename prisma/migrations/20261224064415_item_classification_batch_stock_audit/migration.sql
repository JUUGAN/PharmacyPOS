-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Item" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "genericName" TEXT,
    "description" TEXT,
    "categoryId" TEXT NOT NULL,
    "groupId" TEXT,
    "uomGroupId" TEXT,
    "uomId" TEXT NOT NULL,
    "purchaseUomId" TEXT,
    "purchaseUomQty" REAL NOT NULL DEFAULT 1,
    "taxGroupId" TEXT,
    "barcode" TEXT,
    "sellingPrice" REAL NOT NULL DEFAULT 0,
    "wholesalePrice" REAL NOT NULL DEFAULT 0,
    "insurancePrice" REAL NOT NULL DEFAULT 0,
    "reorderLevel" REAL NOT NULL DEFAULT 0,
    "isControlled" BOOLEAN NOT NULL DEFAULT false,
    "requirePrescription" BOOLEAN NOT NULL DEFAULT false,
    "isInventoryItem" BOOLEAN NOT NULL DEFAULT true,
    "isSalesItem" BOOLEAN NOT NULL DEFAULT true,
    "isPurchaseItem" BOOLEAN NOT NULL DEFAULT true,
    "isBatchManaged" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Item_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ItemCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Item_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ItemGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Item_uomGroupId_fkey" FOREIGN KEY ("uomGroupId") REFERENCES "UomGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Item_uomId_fkey" FOREIGN KEY ("uomId") REFERENCES "UnitOfMeasure" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Item_purchaseUomId_fkey" FOREIGN KEY ("purchaseUomId") REFERENCES "UnitOfMeasure" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Item_taxGroupId_fkey" FOREIGN KEY ("taxGroupId") REFERENCES "TaxGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Item" ("barcode", "categoryId", "code", "createdAt", "description", "genericName", "groupId", "id", "insurancePrice", "isActive", "isControlled", "name", "notes", "purchaseUomId", "purchaseUomQty", "reorderLevel", "requirePrescription", "sellingPrice", "taxGroupId", "uomGroupId", "uomId", "updatedAt", "wholesalePrice") SELECT "barcode", "categoryId", "code", "createdAt", "description", "genericName", "groupId", "id", "insurancePrice", "isActive", "isControlled", "name", "notes", "purchaseUomId", "purchaseUomQty", "reorderLevel", "requirePrescription", "sellingPrice", "taxGroupId", "uomGroupId", "uomId", "updatedAt", "wholesalePrice" FROM "Item";
DROP TABLE "Item";
ALTER TABLE "new_Item" RENAME TO "Item";
CREATE UNIQUE INDEX "Item_code_key" ON "Item"("code");
CREATE TABLE "new_StockMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "userId" TEXT,
    "batchNo" TEXT,
    "quantity" REAL NOT NULL,
    "costPrice" REAL,
    "reference" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StockMovement_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StockMovement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_StockMovement" ("createdAt", "date", "id", "itemId", "notes", "quantity", "reference", "type", "warehouseId") SELECT "createdAt", "date", "id", "itemId", "notes", "quantity", "reference", "type", "warehouseId" FROM "StockMovement";
DROP TABLE "StockMovement";
ALTER TABLE "new_StockMovement" RENAME TO "StockMovement";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
