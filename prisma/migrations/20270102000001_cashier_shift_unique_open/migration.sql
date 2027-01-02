-- Prevent two concurrent open shifts on the same till.
-- A unique partial index is the only race-free guard — application-level checks
-- are subject to TOCTOU between the SELECT and the INSERT.
CREATE UNIQUE INDEX "CashierShift_tillId_open_key"
  ON "CashierShift" ("tillId")
  WHERE (status = 'OPEN' AND "tillId" IS NOT NULL);

-- Same protection for till-less (legacy) shifts: one open per branch.
CREATE UNIQUE INDEX "CashierShift_branchId_noTill_open_key"
  ON "CashierShift" ("branchId")
  WHERE (status = 'OPEN' AND "tillId" IS NULL);
