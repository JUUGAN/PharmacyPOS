import prisma from "./lib/prisma";
import bcrypt from "bcryptjs";

async function main() {
  console.log("Seeding database...");

  await prisma.setting.upsert({ where: { key: "pharmacy_name" }, create: { key: "pharmacy_name", value: "My Pharmacy" }, update: {} });
  await prisma.setting.upsert({ where: { key: "currency" }, create: { key: "currency", value: "KES" }, update: {} });
  await prisma.setting.upsert({ where: { key: "vat_rate" }, create: { key: "vat_rate", value: "16" }, update: {} });

  const vatGroup = await prisma.taxGroup.upsert({ where: { code: "VAT16" }, create: { code: "VAT16", name: "VAT 16%", rate: 16 }, update: {} });
  await prisma.taxGroup.upsert({ where: { code: "EXEMPT" }, create: { code: "EXEMPT", name: "VAT Exempt", rate: 0 }, update: {} });
  await prisma.taxGroup.upsert({ where: { code: "ZERO" }, create: { code: "ZERO", name: "Zero-Rated", rate: 0 }, update: {} });

  const pcs = await prisma.unitOfMeasure.upsert({ where: { code: "PCS" }, create: { code: "PCS", name: "Pieces" }, update: {} });
  await prisma.unitOfMeasure.upsert({ where: { code: "BX" }, create: { code: "BX", name: "Box" }, update: {} });
  await prisma.unitOfMeasure.upsert({ where: { code: "BTL" }, create: { code: "BTL", name: "Bottle" }, update: {} });
  await prisma.unitOfMeasure.upsert({ where: { code: "PKT" }, create: { code: "PKT", name: "Packet" }, update: {} });
  await prisma.unitOfMeasure.upsert({ where: { code: "VIAL" }, create: { code: "VIAL", name: "Vial" }, update: {} });
  await prisma.unitOfMeasure.upsert({ where: { code: "TUBE" }, create: { code: "TUBE", name: "Tube" }, update: {} });
  await prisma.unitOfMeasure.upsert({ where: { code: "STRIP" }, create: { code: "STRIP", name: "Strip" }, update: {} });
  await prisma.unitOfMeasure.upsert({ where: { code: "SACH" }, create: { code: "SACH", name: "Sachet" }, update: {} });

  const pharma = await prisma.itemCategory.upsert({ where: { code: "PHARMA" }, create: { code: "PHARMA", name: "Pharmaceutical", sector: "Pharmaceutical" }, update: {} });
  const analgesics = await prisma.itemCategory.upsert({ where: { code: "ANALG" }, create: { code: "ANALG", name: "Analgesics & Antipyretics", sector: "Pharmaceutical", parentId: pharma.id }, update: {} });
  const antibiotics = await prisma.itemCategory.upsert({ where: { code: "ANTIBX" }, create: { code: "ANTIBX", name: "Antibiotics", sector: "Pharmaceutical", parentId: pharma.id }, update: {} });
  const antimalaria = await prisma.itemCategory.upsert({ where: { code: "ANTIMAL" }, create: { code: "ANTIMAL", name: "Antimalarials", sector: "Pharmaceutical", parentId: pharma.id }, update: {} });
  await prisma.itemCategory.upsert({ where: { code: "ANTIFUNG" }, create: { code: "ANTIFUNG", name: "Antifungals", sector: "Pharmaceutical", parentId: pharma.id }, update: {} });
  await prisma.itemCategory.upsert({ where: { code: "ANTIVIR" }, create: { code: "ANTIVIR", name: "Antivirals", sector: "Pharmaceutical", parentId: pharma.id }, update: {} });
  await prisma.itemCategory.upsert({ where: { code: "GASTRO" }, create: { code: "GASTRO", name: "Gastrointestinal", sector: "Pharmaceutical", parentId: pharma.id }, update: {} });
  await prisma.itemCategory.upsert({ where: { code: "CARDIO" }, create: { code: "CARDIO", name: "Cardiovascular", sector: "Pharmaceutical", parentId: pharma.id }, update: {} });
  await prisma.itemCategory.upsert({ where: { code: "ARV" }, create: { code: "ARV", name: "Antiretrovirals", sector: "Pharmaceutical", parentId: pharma.id }, update: {} });
  await prisma.itemCategory.upsert({ where: { code: "MEDDEV" }, create: { code: "MEDDEV", name: "Medical Devices", sector: "Medical Devices" }, update: {} });
  await prisma.itemCategory.upsert({ where: { code: "COSMET" }, create: { code: "COSMET", name: "Cosmetics & Personal Care", sector: "Cosmetics" }, update: {} });

  await prisma.item.upsert({ where: { code: "PANADOL500" }, create: { code: "PANADOL500", name: "Panadol 500mg Tabs", genericName: "Paracetamol 500mg", categoryId: analgesics.id, uomId: pcs.id, sellingPrice: 5, taxGroupId: vatGroup.id, barcode: "5000133301" }, update: {} });
  await prisma.item.upsert({ where: { code: "AMOX500" }, create: { code: "AMOX500", name: "Amoxicillin 500mg Caps", genericName: "Amoxicillin 500mg", categoryId: antibiotics.id, uomId: pcs.id, sellingPrice: 20, requirePrescription: true, taxGroupId: vatGroup.id }, update: {} });
  await prisma.item.upsert({ where: { code: "COARTEM" }, create: { code: "COARTEM", name: "Coartem 24s", genericName: "Artemether/Lumefantrine", categoryId: antimalaria.id, uomId: pcs.id, sellingPrice: 350, requirePrescription: true, taxGroupId: vatGroup.id }, update: {} });

  const branch = await prisma.branch.upsert({ where: { code: "HQ" }, create: { code: "HQ", name: "Main Branch", isHQ: true, county: "Nairobi" }, update: {} });
  await prisma.warehouse.upsert({ where: { code: "WH-HQ" }, create: { code: "WH-HQ", name: "Main Store", branchId: branch.id, isDefault: true }, update: {} });

  await prisma.businessPartner.upsert({ where: { code: "WALKIN" }, create: { code: "WALKIN", name: "Walk-In Customer", type: "CUSTOMER" }, update: {} });
  await prisma.businessPartner.upsert({ where: { code: "NHIF" }, create: { code: "NHIF", name: "National Hospital Insurance Fund (NHIF)", type: "INSURANCE" }, update: {} });
  await prisma.businessPartner.upsert({ where: { code: "SHA" }, create: { code: "SHA", name: "Social Health Authority (SHA)", type: "INSURANCE" }, update: {} });

  const assets = await prisma.account.upsert({ where: { code: "1000" }, create: { code: "1000", name: "Assets", type: "ASSET" }, update: {} });
  await prisma.account.upsert({ where: { code: "1100" }, create: { code: "1100", name: "Cash & Bank", type: "ASSET", parentId: assets.id }, update: {} });
  await prisma.account.upsert({ where: { code: "1110" }, create: { code: "1110", name: "Cash on Hand", type: "ASSET", parentId: assets.id }, update: {} });
  await prisma.account.upsert({ where: { code: "1120" }, create: { code: "1120", name: "M-Pesa Float", type: "ASSET", parentId: assets.id }, update: {} });
  await prisma.account.upsert({ where: { code: "1130" }, create: { code: "1130", name: "Bank Account", type: "ASSET", parentId: assets.id }, update: {} });
  await prisma.account.upsert({ where: { code: "1200" }, create: { code: "1200", name: "Accounts Receivable", type: "ASSET", parentId: assets.id }, update: {} });
  await prisma.account.upsert({ where: { code: "1300" }, create: { code: "1300", name: "Inventory", type: "ASSET", parentId: assets.id }, update: {} });

  const liabilities = await prisma.account.upsert({ where: { code: "2000" }, create: { code: "2000", name: "Liabilities", type: "LIABILITY" }, update: {} });
  await prisma.account.upsert({ where: { code: "2100" }, create: { code: "2100", name: "Accounts Payable", type: "LIABILITY", parentId: liabilities.id }, update: {} });
  await prisma.account.upsert({ where: { code: "2200" }, create: { code: "2200", name: "VAT Payable", type: "LIABILITY", parentId: liabilities.id }, update: {} });

  const equity = await prisma.account.upsert({ where: { code: "3000" }, create: { code: "3000", name: "Equity", type: "EQUITY" }, update: {} });
  await prisma.account.upsert({ where: { code: "3100" }, create: { code: "3100", name: "Owner's Capital", type: "EQUITY", parentId: equity.id }, update: {} });

  const revenue = await prisma.account.upsert({ where: { code: "4000" }, create: { code: "4000", name: "Revenue", type: "REVENUE" }, update: {} });
  await prisma.account.upsert({ where: { code: "4100" }, create: { code: "4100", name: "Drug Sales", type: "REVENUE", parentId: revenue.id }, update: {} });
  await prisma.account.upsert({ where: { code: "4200" }, create: { code: "4200", name: "Device Sales", type: "REVENUE", parentId: revenue.id }, update: {} });

  const cogs = await prisma.account.upsert({ where: { code: "5000" }, create: { code: "5000", name: "Cost of Goods Sold", type: "EXPENSE" }, update: {} });
  await prisma.account.upsert({ where: { code: "5100" }, create: { code: "5100", name: "Cost of Drugs Sold", type: "EXPENSE", parentId: cogs.id }, update: {} });
  const opex = await prisma.account.upsert({ where: { code: "6000" }, create: { code: "6000", name: "Operating Expenses", type: "EXPENSE" }, update: {} });
  await prisma.account.upsert({ where: { code: "6100" }, create: { code: "6100", name: "Rent", type: "EXPENSE", parentId: opex.id }, update: {} });
  await prisma.account.upsert({ where: { code: "6200" }, create: { code: "6200", name: "Salaries", type: "EXPENSE", parentId: opex.id }, update: {} });

  // Default pricelists
  await prisma.pricelist.upsert({ where: { code: "RETAIL" }, create: { code: "RETAIL", name: "Retail Price", description: "Standard walk-in customer prices", isDefault: true, currency: "KES" }, update: {} });
  await prisma.pricelist.upsert({ where: { code: "WHOLESALE" }, create: { code: "WHOLESALE", name: "Wholesale Price", description: "Bulk / wholesale buyer prices", currency: "KES" }, update: {} });
  await prisma.pricelist.upsert({ where: { code: "INSURANCE" }, create: { code: "INSURANCE", name: "Insurance Price", description: "NHIF / SHA reimbursement rates", currency: "KES" }, update: {} });
  await prisma.pricelist.upsert({ where: { code: "STAFF" }, create: { code: "STAFF", name: "Staff Price", description: "Employee discount prices", currency: "KES" }, update: {} });

  // Global UoM conversions
  const bx = await prisma.unitOfMeasure.upsert({ where: { code: "BX" }, create: { code: "BX", name: "Box" }, update: {} });
  const ctn = await prisma.unitOfMeasure.upsert({ where: { code: "CTN" }, create: { code: "CTN", name: "Carton" }, update: {} });
  const strip = await prisma.unitOfMeasure.upsert({ where: { code: "STRIP" }, create: { code: "STRIP", name: "Strip" }, update: {} });
  // 1 Strip = 10 PCS, 1 Box = 10 Strips, 1 Carton = 12 Boxes
  try { await prisma.uomConversion.create({ data: { fromUomId: strip.id, toUomId: pcs.id, factor: 10 } }); } catch {}
  try { await prisma.uomConversion.create({ data: { fromUomId: bx.id, toUomId: strip.id, factor: 10 } }); } catch {}
  try { await prisma.uomConversion.create({ data: { fromUomId: ctn.id, toUomId: bx.id, factor: 12 } }); } catch {}

  const hashedPw = await bcrypt.hash("admin123", 10);
  await prisma.user.upsert({ where: { username: "admin" }, create: { username: "admin", name: "Administrator", password: hashedPw, role: "ADMIN", branchId: branch.id }, update: { password: hashedPw } });

  console.log("Done seeding.");
}

main().catch(console.error).finally(() => prisma.$disconnect());
