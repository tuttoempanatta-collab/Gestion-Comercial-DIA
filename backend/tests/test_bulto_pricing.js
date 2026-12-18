/**
 * test_bulto_pricing.js
 *
 * Verifica:
 * 1. Persistencia individual por código en `product_bultos` y lectura en `getExtractionData`.
 * 2. Cálculos exactos de precio de CAJA cerrada (2X1, 3X2, 2DO AL X%, %) y billeteras
 *    (Mercado Pago, Personal Pay, MODO con mínimo de compra y tope de reintegro).
 */
const assert = require('assert');
const { pool } = require('../pool');
const db = require('../db');

function parsePriceNumber(priceStr) {
  if (priceStr === null || priceStr === undefined || priceStr === '') return 0;
  if (typeof priceStr === 'number') return isFinite(priceStr) ? priceStr : 0;
  let s = String(priceStr).replace(/\$/g, '').replace(/\s+/g, '').trim();
  if (!s) return 0;
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    const dotMatches = s.match(/\./g);
    if (dotMatches && dotMatches.length > 1) s = s.replace(/\./g, '');
  }
  const parsed = parseFloat(s);
  return isNaN(parsed) || !isFinite(parsed) ? 0 : parsed;
}

function calculateBoxPricing(unitNormalPriceInput, combo, unitsInput, manualUnitFinalPrice, walletPromo) {
  const units = Math.max(1, Math.floor(Number(unitsInput) || 1));
  const unitNormalPrice = Math.max(0, parsePriceNumber(unitNormalPriceInput));
  const boxNormalPrice = unitNormalPrice * units;

  let paidUnits = units;
  let freeUnits = 0;
  let boxOfferPrice = boxNormalPrice;

  if (manualUnitFinalPrice !== null && manualUnitFinalPrice !== undefined && isFinite(manualUnitFinalPrice) && manualUnitFinalPrice > 0) {
    boxOfferPrice = manualUnitFinalPrice * units;
  } else if (combo) {
    const text = String(combo).toLowerCase();
    const nxmMatch = text.match(/(\d+)\s*x\s*(\d+)/);
    const secMatch = text.match(/2d[oa]\s+al\s+(\d+)/);
    const pctMatch = text.match(/(\d+)\s*%/);
    const fixedMatch = text.match(/llevando\s+\d+[:\s]+\$?\s*(\d+(?:[.,]\d+)?)/);

    if (nxmMatch) {
      const n = Math.max(1, parseInt(nxmMatch[1], 10));
      const m = Math.max(0, parseInt(nxmMatch[2], 10));
      const fullGroups = Math.floor(units / n);
      const rem = units % n;
      paidUnits = fullGroups * m + rem;
      freeUnits = Math.max(0, units - paidUnits);
      boxOfferPrice = paidUnits * unitNormalPrice;
    } else if (secMatch) {
      const discount = parseInt(secMatch[1], 10);
      const pairs = Math.floor(units / 2);
      const rem = units % 2;
      boxOfferPrice = pairs * unitNormalPrice * (2 - discount / 100) + rem * unitNormalPrice;
    } else if (pctMatch) {
      const discount = parseInt(pctMatch[1], 10);
      boxOfferPrice = unitNormalPrice * (1 - discount / 100) * units;
    } else if (fixedMatch) {
      boxOfferPrice = parsePriceNumber(fixedMatch[1]) * units;
    }
  }

  const unitOfferPrice = boxOfferPrice / units;

  if (walletPromo && walletPromo.discount > 0) {
    const rawRebate = boxOfferPrice * walletPromo.discount;
    const capApplied = Boolean(walletPromo.maxRebate && walletPromo.maxRebate > 0 && rawRebate > walletPromo.maxRebate);
    const walletRebate = capApplied && walletPromo.maxRebate ? walletPromo.maxRebate : rawRebate;
    const belowMinPurchase = Boolean(walletPromo.minPurchase && walletPromo.minPurchase > 0 && boxOfferPrice < walletPromo.minPurchase);
    const boxFinalPrice = Math.max(0, boxOfferPrice - walletRebate);
    const unitFinalPrice = boxFinalPrice / units;

    return {
      units,
      unitNormalPrice,
      boxNormalPrice,
      paidUnits,
      freeUnits,
      boxOfferPrice,
      unitOfferPrice,
      hasWallet: true,
      walletRebate,
      capApplied,
      belowMinPurchase,
      boxFinalPrice,
      unitFinalPrice,
    };
  }

  return {
    units,
    unitNormalPrice,
    boxNormalPrice,
    paidUnits,
    freeUnits,
    boxOfferPrice,
    unitOfferPrice,
    hasWallet: false,
    walletRebate: 0,
    capApplied: false,
    belowMinPurchase: false,
    boxFinalPrice: boxOfferPrice,
    unitFinalPrice: unitOfferPrice,
  };
}

