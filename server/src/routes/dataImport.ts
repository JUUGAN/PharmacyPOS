import { Router } from "express";
import prisma from "../lib/prisma";

const router = Router();

// POST /import/items
router.post("/items", async (req, res) => {
  const { rows } = req.body as { rows: any[] };
  if (!Array.isArray(rows) || rows.length === 0) { res.status(400).json({ error: "No rows" }); return; }

  const [categories, uoms, taxGroups, uomGroups] = await Promise.all([
    prisma.itemCategory.findMany({ select: { id: true, code: true } }),
    prisma.unitOfMeasure.findMany({ select: { id: true, code: true } }),
    prisma.taxGroup.findMany({ select: { id: true, code: true } }),
    prisma.uomGroup.findMany({ select: { id: true, code: true } }),
  ]);
  const catMap = new Map(categories.map(c => [c.code.toLowerCase(), c.id]));
  const uomMap = new Map(uoms.map(u => [u.code.toLowerCase(), u.id]));
  const taxMap = new Map(taxGroups.map(t => [t.code.toLowerCase(), t.id]));
  const grpMap = new Map(uomGroups.map(g => [g.code.toLowerCase(), g.id]));

  const results: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    try {
      if (!r.code?.trim()) throw new Error("Code is required");
      if (!r.name?.trim()) throw new Error("Name is required");
      const categoryId = catMap.get(r.categoryCode?.toLowerCase()) ?? null;
      if (!categoryId) throw new Error(`Category not found: ${r.categoryCode}`);
      const uomId = uomMap.get(r.uomCode?.toLowerCase()) ?? null;
      if (!uomId) throw new Error(`UOM not found: ${r.uomCode}`);
      const sellingPrice = parseFloat(r.sellingPrice);
      if (isNaN(sellingPrice)) throw new Error("Selling price must be a number");

      const data: any = {
        name: r.name.trim(),
        genericName: r.genericName?.trim() || null,
        categoryId,
        uomId,
        sellingPrice,
        wholesalePrice: r.wholesalePrice?.trim() ? parseFloat(r.wholesalePrice) : null,
        insurancePrice: r.insurancePrice?.trim() ? parseFloat(r.insurancePrice) : null,
        taxGroupId: r.taxGroupCode?.trim() ? (taxMap.get(r.taxGroupCode.toLowerCase()) ?? null) : null,
        uomGroupId: r.uomGroupCode?.trim() ? (grpMap.get(r.uomGroupCode.toLowerCase()) ?? null) : null,
        barcode: r.barcode?.trim() || null,
        requirePrescription: r.requirePrescription?.toLowerCase?.() === "true" || r.requirePrescription === true,
        reorderLevel: r.reorderLevel?.trim() ? parseFloat(r.reorderLevel) : null,
      };

      const existing = await prisma.item.findUnique({ where: { code: r.code.trim() } });
      if (existing) {
        await prisma.item.update({ where: { code: r.code.trim() }, data });
        results.push({ row: i + 1, code: r.code, status: "updated" });
      } else {
        await prisma.item.create({ data: { code: r.code.trim(), ...data } });
        results.push({ row: i + 1, code: r.code, status: "created" });
      }
    } catch (err: any) {
      results.push({ row: i + 1, code: r.code ?? "?", status: "error", error: err.message });
    }
  }
  res.json({ results });
});

// POST /import/business-partners
router.post("/business-partners", async (req, res) => {
  const { rows } = req.body as { rows: any[] };
  if (!Array.isArray(rows) || rows.length === 0) { res.status(400).json({ error: "No rows" }); return; }

  const results: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    try {
      if (!r.code?.trim()) throw new Error("Code is required");
      if (!r.name?.trim()) throw new Error("Name is required");
      const type = r.type?.toUpperCase?.().trim();
      if (!["CUSTOMER", "SUPPLIER", "INSURANCE"].includes(type)) throw new Error(`Invalid type: ${r.type}`);

      const data: any = {
        name: r.name.trim(),
        type,
        phone: r.phone?.trim() || null,
        email: r.email?.trim() || null,
        address: r.address?.trim() || null,
        creditLimit: r.creditLimit?.trim() ? parseFloat(r.creditLimit) : null,
        taxPin: r.taxPin?.trim() || null,
        contactPerson: r.contactPerson?.trim() || null,
      };

      const existing = await prisma.businessPartner.findUnique({ where: { code: r.code.trim() } });
      if (existing) {
        await prisma.businessPartner.update({ where: { code: r.code.trim() }, data });
        results.push({ row: i + 1, code: r.code, status: "updated" });
      } else {
        await prisma.businessPartner.create({ data: { code: r.code.trim(), ...data } });
        results.push({ row: i + 1, code: r.code, status: "created" });
      }
    } catch (err: any) {
      results.push({ row: i + 1, code: r.code ?? "?", status: "error", error: err.message });
    }
  }
  res.json({ results });
});

// POST /import/uom-groups (CSV with group lines)
router.post("/uom-groups", async (req, res) => {
  const { rows } = req.body as { rows: any[] };
  if (!Array.isArray(rows) || rows.length === 0) { res.status(400).json({ error: "No rows" }); return; }

  const uoms = await prisma.unitOfMeasure.findMany({ select: { id: true, code: true } });
  const uomMap = new Map(uoms.map(u => [u.code.toLowerCase(), u.id]));

  // Group rows by groupCode
  const groupedMap = new Map<string, { name: string; lines: { uomCode: string; factor: number }[] }>();
  for (const r of rows) {
    if (!r.groupCode?.trim()) continue;
    const key = r.groupCode.trim();
    if (!groupedMap.has(key)) groupedMap.set(key, { name: r.groupName?.trim() || key, lines: [] });
    if (r.altUomCode?.trim() && r.factor) {
      groupedMap.get(key)!.lines.push({ uomCode: r.altUomCode.trim(), factor: parseFloat(r.factor) });
    }
  }

  const results: any[] = [];
  let rowIdx = 1;
  for (const [code, { name, lines }] of groupedMap) {
    try {
      // base UOM = the line with factor=1 (or first line)
      const baseLine = lines.find(l => l.factor === 1) ?? lines[0];
      if (!baseLine) throw new Error("No lines found");
      const baseUomId = uomMap.get(baseLine.uomCode.toLowerCase());
      if (!baseUomId) {
        // Auto-create missing UoM
        const newUom = await prisma.unitOfMeasure.create({ data: { code: baseLine.uomCode, name: baseLine.uomCode } });
        uomMap.set(baseLine.uomCode.toLowerCase(), newUom.id);
      }
      const resolvedBaseId = uomMap.get(baseLine.uomCode.toLowerCase())!;

      const group = await prisma.uomGroup.upsert({
        where: { code },
        create: { code, name, baseUomId: resolvedBaseId },
        update: { name },
      });

      for (const line of lines) {
        let uomId = uomMap.get(line.uomCode.toLowerCase());
        if (!uomId) {
          const newUom = await prisma.unitOfMeasure.create({ data: { code: line.uomCode, name: line.uomCode } });
          uomMap.set(line.uomCode.toLowerCase(), newUom.id);
          uomId = newUom.id;
        }
        await prisma.uomGroupLine.upsert({
          where: { uomGroupId_uomId: { uomGroupId: group.id, uomId } },
          create: { uomGroupId: group.id, uomId, factor: line.factor },
          update: { factor: line.factor },
        });
      }
      results.push({ row: rowIdx++, code, status: "upserted" });
    } catch (err: any) {
      results.push({ row: rowIdx++, code, status: "error", error: err.message });
    }
  }
  res.json({ results });
});

export default router;
