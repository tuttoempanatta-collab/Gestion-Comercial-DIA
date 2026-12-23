/**
 * test_bulto_pricing.js
 *
 * Verifica:
 * 1. Persistencia individual por código en `product_bultos` (unidades_bulto + tipo_bulto 'PACK' | 'CAJA')
 *    y lectura correcta en `getExtractionData`.
 * 2. Cálculos exactos y subtítulos de promoción para TODAS las promos:
 *    - NxM (2X1, 3X2, 4X3)
 *    - 2DO AL X% (2DO AL 70%)
 *    - Porcentaje directo (35%)
 *    - LLEVANDO N: $X (con bulto suficiente y con advertencia por mínimo)
 *    - Promo semanal directa / sin combo (con precio_final manual y normal)
 *    - Billeteras (Mercado Pago, Personal Pay, MODO con mínimo y tope)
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

function getBultoLabel(tipoBulto) {
  return String(tipoBulto || '').trim().toUpperCase() === 'PACK' ? 'PACK' : 'CAJA';
}

function calculateBoxPricing(unitNormalPriceInput, combo, unitsInput, manualUnitFinalPrice, walletPromo) {
  const units = Math.max(1, Math.floor(Number(unitsInput) || 1));
  const unitNormalPrice = Math.max(0, parsePriceNumber(unitNormalPriceInput));
  const boxNormalPrice = unitNormalPrice * units;

  let paidUnits = units;
  let freeUnits = 0;
  let boxOfferPrice = boxNormalPrice;
  let promoSubLabel = '';
  let promoMinUnitsWarning;

  if (manualUnitFinalPrice !== null && manualUnitFinalPrice !== undefined && isFinite(manualUnitFinalPrice) && manualUnitFinalPrice > 0) {
    boxOfferPrice = manualUnitFinalPrice * units;
  } else if (combo) {
    const text = String(combo).toLowerCase();
    const nxmMatch = text.match(/(\d+)\s*x\s*(\d+)/);
    const secMatch = text.match(/2d[oa]\s+al\s+(\d+)/);
    const pctMatch = text.match(/(\d+)\s*%/);
    const fixedMatch = text.match(/llevando\s+(\d+)[:\s]+\$?\s*(\d+(?:[.,]\d+)?)/);
    const llevandoOnlyMatch = text.match(/llevando\s+(\d+)/);

    if (nxmMatch) {
      const n = Math.max(1, parseInt(nxmMatch[1], 10));
      const m = Math.max(0, parseInt(nxmMatch[2], 10));
      if (units < n) {
        promoMinUnitsWarning = n;
        paidUnits = units;
        freeUnits = 0;
        boxOfferPrice = boxNormalPrice;
      } else {
        const fullGroups = Math.floor(units / n);
        const rem = units % n;
        paidUnits = fullGroups * m + rem;
        freeUnits = Math.max(0, units - paidUnits);
        boxOfferPrice = paidUnits * unitNormalPrice;
        if (freeUnits > 0) {
          promoSubLabel = `PAGÁS ${paidUnits} · LLEVÁS ${units}`;
        }
      }
    } else if (secMatch) {
      const discount = parseInt(secMatch[1], 10);
      if (units < 2) {
        promoMinUnitsWarning = 2;
        boxOfferPrice = boxNormalPrice;
      } else {
        const pairs = Math.floor(units / 2);
        const rem = units % 2;
        boxOfferPrice = pairs * unitNormalPrice * (2 - discount / 100) + rem * unitNormalPrice;
        promoSubLabel = `2da UNIDAD AL ${discount}%`;
      }
    } else if (pctMatch) {
      const discount = parseInt(pctMatch[1], 10);
      boxOfferPrice = unitNormalPrice * (1 - discount / 100) * units;
      promoSubLabel = `${discount}% DE DESCUENTO`;
    } else if (fixedMatch) {
      const minUnits = Math.max(1, parseInt(fixedMatch[1], 10));
      const fixedUnit = parsePriceNumber(fixedMatch[2]);
      if (units < minUnits) {
        promoMinUnitsWarning = minUnits;
        boxOfferPrice = boxNormalPrice;
      } else {
        boxOfferPrice = fixedUnit * units;
      }
    } else if (llevandoOnlyMatch) {
      const minUnits = Math.max(1, parseInt(llevandoOnlyMatch[1], 10));
      if (units < minUnits) {
        promoMinUnitsWarning = minUnits;
      }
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
      promoSubLabel,
      promoMinUnitsWarning,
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
    promoSubLabel,
    promoMinUnitsWarning,
  };
}

async function runTest() {
  console.log('\n===============================================================');
  console.log('   TEST: COLUMNAS PACK / CAJA Y TODAS LAS PROMOCIONES          ');
  console.log('===============================================================\n');

  const testCode = 'TESTBULTO99';
  let extId = null;

  try {
    const mp = { id: 'mp', name: 'Mercado Pago', discount: 0.10 };
    const pp = { id: 'pp', name: 'Personal Pay', discount: 0.15 };
    const modo = { id: 'modo', name: 'MODO', discount: 0.20, minPurchase: 35000, maxRebate: 20000 };

    // 1. Etiqueta basada exclusivamente en columna elegida (sin heurística por nombre)
    assert.strictEqual(getBultoLabel('PACK'), 'PACK');
    assert.strictEqual(getBultoLabel('pack'), 'PACK');
    assert.strictEqual(getBultoLabel('CAJA'), 'CAJA');
    assert.strictEqual(getBultoLabel(null), 'CAJA');
    console.log('  ✓ Etiqueta PACK / CAJA definida exclusivamente por columna elegida');

    // 2. 2X1 en bulto x6 (Sidra Rose $12.200)
    const sidraSinBilletera = calculateBoxPricing('12200,00', '2X1', 6, null, null);
    assert.strictEqual(sidraSinBilletera.boxOfferPrice, 36600);
    assert.strictEqual(sidraSinBilletera.promoSubLabel, 'PAGÁS 3 · LLEVÁS 6');
    console.log('  ✓ 2X1 x6 (sin billetera): $36.600 ("PAGÁS 3 · LLEVÁS 6")');

    const sidraMP = calculateBoxPricing('12200,00', '2X1', 6, null, mp);
    assert.strictEqual(sidraMP.boxFinalPrice, 32940);
    const sidraPP = calculateBoxPricing('12200,00', '2X1', 6, null, pp);
    assert.strictEqual(sidraPP.boxFinalPrice, 31110);
    const sidraMODO = calculateBoxPricing('12200,00', '2X1', 6, null, modo);
    assert.strictEqual(sidraMODO.boxFinalPrice, 29280);
    console.log('  ✓ 2X1 x6 + billeteras: MP $32.940 | PP $31.110 | MODO $29.280');

    // 3. 3X2 en bulto x6 ($2.000 c/u -> pagás 4 = $8.000) y advertencia con x2
    const pack3x2 = calculateBoxPricing(2000, '3X2', 6, null, null);
    assert.strictEqual(pack3x2.paidUnits, 4);
    assert.strictEqual(pack3x2.freeUnits, 2);
    assert.strictEqual(pack3x2.boxOfferPrice, 8000);
    assert.strictEqual(pack3x2.promoSubLabel, 'PAGÁS 4 · LLEVÁS 6');
    const warn3x2 = calculateBoxPricing(2000, '3X2', 2, null, null);
    assert.strictEqual(warn3x2.promoMinUnitsWarning, 3);
    assert.strictEqual(warn3x2.boxOfferPrice, 4000);
    console.log('  ✓ 3X2 x6: $8.000 | x2 aviso mínimo 3 un. sin descuento erróneo');

    // 4. 4X3 en bulto x8 ($1.000 c/u -> pagás 6 = $6.000)
    const pack4x3 = calculateBoxPricing(1000, '4X3', 8, null, null);
    assert.strictEqual(pack4x3.paidUnits, 6);
    assert.strictEqual(pack4x3.boxOfferPrice, 6000);
    assert.strictEqual(pack4x3.promoSubLabel, 'PAGÁS 6 · LLEVÁS 8');
    console.log('  ✓ 4X3 x8: $6.000 ("PAGÁS 6 · LLEVÁS 8")');

    // 5. 2DO AL 70% en bulto x6 ($2.000 c/u -> 3 pares * 1.30 = $7.800)
    const sec70 = calculateBoxPricing(2000, '2DO AL 70%', 6, null, null);
    assert.strictEqual(Math.round(sec70.boxOfferPrice), 7800);
    assert.strictEqual(sec70.promoSubLabel, '2da UNIDAD AL 70%');
    console.log('  ✓ 2DO AL 70% x6: $7.800 ("2da UNIDAD AL 70%")');

    // 6. Porcentaje directo 35% en bulto x6 ($2.000 c/u -> $1.300 * 6 = $7.800)
    const pct35 = calculateBoxPricing(2000, '35%', 6, null, null);
    assert.strictEqual(Math.round(pct35.boxOfferPrice), 7800);
    assert.strictEqual(pct35.promoSubLabel, '35% DE DESCUENTO');
    console.log('  ✓ 35% directo x6: $7.800 ("35% DE DESCUENTO")');

    // 7. LLEVANDO 3: $1500 (x6 -> $9.000; x2 -> aviso mínimo 3 y precio normal $4.000)
    const llevOk = calculateBoxPricing(2000, 'LLEVANDO 3: $1500', 6, null, null);
    assert.strictEqual(llevOk.boxOfferPrice, 9000);
    assert.strictEqual(llevOk.promoMinUnitsWarning, undefined);
    const llevWarn = calculateBoxPricing(2000, 'LLEVANDO 3: $1500', 2, null, null);
    assert.strictEqual(llevWarn.boxOfferPrice, 4000);
    assert.strictEqual(llevWarn.promoMinUnitsWarning, 3);
    console.log('  ✓ LLEVANDO 3: $1500 -> x6: $9.000 | x2 aviso mínimo 3 un.');

    // 8. Promo semanal directa (precio_final manual = $1.600) x6 -> $9.600 + MP 10% = $8.640
    const direct = calculateBoxPricing(2000, 'N/A', 6, 1600, mp);
    assert.strictEqual(direct.boxOfferPrice, 9600);
    assert.strictEqual(direct.boxFinalPrice, 8640);
    console.log('  ✓ Promo semanal directa (manual $1.600) x6 + MP: $8.640');

    // 9. MODO con mínimo y tope
    const sidraEconMODO = calculateBoxPricing('4300,00', '2X1', 6, null, modo);
    assert.strictEqual(sidraEconMODO.boxFinalPrice, 10320);
    assert.strictEqual(sidraEconMODO.belowMinPurchase, true);
    const cajaTopeMODO = calculateBoxPricing(50000, '2X1', 6, null, modo);
    assert.strictEqual(cajaTopeMODO.walletRebate, 20000);
    assert.strictEqual(cajaTopeMODO.boxFinalPrice, 130000);
    assert.strictEqual(cajaTopeMODO.capApplied, true);
    console.log('  ✓ MODO debajo del mínimo y tope $20.000 verificados');

    // 10. Persistencia DB: CAJA -> PACK -> null
    const extRes = await pool.query(
      "INSERT INTO extractions (status, start_date, end_date, items_count) VALUES ('completed', '23/12/2026', '27/12/2026', 1) RETURNING id"
    );
    extId = extRes.rows[0].id;

    await pool.query(
      `INSERT INTO commercial_actions
       (extraction_id, codigo, articulo, combo, precio_fidelizado, fecha_desde, fecha_hasta, cantidades, stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [extId, testCode, 'GASEOSA PET TEST 2.25L', '2X1', '3000,00', '23/12/2026', '27/12/2026', '2', 12]
    );

    await db.upsertProductBulto(testCode, 6, 'CAJA');
    let rows = await db.getExtractionData(extId);
    let found = rows.find(r => r.codigo === testCode);
    assert.ok(found, 'Debe encontrar el artículo en getExtractionData');
    assert.strictEqual(found.unidades_bulto, 6);
    assert.strictEqual(found.tipo_bulto, 'CAJA');
    console.log('  ✓ Persistencia product_bultos (6, CAJA) verificada');

    await db.upsertProductBulto(testCode, 8, 'PACK');
    rows = await db.getExtractionData(extId);
    found = rows.find(r => r.codigo === testCode);
    assert.strictEqual(found.unidades_bulto, 8);
    assert.strictEqual(found.tipo_bulto, 'PACK');
    console.log('  ✓ Cambio de CAJA a PACK (8, PACK) verificado');

    await db.upsertProductBulto(testCode, null, null);
    rows = await db.getExtractionData(extId);
    found = rows.find(r => r.codigo === testCode);
    assert.strictEqual(found.unidades_bulto, null);
    assert.strictEqual(found.tipo_bulto, null);
    console.log('  ✓ Limpieza product_bultos (null, null) verificada');

    console.log('\n  ✔ TODOS LOS TESTS DE PACK / CAJA Y PROMOCIONES PASARON EXITOSAMENTE.\n');
  } catch (err) {
    console.error('\n  ✗ FALLO EN EL TEST:', err.message);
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
