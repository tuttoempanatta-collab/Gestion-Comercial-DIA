const { pool, getDbStatus } = require('./pool');

const verifiedExtractions = new Set();

module.exports = {
  pool,
  getDbStatus,
  
  createExtraction: async (startDate, endDate) => {
    const query = 'INSERT INTO extractions (status, start_date, end_date) VALUES ($1, $2, $3) RETURNING id';
    const values = ['running', startDate, endDate];
    const res = await pool.query(query, values);
    const id = res.rows[0].id;
    verifiedExtractions.add(id);
    console.log(`[DB] Created new extraction entry with ID: ${id}`);
    return id;
  },

  updateExtractionStatus: async (id, status, itemsCount, errorMessage = null) => {
    const query = 'UPDATE extractions SET status = $1, items_count = $2, error_message = $3 WHERE id = $4';
    await pool.query(query, [status, itemsCount, errorMessage, id]);
  },

  saveCommercialAction: async (extractionId, data) => {
    // Enrich data with catalog.db (still local SQLite) if price is 0
    const { enrichWithCatalog } = require('./catalog');
    const enrichedData = await enrichWithCatalog(data);

    try {
      // 1. Resilient Safeguard: Ensure parent extraction entry exists in extractions table to satisfy FK
      if (!verifiedExtractions.has(extractionId)) {
        const extCheck = await pool.query('SELECT id FROM extractions WHERE id = $1', [extractionId]);
        if (!extCheck.rows || extCheck.rows.length === 0) {
          console.warn(`[DB Safeguard] Extraction ID ${extractionId} not found in extractions table. Auto-creating entry to preserve foreign key integrity.`);
          await pool.query(
            'INSERT INTO extractions (id, status, start_date, end_date) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
            [extractionId, 'running', enrichedData.fecha_desde || '', enrichedData.fecha_hasta || '']
          );
        }
        verifiedExtractions.add(extractionId);
      }

      // Deduplication check: prevent multiple rows for the same product code in the same extraction
      const existing = await pool.query(
        'SELECT id, cantidades, precio_fidelizado, stock FROM commercial_actions WHERE extraction_id = $1 AND codigo = $2',
        [extractionId, String(enrichedData.codigo)]
      );

      if (existing.rows && existing.rows.length > 0) {
        const row = existing.rows[0];
        const currentCantidades = parseInt(row.cantidades || '0');
        const newCantidades = parseInt(enrichedData.cantidades || '0');
        
        // Keep smaller positive cantidades if applicable (e.g. 3 instead of 6000 stock limit)
        let bestCantidades = row.cantidades;
        if (newCantidades > 0 && (currentCantidades === 0 || newCantidades < currentCantidades)) {
          bestCantidades = enrichedData.cantidades;
        }

        let bestPrice = row.precio_fidelizado;
        if ((!bestPrice || bestPrice === '0,00' || bestPrice === '0') && enrichedData.precio_fidelizado && enrichedData.precio_fidelizado !== '0,00') {
          bestPrice = enrichedData.precio_fidelizado;
        }

        const updateQuery = `
          UPDATE commercial_actions 
          SET cantidades = $1, precio_fidelizado = $2, stock = $3
          WHERE id = $4
        `;
        await pool.query(updateQuery, [bestCantidades, bestPrice, Math.max(row.stock || 0, enrichedData.stock || 0), row.id]);
        return;
      }

      const query = `
        INSERT INTO commercial_actions 
        (extraction_id, codigo, articulo, combo, precio_fidelizado, fecha_desde, fecha_hasta, cantidades, stock) 
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `;
      const values = [
        extractionId, 
        enrichedData.codigo, 
        enrichedData.articulo, 
        enrichedData.combo, 
        enrichedData.precio_fidelizado, 
        enrichedData.fecha_desde, 
        enrichedData.fecha_hasta, 
        enrichedData.cantidades,
        enrichedData.stock || 0
      ];
      await pool.query(query, values);
    } catch (err) {
      console.error(`[DB Error] Failed to save commercial action for extraction ${extractionId}:`, err.message);
      throw err;
    }
  },

  getHistory: async () => {
    const res = await pool.query('SELECT * FROM extractions ORDER BY timestamp DESC LIMIT 50');
    return res.rows;
  },

  getExtractionData: async (extractionId) => {
    const query = `
      SELECT 
        ca.*,
        ci.price_amount AS catalog_price,
        ci.current_quantity AS catalog_stock,
        ci.loyalty_description AS catalog_desc,
        pb.unidades_bulto AS unidades_bulto,
        pb.tipo_bulto AS tipo_bulto
      FROM commercial_actions ca
      LEFT JOIN catalog_items ci ON ci.item_id = TRIM(ca.codigo)
      LEFT JOIN product_bultos pb ON pb.codigo = TRIM(ca.codigo)
      WHERE ca.extraction_id = $1
      ORDER BY ca.id ASC
    `;
    const res = await pool.query(query, [extractionId]);
    return res.rows.map(row => {
      // Priorizar SIEMPRE el precio más actualizado del catálogo .db si existe
      if (row.catalog_price !== null && row.catalog_price !== undefined) {
        const numPrice = parseFloat(row.catalog_price);
        if (!isNaN(numPrice) && numPrice > 0) {
          row.precio_fidelizado = String(numPrice.toFixed(2)).replace('.', ',');
        }
      }
      if (row.catalog_stock !== null && row.catalog_stock !== undefined) {
        row.stock = Math.max(0, Math.round(row.catalog_stock));
      }
      if (row.catalog_desc && (!row.articulo || row.articulo === row.codigo)) {
        row.articulo = row.catalog_desc;
      }
      row.unidades_bulto = row.unidades_bulto !== null && row.unidades_bulto !== undefined
        ? parseInt(row.unidades_bulto, 10)
        : null;
      const rawTipo = row.tipo_bulto ? String(row.tipo_bulto).toUpperCase() : null;
      row.tipo_bulto = rawTipo === 'PACK' || rawTipo === 'CAJA' ? rawTipo : null;
      delete row.catalog_price;
      delete row.catalog_stock;
      delete row.catalog_desc;
      return row;
    });
  },

  getSettings: async () => {
    const res = await pool.query('SELECT * FROM settings');
    return res.rows.reduce((acc, row) => {
      acc[row.key] = row.value;
      return acc;
    }, {});
  },

  updateSettings: async (settings) => {
    for (const [key, value] of Object.entries(settings)) {
      const query = 'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value';
      await pool.query(query, [key, value]);
    }
  },

  getMotLegajosConfig: async () => {
    try {
      const res = await pool.query("SELECT key, value FROM settings WHERE key IN ('mot_legajos_list', 'mot_legajo_manana', 'mot_legajo_tarde')");
      const map = (res.rows || []).reduce((acc, r) => { acc[r.key] = r.value; return acc; }, {});
      let list = [];
      try {
        if (map.mot_legajos_list) list = JSON.parse(map.mot_legajos_list);
      } catch (_) {}
      if (!Array.isArray(list) || list.length === 0) {
        list = [{ legajo: '23250', nombre: 'Turno Mañana' }];
      }
      return {
        legajos: list,
        manana: map.mot_legajo_manana || '23250',
        tarde: map.mot_legajo_tarde || '23250',
      };
    } catch (e) {
      console.warn('[DB] Error cargando mot_legajos desde settings, usando default:', e.message);
      return {
        legajos: [{ legajo: '23250', nombre: 'Turno Mañana' }],
        manana: '23250',
        tarde: '23250',
      };
    }
  },

  updateMotLegajosConfig: async (config) => {
    const toSave = {};
    if (config.legajos !== undefined) toSave.mot_legajos_list = JSON.stringify(config.legajos);
    if (config.manana !== undefined) toSave.mot_legajo_manana = String(config.manana);
    if (config.tarde !== undefined) toSave.mot_legajo_tarde = String(config.tarde);

    for (const [key, value] of Object.entries(toSave)) {
      await pool.query(
        'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        [key, value]
      );
    }
  },

  getMotSchedule: async () => {
    try {
      const res = await pool.query("SELECT value FROM settings WHERE key = 'mot_shifts_schedule'");
      if (res.rows && res.rows.length > 0 && res.rows[0].value) {
        return JSON.parse(res.rows[0].value);
      }
      return {};
    } catch (e) {
      console.warn('[DB] Error leyendo mot_shifts_schedule:', e.message);
      return {};
    }
  },

  updateMotSchedule: async (scheduleMap) => {
    try {
      let current = {};
      try {
        const res = await pool.query("SELECT value FROM settings WHERE key = 'mot_shifts_schedule'");
        if (res.rows && res.rows.length > 0 && res.rows[0].value) {
          current = JSON.parse(res.rows[0].value);
        }
      } catch (_) {}

      const merged = { ...current, ...scheduleMap };
      const val = JSON.stringify(merged);
      await pool.query(
        'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['mot_shifts_schedule', val]
      );
      return merged;
    } catch (e) {
      console.error('[DB] Error guardando mot_shifts_schedule:', e.message);
      throw e;
    }
  },

  deleteExtraction: async (id) => {
    verifiedExtractions.delete(id);
    // Delete child rows first then parent extraction
    await pool.query('DELETE FROM commercial_actions WHERE extraction_id = $1', [id]);
    await pool.query('DELETE FROM extractions WHERE id = $1', [id]);
  },

  updateArticleDescription: async (codigo, description) => {
    const query = 'UPDATE commercial_actions SET articulo = $1 WHERE codigo = $2';
    await pool.query(query, [description, codigo]);
  },

  upsertProductBulto: async (codigo, unidadesBulto, tipoBulto = null) => {
    const cleanCode = String(codigo || '').trim();
    if (!cleanCode) {
      throw new Error('El código de producto es obligatorio.');
    }

    const rawTipo = tipoBulto !== null && tipoBulto !== undefined ? String(tipoBulto).trim().toUpperCase() : '';
    const cleanTipo = rawTipo === 'PACK' ? 'PACK' : (rawTipo === 'CAJA' ? 'CAJA' : null);

    if (unidadesBulto === null || unidadesBulto === undefined || unidadesBulto === '') {
      await pool.query('DELETE FROM product_bultos WHERE codigo = $1', [cleanCode]);
      return { codigo: cleanCode, unidades_bulto: null, tipo_bulto: null };
    }

    const parsed = parseInt(String(unidadesBulto), 10);
    if (isNaN(parsed) || parsed < 2) {
      await pool.query('DELETE FROM product_bultos WHERE codigo = $1', [cleanCode]);
      return { codigo: cleanCode, unidades_bulto: null, tipo_bulto: null };
    }

    await pool.query(
      `INSERT INTO product_bultos (codigo, unidades_bulto, tipo_bulto, updated_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (codigo) DO UPDATE SET
         unidades_bulto = EXCLUDED.unidades_bulto,
         tipo_bulto = COALESCE(EXCLUDED.tipo_bulto, product_bultos.tipo_bulto),
         updated_at = CURRENT_TIMESTAMP`,
      [cleanCode, parsed, cleanTipo]
    );
    return { codigo: cleanCode, unidades_bulto: parsed, tipo_bulto: cleanTipo || 'CAJA' };
  },

  clearAll: async () => {
    verifiedExtractions.clear();
    await pool.withTransaction(async (client) => {
      await client.query('DELETE FROM commercial_actions');
      await client.query('DELETE FROM extractions');
    });
    console.log('Database extractions and actions cleared atomically');
  },

  mergeExtractions: async (extractionIds) => {
    if (!Array.isArray(extractionIds) || extractionIds.length < 2) {
      throw new Error('Debe seleccionar al menos 2 extracciones para fusionar.');
    }

    return await pool.withTransaction(async (client) => {
      // 1. Get metadata of extractions to be merged
      const extRes = await client.query(
        'SELECT * FROM extractions WHERE id = ANY($1::int[]) ORDER BY timestamp ASC',
        [extractionIds]
      );
      if (!extRes.rows || extRes.rows.length === 0) {
        throw new Error('No se encontraron las extracciones especificadas.');
      }

      const firstExt = extRes.rows[0];
      const lastExt = extRes.rows[extRes.rows.length - 1];
      const startDate = firstExt.start_date;
      const endDate = lastExt.end_date;

      // 2. Fetch all commercial actions for these extractions with current catalog data
      const actionsRes = await client.query(`
        SELECT 
          ca.*,
          ci.price_amount AS catalog_price,
          ci.current_quantity AS catalog_stock,
          ci.loyalty_description AS catalog_desc
        FROM commercial_actions ca
        LEFT JOIN catalog_items ci ON ci.item_id = TRIM(ca.codigo)
        WHERE ca.extraction_id = ANY($1::int[]) 
        ORDER BY ca.id ASC
      `, [extractionIds]);

      // 3. Deduplicate by codigo
      const uniqueMap = new Map();
      for (const item of actionsRes.rows) {
        const code = (item.codigo || '').toString().trim();
        if (!code) continue;

        if (item.catalog_price !== null && item.catalog_price !== undefined) {
          const numPrice = parseFloat(item.catalog_price);
          if (!isNaN(numPrice) && numPrice > 0) {
            item.precio_fidelizado = String(numPrice.toFixed(2)).replace('.', ',');
          }
        }
        if (item.catalog_stock !== null && item.catalog_stock !== undefined) {
          item.stock = Math.max(0, Math.round(item.catalog_stock));
        }
        if (item.catalog_desc && (!item.articulo || item.articulo === item.codigo)) {
          item.articulo = item.catalog_desc;
        }

        if (!uniqueMap.has(code)) {
          uniqueMap.set(code, { ...item });
        } else {
          const existing = uniqueMap.get(code);
          let bestPrice = existing.precio_fidelizado;
          if ((!bestPrice || bestPrice === '0,00' || bestPrice === '0') && item.precio_fidelizado && item.precio_fidelizado !== '0,00') {
            bestPrice = item.precio_fidelizado;
          }

          const currentCant = parseInt(existing.cantidades || '0');
          const newCant = parseInt(item.cantidades || '0');
          let bestCant = existing.cantidades;
          if (newCant > 0 && (currentCant === 0 || newCant < currentCant)) {
            bestCant = item.cantidades;
          }

          uniqueMap.set(code, {
            ...existing,
            combo: item.combo || existing.combo,
            precio_fidelizado: bestPrice,
            cantidades: bestCant,
            stock: Math.max(existing.stock || 0, item.stock || 0)
          });
        }
      }

      const deduplicatedItems = Array.from(uniqueMap.values());

      // 4. Create new merged extraction entry
      const insertExtQuery = `
        INSERT INTO extractions (status, start_date, end_date, items_count) 
        VALUES ($1, $2, $3, $4) 
        RETURNING id
      `;
      const newExtRes = await client.query(insertExtQuery, ['completed', startDate, endDate, deduplicatedItems.length]);
      const newId = newExtRes.rows[0].id;

      // 5. Insert deduplicated items into commercial_actions under newId
      for (const item of deduplicatedItems) {
        const insertActionQuery = `
          INSERT INTO commercial_actions 
          (extraction_id, codigo, articulo, combo, precio_fidelizado, fecha_desde, fecha_hasta, cantidades, stock) 
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        `;
        await client.query(insertActionQuery, [
          newId,
          item.codigo,
          item.articulo,
          item.combo,
          item.precio_fidelizado,
          item.fecha_desde,
          item.fecha_hasta,
          item.cantidades,
          item.stock || 0
        ]);
      }

      // 6. Delete old commercial actions and old extractions
      await client.query('DELETE FROM commercial_actions WHERE extraction_id = ANY($1::int[])', [extractionIds]);
      await client.query('DELETE FROM extractions WHERE id = ANY($1::int[])', [extractionIds]);

      console.log(`[DB] Extracciones ${extractionIds.join(', ')} fusionadas exitosamente en la nueva Extracción #${newId} con ${deduplicatedItems.length} ítems.`);
      return { mergedExtractionId: newId, itemsCount: deduplicatedItems.length };
    });
  }
};

