import prisma from "./lib/prisma";

// Auto-generate a unique code from a name
function makeCode(name: string, used: Set<string>): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, " ").trim().split(/\s+/).filter(Boolean);
  for (let len = 4; len >= 2; len--) {
    const code = words.map(w => w.slice(0, len).toUpperCase()).join("").slice(0, 20);
    if (!used.has(code)) { used.add(code); return code; }
  }
  let n = 1;
  while (true) {
    const base = words.map(w => w.slice(0, 3).toUpperCase()).join("").slice(0, 17);
    const code = `${base}${n}`;
    if (!used.has(code)) { used.add(code); return code; }
    n++;
  }
}

// rows: [sector, category, subCategory]  — subCategory "N/A" means no sub
const ROWS: [string, string, string][] = [
  // Cosmetics & Personal Care
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","Accessories"],
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","Baby Care"],
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","Body Care"],
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","Colour Cosmetics"],
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","Feminine Hygiene"],
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","General Cosmetic"],
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","Hair Care"],
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","Oral Hygiene"],
  ["Cosmetics & Personal Care","Cosmetics & Personal Care","Skin Care"],
  // Laboratory & Diagnostics
  ["Laboratory & Diagnostics","Laboratory & Diagnostics","Diagnostic Strips"],
  ["Laboratory & Diagnostics","Laboratory & Diagnostics","General Lab"],
  ["Laboratory & Diagnostics","Laboratory & Diagnostics","Lab Consumables"],
  ["Laboratory & Diagnostics","Laboratory & Diagnostics","Reagents & Chemicals"],
  // Medical Devices & Equipment
  ["Medical Devices & Equipment","Medical Devices & Equipment","Blood Glucose Monitoring"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Condoms / Contraceptive Devices"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Consumables & Disposables"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Diagnostic Kits & Strips"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Disinfectants & Sterilants"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","General Medical Device"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Infusion / IV Therapy"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Medical Equipment"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Orthopedic Supports"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Spacer / Respiratory Device"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Surgical / Antiseptic"],
  ["Medical Devices & Equipment","Medical Devices & Equipment","Wound Care & Dressings"],
  // Non-Medical
  ["Non-Medical","It","N/A"],
  ["Non-Medical","M/V","N/A"],
  ["Non-Medical","Newspaper","N/A"],
  ["Non-Medical","Other","N/A"],
  ["Non-Medical","Packaging","N/A"],
  ["Non-Medical","Soft Drink","N/A"],
  ["Non-Medical","Stationery","N/A"],
  ["Non-Medical","Water","N/A"],
  // Pharmaceutical — Anti-Infectives
  ["Pharmaceutical","Anti-Infectives - Antibiotics","Antibiotics - Aminoglycosides"],
  ["Pharmaceutical","Anti-Infectives - Antibiotics","Antibiotics - Cephalosporins"],
  ["Pharmaceutical","Anti-Infectives - Antibiotics","Antibiotics - Fluoroquinolones"],
  ["Pharmaceutical","Anti-Infectives - Antibiotics","Antibiotics - Macrolides"],
  ["Pharmaceutical","Anti-Infectives - Antibiotics","Antibiotics - Other"],
  ["Pharmaceutical","Anti-Infectives - Antibiotics","Antibiotics - Penicillins"],
  ["Pharmaceutical","Anti-Infectives - Antibiotics","Antibiotics - Sulfonamides"],
  ["Pharmaceutical","Anti-Infectives - Antibiotics","Antibiotics - Tetracyclines"],
  ["Pharmaceutical","Anti-Infectives - Antifungals","Antifungals"],
  ["Pharmaceutical","Anti-Infectives - Antiparasitic","Antihelminthics"],
  ["Pharmaceutical","Anti-Infectives - Antiparasitic","Antimalarials"],
  ["Pharmaceutical","Anti-Infectives - Antiparasitic","Antiprotozoals"],
  ["Pharmaceutical","Anti-Infectives - Antivirals","Antiretrovirals (HIV)"],
  ["Pharmaceutical","Anti-Infectives - Antivirals","Antivirals - Hepatitis"],
  ["Pharmaceutical","Anti-Infectives - Antivirals","Antivirals - Herpes / Other"],
  // Pharmaceutical — Blood & Haematology
  ["Pharmaceutical","Blood & Haematology","Haemostatics"],
  ["Pharmaceutical","Blood & Haematology","Iron & Anaemia"],
  // Pharmaceutical — Cardiovascular
  ["Pharmaceutical","Cardiovascular","Anticoagulants / Antiplatelets"],
  ["Pharmaceutical","Cardiovascular","Antihypertensives - ACE Inhibitors"],
  ["Pharmaceutical","Cardiovascular","Antihypertensives - ARBs"],
  ["Pharmaceutical","Cardiovascular","Antihypertensives - Beta-Blockers"],
  ["Pharmaceutical","Cardiovascular","Antihypertensives - CCBs"],
  ["Pharmaceutical","Cardiovascular","Antihypertensives - Other"],
  ["Pharmaceutical","Cardiovascular","Cardiac / Antiarrhythmics"],
  ["Pharmaceutical","Cardiovascular","Diuretics"],
  ["Pharmaceutical","Cardiovascular","Lipid-Lowering Agents"],
  ["Pharmaceutical","Cardiovascular","Nitrates / Vasodilators"],
  // Pharmaceutical — CNS Neurology
  ["Pharmaceutical","Central Nervous System - Neurology","Anticonvulsants / Epilepsy"],
  ["Pharmaceutical","Central Nervous System - Neurology","Migraine"],
  ["Pharmaceutical","Central Nervous System - Neurology","Parkinsons / Movement"],
  // Pharmaceutical — CNS Pain
  ["Pharmaceutical","Central Nervous System - Pain Management","Muscle Relaxants"],
  ["Pharmaceutical","Central Nervous System - Pain Management","NSAIDs"],
  ["Pharmaceutical","Central Nervous System - Pain Management","Opioid Analgesics"],
  ["Pharmaceutical","Central Nervous System - Pain Management","Paracetamol / Analgesics"],
  // Pharmaceutical — CNS Psychiatry
  ["Pharmaceutical","Central Nervous System - Psychiatry","Antidepressants"],
  ["Pharmaceutical","Central Nervous System - Psychiatry","Antipsychotics"],
  ["Pharmaceutical","Central Nervous System - Psychiatry","Anxiolytics / Sedatives"],
  ["Pharmaceutical","Central Nervous System - Psychiatry","Dementia / Cognition"],
  ["Pharmaceutical","Central Nervous System - Psychiatry","Mood Stabilisers"],
  // Pharmaceutical — Dental
  ["Pharmaceutical","Dental & Oral Health","Dental Products"],
  // Pharmaceutical — Dermatological
  ["Pharmaceutical","Dermatological","Acne / Retinoids"],
  ["Pharmaceutical","Dermatological","Emollients / Moisturisers"],
  ["Pharmaceutical","Dermatological","Topical (Unclassified)"],
  ["Pharmaceutical","Dermatological","Topical Steroids"],
  ["Pharmaceutical","Dermatological","Wound / Skin Protection"],
  // Pharmaceutical — Disinfectants
  ["Pharmaceutical","Disinfectants & Antiseptics","Disinfectants & Antiseptics"],
  // Pharmaceutical — ENT
  ["Pharmaceutical","ENT (Ear, Nose & Throat)","Ear Preparations"],
  ["Pharmaceutical","ENT (Ear, Nose & Throat)","Nasal Preparations"],
  ["Pharmaceutical","ENT (Ear, Nose & Throat)","Throat Preparations"],
  // Pharmaceutical — Endocrine
  ["Pharmaceutical","Endocrine & Metabolic - Corticosteroids","Corticosteroids"],
  ["Pharmaceutical","Endocrine & Metabolic - Corticosteroids","Corticosteroids (Systemic)"],
  ["Pharmaceutical","Endocrine & Metabolic - Diabetes","Insulin"],
  ["Pharmaceutical","Endocrine & Metabolic - Diabetes","Oral Antidiabetics"],
  ["Pharmaceutical","Endocrine & Metabolic - Hormones","Hormones / HRT"],
  ["Pharmaceutical","Endocrine & Metabolic - Thyroid","Thyroid Agents"],
  // Pharmaceutical — Gastrointestinal
  ["Pharmaceutical","Gastrointestinal","Antidiarrhoeals / ORS"],
  ["Pharmaceutical","Gastrointestinal","Antiemetics"],
  ["Pharmaceutical","Gastrointestinal","Antispasmodics / IBS"],
  ["Pharmaceutical","Gastrointestinal","GI Protectants / Others"],
  ["Pharmaceutical","Gastrointestinal","H2 Blockers / Antacids"],
  ["Pharmaceutical","Gastrointestinal","Laxatives"],
  ["Pharmaceutical","Gastrointestinal","Laxatives / Constipation"],
  ["Pharmaceutical","Gastrointestinal","Proton Pump Inhibitors"],
  // Pharmaceutical — General
  ["Pharmaceutical","General Pharmaceutical","Unclassified"],
  // Pharmaceutical — Immunology
  ["Pharmaceutical","Immunology & Allergy","Immunosuppressants"],
  ["Pharmaceutical","Immunology & Allergy","Vaccines"],
  // Pharmaceutical — Musculoskeletal
  ["Pharmaceutical","Musculoskeletal","Gout Agents"],
  ["Pharmaceutical","Musculoskeletal","Musculoskeletal Relaxants"],
  ["Pharmaceutical","Musculoskeletal","Osteoporosis"],
  ["Pharmaceutical","Musculoskeletal","Rheumatology (DMARDs)"],
  // Pharmaceutical — Non-Medical (sub-sector)
  ["Pharmaceutical","Non-Medical","N/A"],
  // Pharmaceutical — Nutritional
  ["Pharmaceutical","Nutritional & Parenteral Therapy","Parenteral / IV Fluids"],
  // Pharmaceutical — Oncology
  ["Pharmaceutical","Oncology","Chemotherapy Agents"],
  ["Pharmaceutical","Oncology","Targeted / Hormonal Oncology"],
  // Pharmaceutical — Ophthalmic
  ["Pharmaceutical","Ophthalmic","Glaucoma Agents"],
  ["Pharmaceutical","Ophthalmic","Ophthalmic (General)"],
  ["Pharmaceutical","Ophthalmic","Ophthalmic Anti-inflammatory"],
  ["Pharmaceutical","Ophthalmic","Ophthalmic Antibiotics"],
  ["Pharmaceutical","Ophthalmic","Ophthalmic Lubricants"],
  // Pharmaceutical — Other
  ["Pharmaceutical","Other","Other Pharmaceuticals"],
  // Pharmaceutical — Reproductive
  ["Pharmaceutical","Reproductive & Gynaecological","Contraceptives"],
  ["Pharmaceutical","Reproductive & Gynaecological","Fertility"],
  ["Pharmaceutical","Reproductive & Gynaecological","Oxytocics / Labour"],
  ["Pharmaceutical","Reproductive & Gynaecological","Reproductive & Gynaecological"],
  ["Pharmaceutical","Reproductive & Gynaecological","Vaginal / GYN"],
  // Pharmaceutical — Respiratory
  ["Pharmaceutical","Respiratory","Antihistamines"],
  ["Pharmaceutical","Respiratory","Bronchodilators"],
  ["Pharmaceutical","Respiratory","Inhaled Corticosteroids"],
  ["Pharmaceutical","Respiratory","Leukotriene Modifiers"],
  ["Pharmaceutical","Respiratory","Mucolytics / Expectorants / Cough"],
  // Pharmaceutical — Urological
  ["Pharmaceutical","Urological & Renal","BPH / Prostate"],
  ["Pharmaceutical","Urological & Renal","Bladder / Incontinence"],
  ["Pharmaceutical","Urological & Renal","Erectile Dysfunction"],
  ["Pharmaceutical","Urological & Renal","UTI Treatment"],
  ["Pharmaceutical","Urological & Renal","Uricosuric Agents / Gout"],
  // Pharmaceutical — Vitamins
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Amino Acids / Protein"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","B-Vitamins"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Folic Acid / Iron-Folate"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Herbal / Traditional"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Multivitamins"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Nutritional / TPN"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Omega / Fish Oil"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Vitamin A / E / K (supplement)"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Vitamin C"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Vitamin D / Calcium"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Vitamins, Minerals & Supplements"],
  ["Pharmaceutical","Vitamins, Minerals & Supplements","Zinc / Mineral Supplements"],
  // Veterinary
  ["Veterinary","Veterinary","Cattle/Livestock"],
  ["Veterinary","Veterinary","General Veterinary"],
  ["Veterinary","Veterinary","Pesticides"],
  ["Veterinary","Veterinary","Pets"],
  ["Veterinary","Veterinary","Poultry"],
];