async function runTest() {
  console.log('\n===============================================================');
  console.log('   TEST: PERSISTENCIA Y CÁLCULO DE BULTO CERRADO (CAJA)        ');
  console.log('===============================================================\n');

  const testCode = 'TESTBULTO99';
  let extId = null;

  try {
    // 1. Validar cálculos matemáticos
    const mp = { id: 'mp', name: 'Mercado Pago', discount: 0.10 };
    const pp = { id: 'pp', name: 'Personal Pay', discount: 0.15 };
    const modo = { id: 'modo', name: 'MODO', discount: 0.20, minPurchase: 35000, maxRebate: 20000 };

    // Sidra Rose 1930: $12.200 c/u, 2X1, bulto 6 unidades
    const sidraSinBilletera = calculateBoxPricing('12200,00', '2X1', 6, null, null);
    assert.strictEqual(sidraSinBilletera.boxNormalPrice, 73200);
    assert.strictEqual(sidraSinBilletera.paidUnits, 3);
    assert.strictEqual(sidraSinBilletera.freeUnits, 3);
    assert.strictEqual(sidraSinBilletera.boxOfferPrice, 36600);
    assert.strictEqual(sidraSinBilletera.unitOfferPrice, 6100);
    console.log('  ✓ Sidra Rose x6 (2X1 sin billetera): CAJA $36.600 ($6.100 c/u)');

    const sidraMP = calculateBoxPricing('12200,00', '2X1', 6, null, mp);
    assert.strictEqual(sidraMP.boxFinalPrice, 32940);
    assert.strictEqual(sidraMP.unitFinalPrice, 5490);
    console.log('  ✓ Sidra Rose x6 (2X1 + Mercado Pago -10%): CAJA $32.940 ($5.490 c/u)');

    const sidraPP = calculateBoxPricing('12200,00', '2X1', 6, null, pp);
    assert.strictEqual(sidraPP.boxFinalPrice, 31110);
    assert.strictEqual(sidraPP.unitFinalPrice, 5185);
    console.log('  ✓ Sidra Rose x6 (2X1 + Personal Pay -15%): CAJA $31.110 ($5.185 c/u)');

    const sidraMODO = calculateBoxPricing('12200,00', '2X1', 6, null, modo);
    assert.strictEqual(sidraMODO.boxFinalPrice, 29280);
    assert.strictEqual(sidraMODO.unitFinalPrice, 4880);
    assert.strictEqual(sidraMODO.capApplied, false);
    assert.strictEqual(sidraMODO.belowMinPurchase, false);
    console.log('  ✓ Sidra Rose x6 (2X1 + MODO -20%): CAJA $29.280 ($4.880 c/u)');

    // Debajo de mínimo de MODO ($4.300 c/u, 2X1, x6 -> caja $12.900): igual aplica -20% y marca belowMinPurchase
    const sidraEconMODO = calculateBoxPricing('4300,00', '2X1', 6, null, modo);
    assert.strictEqual(sidraEconMODO.boxOfferPrice, 12900);
    assert.strictEqual(sidraEconMODO.boxFinalPrice, 10320);
    assert.strictEqual(sidraEconMODO.unitFinalPrice, 1720);
    assert.strictEqual(sidraEconMODO.belowMinPurchase, true);
    console.log('  ✓ MODO debajo del mínimo ($12.900): aplica -20% -> $10.320 ($1.720 c/u) + aviso mínimo');

    // Tope de MODO ($50.000 c/u, 2X1, x6 -> caja $150.000 -> 20% = $30.000, topa en $20.000)
    const cajaTopeMODO = calculateBoxPricing(50000, '2X1', 6, null, modo);
    assert.strictEqual(cajaTopeMODO.boxOfferPrice, 150000);
    assert.strictEqual(cajaTopeMODO.walletRebate, 20000);
    assert.strictEqual(cajaTopeMODO.boxFinalPrice, 130000);
    assert.strictEqual(cajaTopeMODO.capApplied, true);
    console.log('  ✓ MODO con tope de $20.000: caja $150.000 -> $130.000 (tope aplicado)');

    // Bulto impar (5 un. en 2X1, $10.000 c/u -> pagás 3, regalás 2 -> $30.000 / 5 = $6.000 c/u)
    const bultoImpar = calculateBoxPricing(10000, '2X1', 5, null, null);
    assert.strictEqual(bultoImpar.paidUnits, 3);
    assert.strictEqual(bultoImpar.freeUnits, 2);
    assert.strictEqual(bultoImpar.boxOfferPrice, 30000);
    assert.strictEqual(bultoImpar.unitOfferPrice, 6000);
    console.log('  ✓ Bulto impar x5 en 2X1: pagás 3 / regalás 2 -> $30.000 ($6.000 c/u)');

    // Validación de etiqueta PACK vs CAJA (LATA / 473ML -> PACK, resto -> CAJA)
    const getBultoLabel = (articulo) => /\blatas?\b|473\s*ml/i.test(String(articulo || '')) ? 'PACK' : 'CAJA';
    assert.strictEqual(getBultoLabel('CERVEZA QUILMES LATA 473ML'), 'PACK');
    assert.strictEqual(getBultoLabel('GASEOSA COCA COLA LATA 354ML'), 'PACK');
    assert.strictEqual(getBultoLabel('CERVEZA HEINEKEN 473 ML'), 'PACK');
    assert.strictEqual(getBultoLabel('CERVEZA LATAS SURTIDAS'), 'PACK');
    assert.strictEqual(getBultoLabel('SIDRA ROSE 1930 750ML'), 'CAJA');
    assert.strictEqual(getBultoLabel('BANDEJA PLATA X10'), 'CAJA');
    console.log('  ✓ Detección de etiqueta PACK (LATA / 473ML) vs CAJA (sin falsos positivos en PLATA)');

    // 2. Validar persistencia en DB y lectura con getExtractionData
    const extRes = await pool.query(
      "INSERT INTO extractions (status, start_date, end_date, items_count) VALUES ('completed', '16/12/2026', '20/12/2026', 1) RETURNING id"
    );
    extId = extRes.rows[0].id;

    await pool.query(
      `INSERT INTO commercial_actions
       (extraction_id, codigo, articulo, combo, precio_fidelizado, fecha_desde, fecha_hasta, cantidades, stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [extId, testCode, 'SIDRA TEST BULTO', '2X1', '12200,00', '16/12/2026', '20/12/2026', '2', 6]
    );

    await db.upsertProductBulto(testCode, 6);
    let rows = await db.getExtractionData(extId);
    let found = rows.find(r => r.codigo === testCode);
    assert.ok(found, 'Debe encontrar el artículo en getExtractionData');
    assert.strictEqual(found.unidades_bulto, 6, 'Debe retornar unidades_bulto = 6');
    console.log('  ✓ Persistencia product_bultos (x6) verificada en getExtractionData');

    await db.upsertProductBulto(testCode, 12);
    rows = await db.getExtractionData(extId);
    found = rows.find(r => r.codigo === testCode);
    assert.strictEqual(found.unidades_bulto, 12, 'Debe actualizar unidades_bulto a 12');
    console.log('  ✓ Actualización product_bultos (x12) verificada');

    await db.upsertProductBulto(testCode, null);
    rows = await db.getExtractionData(extId);
    found = rows.find(r => r.codigo === testCode);
    assert.strictEqual(found.unidades_bulto, null, 'Debe limpiar unidades_bulto a null');
    console.log('  ✓ Limpieza product_bultos (null) verificada');

    console.log('\n  ✔ TODOS LOS TESTS DE BULTO / CAJA PASARON EXITOSAMENTE.\n');
  } catch (err) {
    console.error('\n  ✗ FALLO EN EL TEST DE BULTO:', err.message);
    process.exitCode = 1;
  } finally {
    try {
      await pool.query('DELETE FROM product_bultos WHERE codigo = $1', [testCode]);
      if (extId) {
        await pool.query('DELETE FROM commercial_actions WHERE extraction_id = $1', [extId]);
        await pool.query('DELETE FROM extractions WHERE id = $1', [extId]);
      }
    } catch (_) {}
    process.exit();
  }
}

runTest();
