-- CreateTable
CREATE TABLE "UomGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baseUomId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UomGroup_baseUomId_fkey" FOREIGN KEY ("baseUomId") REFERENCES "UnitOfMeasure" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UomGroupLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "uomGroupId" TEXT NOT NULL,
    "uomId" TEXT NOT NULL,
    "factor" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UomGroupLine_uomGroupId_fkey" FOREIGN KEY ("uomGroupId") REFERENCES "UomGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UomGroupLine_uomId_fkey" FOREIGN KEY ("uomId") REFERENCES "UnitOfMeasure" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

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
INSERT INTO "new_Item" ("barcode", "categoryId", "code", "createdAt", "description", "genericName", "groupId", "id", "insurancePrice", "isActive", "isControlled", "name", "notes", "purchaseUomId", "purchaseUomQty", "reorderLevel", "requirePrescription", "sellingPrice", "taxGroupId", "uomId", "updatedAt", "wholesalePrice") SELECT "barcode", "categoryId", "code", "createdAt", "description", "genericName", "groupId", "id", "insurancePrice", "isActive", "isControlled", "name", "notes", "purchaseUomId", "purchaseUomQty", "reorderLevel", "requirePrescription", "sellingPrice", "taxGroupId", "uomId", "updatedAt", "wholesalePrice" FROM "Item";
DROP TABLE "Item";
ALTER TABLE "new_Item" RENAME TO "Item";
CREATE UNIQUE INDEX "Item_code_key" ON "Item"("code");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "UomGroup_code_key" ON "UomGroup"("code");

-- CreateIndex
CREATE UNIQUE INDEX "UomGroupLine_uomGroupId_uomId_key" ON "UomGroupLine"("uomGroupId", "uomId");