async function main() {
  console.log("Seeding categories...");

  // Load existing codes to avoid collisions
  const existing = await prisma.itemCategory.findMany({ select: { code: true } });
  const usedCodes = new Set(existing.map(c => c.code));

  // Map: category name → db record
  const parentCache = new Map<string, { id: string; code: string }>();

  // First pass: collect all unique (sector, category) pairs and upsert parents
  const uniqueParents = new Map<string, string>(); // "sector::category" → category name
  for (const [sector, category] of ROWS) {
    const key = `${sector}::${category}`;
    if (!uniqueParents.has(key)) uniqueParents.set(key, sector);
  }

  for (const [key] of uniqueParents) {
    const [sector, categoryName] = key.split("::");
    const existing = await prisma.itemCategory.findFirst({ where: { name: categoryName, sector } });
    if (existing) {
      parentCache.set(key, { id: existing.id, code: existing.code });
    } else {
      const code = makeCode(categoryName, usedCodes);
      const rec = await prisma.itemCategory.create({ data: { code, name: categoryName, sector } });
      parentCache.set(key, { id: rec.id, code: rec.code });
      console.log(`  Created parent: [${code}] ${categoryName}`);
    }
  }

  // Second pass: create sub-categories
  let subCreated = 0, subSkipped = 0;
  for (const [sector, categoryName, subName] of ROWS) {
    if (subName === "N/A") continue; // no sub-category needed
    const parentKey = `${sector}::${categoryName}`;
    const parent = parentCache.get(parentKey)!;

    const existingSub = await prisma.itemCategory.findFirst({ where: { name: subName, sector } });
    if (existingSub) { subSkipped++; continue; }

    const code = makeCode(subName, usedCodes);
    await prisma.itemCategory.create({ data: { code, name: subName, sector, parentId: parent.id } });
    subCreated++;
  }

  console.log(`Done — ${uniqueParents.size} parent categories, ${subCreated} sub-categories created (${subSkipped} already existed).`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
