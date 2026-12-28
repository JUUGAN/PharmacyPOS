import prisma from "./lib/prisma";

async function main() {
  console.log("Seeding UOM groups...");

  const pcs    = await prisma.unitOfMeasure.upsert({ where: { code: "PCS"    }, create: { code: "PCS",    name: "Pieces"  }, update: {} });
  const box    = await prisma.unitOfMeasure.upsert({ where: { code: "BOX"    }, create: { code: "BOX",    name: "Box"     }, update: {} });
  const carton = await prisma.unitOfMeasure.upsert({ where: { code: "CARTON" }, create: { code: "CARTON", name: "Carton"  }, update: {} });
  const manual = await prisma.unitOfMeasure.upsert({ where: { code: "Manual" }, create: { code: "Manual", name: "Manual"  }, update: {} });

  // [code, boxFactor, cartonFactor|null]
  const groups: [string, number, number | null][] = [
    ["BOX2",   2,    null],
    ["BOX3",   3,    null],
    ["BOX4",   4,    null],
    ["BOX5",   5,    null],
    ["BOX6",   6,    null],
    ["BOX7",   7,    null],
    ["BOX8",   8,    null],
    ["BOX9",   9,    null],
    ["BOX10",  10,   null],
    ["BOX11",  11,   null],
    ["BOX12",  12,   null],
    ["BOX14",  14,   null],
    ["BOX15",  15,   null],
    ["BOX16",  16,   null],
    ["BOX18",  18,   null],
    ["BOX20",  20,   null],
    ["BOX21",  21,   null],
    ["BOX24",  24,   288 ],
    ["BOX25",  25,   null],
    ["BOX28",  28,   null],
    ["BOX30",  30,   null],
    ["BOX32",  32,   null],
    ["BOX35",  35,   null],
    ["BOX36",  36,   null],
    ["BOX40",  40,   null],
    ["BOX42",  42,   null],
    ["BOX45",  45,   null],
    ["BOX48",  48,   null],
    ["BOX50",  50,   null],
    ["BOX56",  56,   null],
    ["BOX60",  60,   null],
    ["BOX63",  63,   null],
    ["BOX70",  70,   null],
    ["BOX72",  72,   null],
    ["BOX75",  75,   null],
    ["BOX80",  80,   null],
    ["BOX84",  84,   null],
    ["BOX90",  90,   null],
    ["BOX96",  96,   null],
    ["BOX98",  98,   null],
    ["BOX100", 100,  null],
    ["BOX105", 105,  null],
    ["BOX110", 110,  null],
    ["BOX112", 112,  null],
    ["BOX120", 120,  null],
    ["BOX128", 128,  null],
    ["BOX130", 130,  null],
    ["BOX140", 140,  null],
    ["BOX144", 144,  null],
    ["BOX150", 150,  null],
    ["BOX160", 160,  null],
    ["BOX168", 168,  null],
    ["BOX180", 180,  null],
    ["BOX200", 200,  null],
    ["BOX210", 210,  null],
    ["BOX240", 240,  null],
    ["BOX250", 250,  null],
    ["BOX280", 280,  null],
    ["BOX300", 300,  null],
    ["BOX350", 350,  null],
    ["BOX360", 360,  null],
    ["BOX400", 400,  null],
    ["BOX450", 450,  null],
    ["BOX500", 500,  null],
    ["BOX540", 540,  null],
    ["BOX600", 600,  null],
    ["BOX700", 700,  null],
    ["BOX720", 720,  null],
    ["BOX750", 750,  null],
    ["BOX800", 800,  null],
    ["BOX900", 900,  null],
    ["BOX1000",1000, null],
    ["BOX1200",1200, null],
  ];

  for (const [code, boxFactor, cartonFactor] of groups) {
    const group = await prisma.uomGroup.upsert({
      where: { code },
      create: { code, name: code, baseUomId: pcs.id },
      update: {},
    });
    await prisma.uomGroupLine.upsert({
      where: { uomGroupId_uomId: { uomGroupId: group.id, uomId: pcs.id } },
      create: { uomGroupId: group.id, uomId: pcs.id, factor: 1 },
      update: {},
    });
    await prisma.uomGroupLine.upsert({
      where: { uomGroupId_uomId: { uomGroupId: group.id, uomId: box.id } },
      create: { uomGroupId: group.id, uomId: box.id, factor: boxFactor },
      update: { factor: boxFactor },
    });
    if (cartonFactor) {
      await prisma.uomGroupLine.upsert({
        where: { uomGroupId_uomId: { uomGroupId: group.id, uomId: carton.id } },
        create: { uomGroupId: group.id, uomId: carton.id, factor: cartonFactor },
        update: { factor: cartonFactor },
      });
    }
  }

  // Manual group
  const manualGroup = await prisma.uomGroup.upsert({
    where: { code: "Manual" },
    create: { code: "Manual", name: "Manual", baseUomId: manual.id },
    update: {},
  });
  await prisma.uomGroupLine.upsert({
    where: { uomGroupId_uomId: { uomGroupId: manualGroup.id, uomId: manual.id } },
    create: { uomGroupId: manualGroup.id, uomId: manual.id, factor: 1 },
    update: {},
  });

  console.log(`Done — ${groups.length + 1} UOM groups seeded.`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
