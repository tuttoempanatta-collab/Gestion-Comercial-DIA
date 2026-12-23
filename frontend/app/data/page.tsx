'use client'

import { useState, useEffect, useMemo } from 'react'
import { Search, FileSpreadsheet, FileJson, FileText, Calendar, Filter, Printer, Package, PackageX, Trash2, X, Download, Check, Pencil, ArrowUpDown, ArrowUp, ArrowDown, Copy, RefreshCw, Loader2 } from 'lucide-react'
import { generatePosters, PosterData } from '@/lib/posterGenerator'
import { BultoType, calculateBoxPricing, getBultoLabel, parsePriceNumber, WalletPromo } from '@/lib/bultoPricing'
import { Smartphone, CreditCard, Wallet, Info } from 'lucide-react'
import { API_URL } from '@/lib/api'


const PROMOS: WalletPromo[] = [
  { id: 'mp', name: 'Mercado Pago', day: 'Miércoles', discount: 0.10, condition: 'Sin tope de reintegro' },
  { id: 'pp', name: 'Personal Pay', day: 'Jueves', discount: 0.15, condition: 'Sin tope de reintegro' },
  { id: 'modo', name: 'MODO', day: 'Viernes/Sábado', discount: 0.20, condition: 'Mín. $35.000 / Tope $20.000', minPurchase: 35000, maxRebate: 20000 },
  { id: 'nx', name: 'NaranjaX', day: 'Martes', discount: 0.25, condition: 'Tope $10.000/mes', maxRebate: 10000 },
  { id: 'bna', name: 'Banco Nación', day: 'L-V', discount: 0.05, condition: 'Tope $5.000/sem', maxRebate: 5000 },
  { id: 'columbia', name: 'Banco Columbia', day: 'Lun/Vie', discount: 0.20, condition: 'Tope $10.000/trans', maxRebate: 10000 },
  { id: 'hipo', name: 'Hipotecario', day: 'Domingo', discount: 0.25, condition: 'Segmento Black' },
  { id: 'cdni', name: 'Cuenta DNI', day: 'Lunes', discount: 0.10, condition: 'Según vigencia' },
  { id: 'anses', name: 'ANSES', day: 'Lunes', discount: 0.10, condition: 'Tope $2.000/trans', maxRebate: 2000 },
];

const DAYS = ['Todos', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function calculateFinalPrice(priceStr: string | number | null | undefined, combo: string | null | undefined): number {
  const price = parsePriceNumber(priceStr);
  if (price <= 0) return 0;
  if (!combo) return price;
  const text = String(combo).toLowerCase();
  const secMatch = text.match(/2d[oa]\s+al\s+(\d+)/);
  if (secMatch) {
    const discount = parseInt(secMatch[1]);
    return (price + (price * (1 - discount / 100))) / 2;
  }
  const nxmMatch = text.match(/(\d+)x(\d+)/);
  if (nxmMatch) {
    const n = parseInt(nxmMatch[1]);
    const m = parseInt(nxmMatch[2]);
    return (price * m) / n;
  }
  const pctMatch = text.match(/(\d+)\s*%/);
  if (pctMatch) {
    const discount = parseInt(pctMatch[1]);
    return price * (1 - discount / 100);
  }
  const fixedMatch = text.match(/llevando\s+\d+[:\s]+\$?\s*(\d+)/);
  if (fixedMatch) {
    return parseFloat(fixedMatch[1]);
  }
  return price;
}

export function formatCurrency(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '$ 0,00';
  let num = typeof value === 'number' 
    ? value 
    : parseFloat(String(value).replace(/\$/g, '').replace(/\./g, '').replace(',', '.').trim());
  if (isNaN(num)) return '$ 0,00';
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: 2
  }).format(num);
}

export function isSinOferta(combo: string | null | undefined): boolean {
  if (!combo) return true;
  const trimmed = String(combo).trim().toUpperCase();
  return trimmed === '' || trimmed === 'N/A' || trimmed === '-' || trimmed === 'SIN COMBO';
}

export function parseDate(str: string | null | undefined): Date | null {
  if (!str) return null;
  const parts = String(str).split('/');
  if (parts.length !== 3) return null;
  const [d, m, y] = parts.map(Number);
  if (isNaN(d) || isNaN(m) || isNaN(y)) return null;
  return new Date(y, m - 1, d);
}

export function parseCodeList(input: string): string[] {
  if (!input) return [];
  const tokens = input
    .split(/[\r\n,;\s\t]+/)
    .map(t => t.trim())
    .filter(t => t.length > 0 && /^\d+$/.test(t));
  return Array.from(new Set(tokens));
}

export default function DataPage() {
  const [history, setHistory] = useState<any[]>([])
  const [selectedExtraction, setSelectedExtraction] = useState<number | null>(null)
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<Set<number>>(new Set())
  const [data, setData] = useState<any[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(true)
  const [isLoadingData, setIsLoadingData] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [codeListInput, setCodeListInput] = useState('')
  const [codeListFilter, setCodeListFilter] = useState<string[]>([])
  const [isCodeListModalOpen, setIsCodeListModalOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [showOutOfStock, setShowOutOfStock] = useState(true)
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null)
  const [posterMode, setPosterMode] = useState<'unit' | 'box'>('unit')
  const [bultoDrafts, setBultoDrafts] = useState<Record<string, { pack?: string; caja?: string }>>({})
  const [savingBultoCode, setSavingBultoCode] = useState<string | null>(null)
  const [savedBultoCode, setSavedBultoCode] = useState<string | null>(null)
  const [previewSummary, setPreviewSummary] = useState<{ boxCount: number; unitCount: number } | null>(null)

  const toggleHistorySelection = (e: React.MouseEvent, id: number) => {
    e.stopPropagation()
    const next = new Set(selectedHistoryIds)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    setSelectedHistoryIds(next)
  }

  const handleUnifyExtractions = async () => {
    if (selectedHistoryIds.size < 2) {
      alert('Por favor selecciona al menos 2 extracciones para unificar.')
      return
    }
    const ids = Array.from(selectedHistoryIds)
    try {
      const res = await fetch(API_URL('/api/extractions/merge'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extractionIds: ids })
      })

      const responseText = await res.text()
      let result: any = null
      try {
        result = JSON.parse(responseText)
      } catch (jsonErr) {
        console.warn('[Unify] Backend response non-JSON, fallback active')
      }

      if (res.ok && result && result.mergedExtractionId) {
        const newId = result.mergedExtractionId
        setSelectedHistoryIds(new Set())
        await loadHistory()
        setSelectedExtraction(newId)
        alert(`🎉 ¡Extracciones fusionadas en un solo archivo! Se combinaron ${result.itemsCount} artículos en la Extracción Única #${newId}.`)
        return
      }

      // Fallback: client-side unification
      const results = await Promise.all(ids.map(id => 
        fetch(API_URL(`/api/data/${id}`)).then(r => r.json())
      ))
      const allRows = results.flat().filter(Boolean)
      const map = new Map<string, any>()
      for (const item of allRows) {
        if (!item.codigo) continue
        if (!map.has(item.codigo)) {
          map.set(item.codigo, item)
        } else {
          const existing = map.get(item.codigo)
          map.set(item.codigo, {
            ...existing,
            articulo: item.articulo && item.articulo !== item.codigo ? item.articulo : existing.articulo,
            precio_fidelizado: item.precio_fidelizado !== '0,00' ? item.precio_fidelizado : existing.precio_fidelizado,
            stock: Math.max(existing.stock || 0, item.stock || 0)
          })
        }
      }
      const unifiedList = Array.from(map.values())
      setData(unifiedList)
      setSelectedExtraction(null)
      setSelectedIds(new Set())
      alert(`🎉 ¡Extracciones unificadas en vista! Se combinaron ${unifiedList.length} artículos de ${ids.length} etapas.`)
    } catch (e: any) {
      alert(`Error unificando extracciones: ${e.message}`)
    }
  }



  
  const [selectedDay, setSelectedDay] = useState('Todos')
  const [selectedPromoId, setSelectedPromoId] = useState<string | null>(null)
  const [enrichmentStatus, setEnrichmentStatus] = useState<any>(null)
  
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editValue, setEditValue] = useState('')
  const [editCode, setEditCode] = useState('')
  const [editUnits, setEditUnits] = useState('')
  const [editPrice, setEditPrice] = useState('')
  const [editFinalPrice, setEditFinalPrice] = useState('')
  const [editCombo, setEditCombo] = useState('')
  const [selectedCombo, setSelectedCombo] = useState('')
  const [dateFilterStart, setDateFilterStart] = useState('')
  const [dateFilterEnd, setDateFilterEnd] = useState('')
  const [exactStartMatch, setExactStartMatch] = useState(false)
  const [exactEndMatch, setExactEndMatch] = useState(false)
  const [sortColumn, setSortColumn] = useState<string | null>(null)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  const handleSort = (colKey: string) => {
    if (sortColumn === colKey) {
      if (sortDirection === 'asc') {
        setSortDirection('desc')
      } else {
        setSortColumn(null)
        setSortDirection('asc')
      }
    } else {
      setSortColumn(colKey)
      setSortDirection('asc')
    }
  }

  const [promoFilterMode, setPromoFilterMode] = useState<'all' | 'with_promo' | 'direct_price'>('all')
  const [isCopiedCodes, setIsCopiedCodes] = useState(false)
  const [openPopover, setOpenPopover] = useState<string | null>(null)
  const [columnFilters, setColumnFilters] = useState<{
    stockMode: 'all' | 'in_stock' | 'out_of_stock';
    stockMin: string;
    stockMax: string;
    selectedCombos: string[];
    precioMin: string;
    precioMax: string;
    finalMin: string;
    finalMax: string;
    dateDesde: string;
    dateHasta: string;
  }>({
    stockMode: 'all',
    stockMin: '',
    stockMax: '',
    selectedCombos: [],
    precioMin: '',
    precioMax: '',
    finalMin: '',
    finalMax: '',
    dateDesde: '',
    dateHasta: ''
  })

  const handleClearAllFilters = () => {
    setSearchTerm('');
    setCodeListFilter([]);
    setCodeListInput('');
    setSelectedCombo('');
    setPromoFilterMode('all');
    setDateFilterStart('');
    setDateFilterEnd('');
    setExactStartMatch(false);
    setExactEndMatch(false);
    setShowOutOfStock(false);
    setColumnFilters({
      stockMode: 'all',
      stockMin: '',
      stockMax: '',
      selectedCombos: [],
      precioMin: '',
      precioMax: '',
      finalMin: '',
      finalMax: '',
      dateDesde: '',
      dateHasta: ''
    });
    setOpenPopover(null);
  };

  const clearColumnFilter = (colKey: string) => {
    if (colKey === 'producto') setSearchTerm('');
    if (colKey === 'codeList') {
      setCodeListFilter([]);
      setCodeListInput('');
    }
    if (colKey === 'combo') {
      setSelectedCombo('');
      setColumnFilters(f => ({ ...f, selectedCombos: [] }));
      if (promoFilterMode !== 'all') setPromoFilterMode('all');
    }
    if (colKey === 'stock') {
      setShowOutOfStock(false);
      setColumnFilters(f => ({ ...f, stockMode: 'all', stockMin: '', stockMax: '' }));
    }
    if (colKey === 'desde') {
      setDateFilterStart('');
      setColumnFilters(f => ({ ...f, dateDesde: '' }));
    }
    if (colKey === 'hasta') {
      setDateFilterEnd('');
      setColumnFilters(f => ({ ...f, dateHasta: '' }));
    }
    if (colKey === 'precio') {
      setColumnFilters(f => ({ ...f, precioMin: '', precioMax: '' }));
    }
    if (colKey === 'final') {
      setColumnFilters(f => ({ ...f, finalMin: '', finalMax: '' }));
    }
  };


  const handleUpdateRecord = (id: number) => {
    const oldData = [...data];
    setData(prev => prev.map(item => 
      item.id === id 
        ? { ...item, articulo: editValue, codigo: editCode, cantidades: editUnits, precio_fidelizado: editPrice, precio_final: editFinalPrice, combo: editCombo } 
        : item
    ));

    fetch(API_URL(`/api/data/${id}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        articulo: editValue, 
        codigo: editCode, 
        cantidades: editUnits, 
        precio_fidelizado: editPrice,
        precio_final: editFinalPrice,
        combo: editCombo
      })
    })
    .then(async res => {
      const text = await res.text();
      let responseData;
      try {
        responseData = JSON.parse(text);
      } catch (e) {
        throw new Error(`Respuesta no-JSON: ${text.substring(0, 100)}`);
      }

      if (!res.ok) {
        throw new Error(responseData.error || `Error ${res.status}`);
      }
      return responseData;
    })
    .then(() => {
      setEditingId(null);
    })
    .catch(err => {
      console.error('[Update Error Details]:', err);
      setData(oldData); // Rollback
      alert(`No se pudo guardar. Detalle: ${err.message}`);
    });
  }

  const handleEditStart = (item: any) => {
    setEditingId(item.id)
    setEditValue(item.articulo)
    setEditCode(item.codigo)
    setEditUnits(item.cantidades || '')
    setEditCombo(item.combo || '')
    const raw = String(item.precio_fidelizado || '0').replace(',', '.')
    setEditPrice(isNaN(parseFloat(raw)) ? '0' : String(parseFloat(raw)))
    const finalPriceVal = item.precio_final !== null && item.precio_final !== undefined && item.precio_final !== ''
      ? item.precio_final
      : calculateFinalPrice(item.precio_fidelizado || '0', item.combo || '');
    const rawFinal = String(finalPriceVal).replace(',', '.')
    setEditFinalPrice(isNaN(parseFloat(rawFinal)) ? '0' : String(parseFloat(rawFinal)))
  }

  const handleDeleteRecord = (id: number) => {
    if (confirm('¿Eliminar este artículo de la lista?')) {
      fetch(API_URL(`/api/data/${id}`), { method: 'DELETE' })
      .then(() => {
        setData(prev => prev.filter(item => item.id !== id))
      })
    }
  }

  const handleEnrichDescriptions = () => {
    const codes = data.map(item => item.codigo);
    if (codes.length === 0) return;

    fetch(API_URL('/api/enrich'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codes })
    })
    .then(res => res.json())
    .then(res => {
      alert(`Iniciando enriquecimiento de ${res.count} artículos desde IET.`);
      startEnrichmentPolling();
    });
  }

  const startEnrichmentPolling = () => {
    const interval = setInterval(() => {
      fetch(API_URL('/api/enrich/status'))
        .then(res => res.json())
        .then(status => {
          setEnrichmentStatus(status);
          if (status.status === 'completed' || status.status === 'failed') {
            clearInterval(interval);
            if (status.status === 'completed') {
              // Reload data to show new descriptions
              if (selectedExtraction) {
                fetch(API_URL(`/api/data/${selectedExtraction}`))
                  .then(res => res.json())
                  .then(setData)
              }
            }
          }
        });
    }, 2000);
  }

  useEffect(() => {
    let targetId: number | null = null;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlId = params.get('id') || params.get('extractionId');
      if (urlId && !isNaN(parseInt(urlId))) {
        targetId = parseInt(urlId);
      }
    }
    loadHistory(targetId);
  }, []);

  const loadHistory = async (targetIdToSelect?: number | null) => {
    setIsLoadingHistory(true);
    setHistoryError(null);
    try {
      const res = await fetch(API_URL('/api/history'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const result = await res.json();
      const historyList = Array.isArray(result) ? result : [];
      setHistory(historyList);

      if (historyList.length > 0) {
        if (targetIdToSelect && historyList.some(r => r.id === targetIdToSelect)) {
          setSelectedExtraction(targetIdToSelect);
        } else if (!selectedExtraction) {
          // Auto-select latest extraction by default
          setSelectedExtraction(historyList[0].id);
        }
      }
    } catch (err: any) {
      console.warn('[loadHistory Warning]:', err?.message);
      setHistoryError('Error conectando con el servidor. Reintentando...');
      // Auto-retry once after 2.5s (useful if backend Render is warming up)
      setTimeout(async () => {
        try {
          const retryRes = await fetch(API_URL('/api/history'));
          if (retryRes.ok) {
            const retryResult = await retryRes.json();
            const retryList = Array.isArray(retryResult) ? retryResult : [];
            setHistory(retryList);
            setHistoryError(null);
            if (retryList.length > 0) {
              if (targetIdToSelect && retryList.some(r => r.id === targetIdToSelect)) {
                setSelectedExtraction(targetIdToSelect);
              } else if (!selectedExtraction) {
                setSelectedExtraction(retryList[0].id);
              }
            }
          }
        } catch (retryErr) {
          setHistoryError('No se pudo conectar con el servidor.');
        } finally {
          setIsLoadingHistory(false);
        }
      }, 2500);
      return;
    } finally {
      setIsLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (selectedExtraction) {
      setIsLoadingData(true);
      fetch(API_URL(`/api/data/${selectedExtraction}`))
        .then(res => res.json())
        .then(result => {
          const items = Array.isArray(result) ? result : [];
          setData(items);
          // If items don't have stock registered (stock <= 0 for all items),
          // ensure showOutOfStock = true so they are not hidden!
          const hasPositiveStock = items.some(it => Number(it.stock || 0) > 0);
          if (!hasPositiveStock) {
            setShowOutOfStock(true);
          }
        })
        .catch(err => {
          console.error('[Fetch Extraction Data Error]:', err);
          setData([]);
        })
        .finally(() => {
          setIsLoadingData(false);
        });
      setSelectedIds(new Set());
    } else {
      setData([]);
      setIsLoadingData(false);
    }
  }, [selectedExtraction]);

  const handleResetSystem = () => {
    if (confirm('⚠️ ¿BORRAR TODO? Se eliminarán todas las extracciones y las descripciones oficiales guardadas. Tendrás que empezar de cero.')) {
      fetch(API_URL('/api/system/reset'), { method: 'POST' })
        .then(() => {
          setSelectedExtraction(null)
          setData([])
          setHistory([])
          setEnrichmentStatus(null)
          alert('Sistema reiniciado. Todo borrado.')
          loadHistory()
        })
    }
  }

  const handleDeleteExtraction = (e: React.MouseEvent, id: number) => {
    e.stopPropagation()
    if (confirm('¿Estás seguro de que deseas eliminar esta extracción?')) {
      fetch(API_URL(`/api/extraction/${id}`), { method: 'DELETE' })
        .then(() => {
          if (selectedExtraction === id) setSelectedExtraction(null)
          loadHistory()
        })
    }
  }

  const comboStats = useMemo(() => {
    let sinOfertaCount = 0;
    const counts = new Map<string, number>();
    for (const item of data) {
      if (isSinOferta(item.combo)) {
        sinOfertaCount++;
      } else {
        const c = String(item.combo).trim();
        counts.set(c, (counts.get(c) || 0) + 1);
      }
    }
    return { sinOfertaCount, counts };
  }, [data]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchTerm) count++;
    if (codeListFilter.length > 0) count++;
    if (promoFilterMode !== 'all') count++;
    if (selectedCombo) count++;
    if (dateFilterStart || columnFilters.dateDesde) count++;
    if (dateFilterEnd || columnFilters.dateHasta) count++;
    if (showOutOfStock || columnFilters.stockMode !== 'all' || columnFilters.stockMin || columnFilters.stockMax) count++;
    if (columnFilters.selectedCombos.length > 0) count++;
    if (columnFilters.precioMin || columnFilters.precioMax) count++;
    if (columnFilters.finalMin || columnFilters.finalMax) count++;
    return count;
  }, [searchTerm, codeListFilter, promoFilterMode, selectedCombo, dateFilterStart, dateFilterEnd, showOutOfStock, columnFilters]);

  const filteredData = useMemo(() => {
    return data.filter(item => {
      // 1. Búsqueda por texto (nombre o código)
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchesName = (item.articulo || '').toLowerCase().includes(term);
        const matchesCode = String(item.codigo || '').toLowerCase().includes(term);
        if (!matchesName && !matchesCode) return false;
      }

      // 1.1 Filtro por Lista Masiva de Códigos
      if (codeListFilter.length > 0) {
        const itemCodeStr = String(item.codigo || '').trim();
        const itemCodeNum = parseInt(itemCodeStr);
        const match = codeListFilter.some(c => c === itemCodeStr || (!isNaN(itemCodeNum) && parseInt(c) === itemCodeNum));
        if (!match) return false;
      }

      // 2. Modo de Promoción (Todas vs Con Oferta vs Promociones Semanales Directas / N/A)
      const sinOferta = isSinOferta(item.combo);
      if (promoFilterMode === 'with_promo' && sinOferta) return false;
      if (promoFilterMode === 'direct_price' && !sinOferta) return false;

      // 3. Dropdown de combo en toolbar
      if (selectedCombo) {
        if (selectedCombo === '__SIN_COMBO__') {
          if (!sinOferta) return false;
        } else if (!item.combo || !item.combo.includes(selectedCombo)) {
          return false;
        }
      }

      // 4. Multi-selección de combos desde el popover de columna
      if (columnFilters.selectedCombos.length > 0) {
        const matchesSelectedCombos = columnFilters.selectedCombos.some(c => {
          if (c === '__SIN_COMBO__') return sinOferta;
          return item.combo && (item.combo === c || item.combo.includes(c));
        });
        if (!matchesSelectedCombos) return false;
      }

      // 5. Filtro de Stock
      const stockNum = Number(item.stock || 0);
      if (!showOutOfStock && stockNum <= 0) return false;
      if (columnFilters.stockMode === 'in_stock' && stockNum <= 0) return false;
      if (columnFilters.stockMode === 'out_of_stock' && stockNum > 0) return false;
      if (columnFilters.stockMin !== '' && stockNum < parseFloat(columnFilters.stockMin)) return false;
      if (columnFilters.stockMax !== '' && stockNum > parseFloat(columnFilters.stockMax)) return false;

      // 6. Filtro de Fechas
      const effectiveDateStart = columnFilters.dateDesde || dateFilterStart;
      const effectiveDateEnd = columnFilters.dateHasta || dateFilterEnd;
      if (effectiveDateStart || effectiveDateEnd) {
        const itemStart = parseDate(item.fecha_desde);
        const itemEnd = parseDate(item.fecha_hasta);
        
        if (effectiveDateStart) {
          if (exactStartMatch) {
            const [fYear, fMonth, fDay] = effectiveDateStart.split('-');
            const formattedFilterStart = `${fDay}/${fMonth}/${fYear}`;
            if (item.fecha_desde !== formattedFilterStart) return false;
          } else {
            const filterStart = new Date(effectiveDateStart + 'T00:00:00');
            if (itemEnd && itemEnd < filterStart) return false;
          }
        }

        if (effectiveDateEnd) {
          if (exactEndMatch) {
            const [fYear, fMonth, fDay] = effectiveDateEnd.split('-');
            const formattedFilterEnd = `${fDay}/${fMonth}/${fYear}`;
            if (item.fecha_hasta !== formattedFilterEnd) return false;
          } else {
            const filterEnd = new Date(effectiveDateEnd + 'T23:59:59');
            if (itemStart && itemStart > filterEnd) return false;
          }
        }
      }

      // 7. Filtro de Precio Base
      const numPrecio = parseFloat(String(item.precio_fidelizado || '0').replace(/\./g, '').replace(',', '.')) || 0;
      if (columnFilters.precioMin !== '' && numPrecio < parseFloat(columnFilters.precioMin)) return false;
      if (columnFilters.precioMax !== '' && numPrecio > parseFloat(columnFilters.precioMax)) return false;

      // 8. Filtro de Precio Final
      const finalPriceVal = item.precio_final !== null && item.precio_final !== undefined && item.precio_final !== ''
        ? parseFloat(String(item.precio_final).replace(',', '.'))
        : calculateFinalPrice(item.precio_fidelizado, item.combo);
      const numFinal = finalPriceVal || 0;
      if (columnFilters.finalMin !== '' && numFinal < parseFloat(columnFilters.finalMin)) return false;
      if (columnFilters.finalMax !== '' && numFinal > parseFloat(columnFilters.finalMax)) return false;

      return true;
    });
  }, [
    data, 
    searchTerm, 
    codeListFilter,
    promoFilterMode, 
    selectedCombo, 
    showOutOfStock, 
    dateFilterStart, 
    dateFilterEnd, 
    exactStartMatch, 
    exactEndMatch, 
    columnFilters
  ]);

  const sortedAndFilteredData = useMemo(() => {
    let result = [...filteredData];
    if (!sortColumn) return result;

    return result.sort((a, b) => {
      let valA: any = '';
      let valB: any = '';

      if (sortColumn === 'producto') {
        const strA = (a.articulo || a.codigo || '').toString();
        const strB = (b.articulo || b.codigo || '').toString();
        const comp = strA.localeCompare(strB, 'es', { numeric: true, sensitivity: 'base' });
        return sortDirection === 'asc' ? comp : -comp;
      } else if (sortColumn === 'desde') {
        const parseDateMs = (dStr: string) => {
          if (!dStr) return 0;
          const parts = dStr.split('/');
          if (parts.length === 3) return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`).getTime();
          return new Date(dStr).getTime() || 0;
        };
        valA = parseDateMs(a.fecha_desde);
        valB = parseDateMs(b.fecha_desde);
      } else if (sortColumn === 'hasta') {
        const parseDateMs = (dStr: string) => {
          if (!dStr) return 0;
          const parts = dStr.split('/');
          if (parts.length === 3) return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`).getTime();
          return new Date(dStr).getTime() || 0;
        };
        valA = parseDateMs(a.fecha_hasta);
        valB = parseDateMs(b.fecha_hasta);
      } else if (sortColumn === 'stock') {
        valA = Number(a.stock || 0);
        valB = Number(b.stock || 0);
      } else if (sortColumn === 'combo') {
        const strA = (a.combo || 'N/A').toString();
        const strB = (b.combo || 'N/A').toString();
        const comp = strA.localeCompare(strB, 'es', { numeric: true, sensitivity: 'base' });
        return sortDirection === 'asc' ? comp : -comp;
      } else if (sortColumn === 'precio') {
        valA = parseFloat(String(a.precio_fidelizado || '0').replace(/\./g, '').replace(',', '.')) || 0;
        valB = parseFloat(String(b.precio_fidelizado || '0').replace(/\./g, '').replace(',', '.')) || 0;
      } else if (sortColumn === 'final') {
        const priceA = a.precio_final !== null && a.precio_final !== undefined && a.precio_final !== ''
          ? parseFloat(String(a.precio_final).replace(',', '.'))
          : calculateFinalPrice(a.precio_fidelizado, a.combo);
        const priceB = b.precio_final !== null && b.precio_final !== undefined && b.precio_final !== ''
          ? parseFloat(String(b.precio_final).replace(',', '.'))
          : calculateFinalPrice(b.precio_fidelizado, b.combo);
        valA = priceA || 0;
        valB = priceB || 0;
      }

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredData, sortColumn, sortDirection]);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | 'all'>(50);

  // Reset to page 1 whenever filters or sorting change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, codeListFilter, promoFilterMode, selectedCombo, dateFilterStart, dateFilterEnd, exactStartMatch, exactEndMatch, columnFilters, sortColumn, sortDirection, selectedExtraction]);

  const totalPages = useMemo(() => {
    if (pageSize === 'all') return 1;
    return Math.max(1, Math.ceil(sortedAndFilteredData.length / pageSize));
  }, [sortedAndFilteredData.length, pageSize]);

  const paginatedData = useMemo(() => {
    if (pageSize === 'all') return sortedAndFilteredData;
    const start = (currentPage - 1) * pageSize;
    return sortedAndFilteredData.slice(start, start + pageSize);
  }, [sortedAndFilteredData, currentPage, pageSize]);

  const handleCopyFilteredCodes = () => {
    let targetItems = sortedAndFilteredData;
    if (selectedIds.size > 0) {
      targetItems = sortedAndFilteredData.filter(item => selectedIds.has(item.id));
    }

    const codes = Array.from(new Set(targetItems.map(item => String(item.codigo).trim()).filter(Boolean)));
    if (codes.length === 0) {
      alert('No hay códigos para copiar.');
      return;
    }

    const textToCopy = codes.join('\n');
    const fallbackCopy = (text: string) => {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.left = '-999999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        document.execCommand('copy');
        setIsCopiedCodes(true);
        setTimeout(() => setIsCopiedCodes(false), 2500);
      } catch (err) {
        alert('No se pudo copiar automáticamente.');
      }
      document.body.removeChild(textArea);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textToCopy)
        .then(() => {
          setIsCopiedCodes(true);
          setTimeout(() => setIsCopiedCodes(false), 2500);
        })
        .catch(() => {
          fallbackCopy(textToCopy);
        });
    } else {
      fallbackCopy(textToCopy);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === sortedAndFilteredData.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(sortedAndFilteredData.map(item => item.id)))
    }
  }


  const toggleSelectItem = (id: number) => {
    const newSelected = new Set(selectedIds)
    if (newSelected.has(id)) {
      newSelected.delete(id)
    } else {
      newSelected.add(id)
    }
    setSelectedIds(newSelected)
  }

  const selectByCombo = (combo: string) => {
    const itemsWithCombo = filteredData.filter(item => item.combo === combo).map(item => item.id)
    setSelectedIds(new Set([...Array.from(selectedIds), ...itemsWithCombo]))
  }

  const deduplicateByCode = (items: any[]) => {
    const seen = new Set<string>();
    return items.filter(item => {
      if (!item.codigo) return true;
      if (seen.has(item.codigo)) return false;
      seen.add(item.codigo);
      return true;
    });
  };

  const getEffectiveBulto = (item: any): { units: number; type: BultoType } => {
    const cleanCode = String(item?.codigo || '').trim();
    const draft = cleanCode ? bultoDrafts[cleanCode] : undefined;
    if (draft?.pack !== undefined) {
      const p = parseInt(String(draft.pack).trim(), 10);
      if (!isNaN(p) && p >= 2) return { units: p, type: 'PACK' };
    }
    if (draft?.caja !== undefined) {
      const c = parseInt(String(draft.caja).trim(), 10);
      if (!isNaN(c) && c >= 2) return { units: c, type: 'CAJA' };
    }
    const dbUnits = Number(item?.unidades_bulto) || 0;
    if (dbUnits >= 2) {
      return { units: dbUnits, type: getBultoLabel(item?.tipo_bulto) };
    }
    return { units: 0, type: 'CAJA' };
  };

  const handleSaveBulto = async (codigo: string, nextValue: number | null, nextType: BultoType | null) => {
    const cleanCode = String(codigo || '').trim();
    if (!cleanCode) return;

    const normalizedType = nextValue !== null && nextValue >= 2 ? (nextType || 'CAJA') : null;
    const normalizedUnits = nextValue !== null && nextValue >= 2 ? nextValue : null;

    const previousData = [...data];
    setData(prev =>
      prev.map(item =>
        String(item.codigo || '').trim() === cleanCode
          ? { ...item, unidades_bulto: normalizedUnits, tipo_bulto: normalizedType }
          : item
      )
    );
    setBultoDrafts(prev => {
      const copy = { ...prev };
      delete copy[cleanCode];
      return copy;
    });
    if (normalizedUnits !== null && normalizedUnits >= 2) {
      setPosterMode('box');
    }

    setSavingBultoCode(cleanCode);
    try {
      const res = await fetch(API_URL(`/api/products/${encodeURIComponent(cleanCode)}/bulto`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unidades_bulto: normalizedUnits, tipo_bulto: normalizedType }),
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }
      setSavedBultoCode(cleanCode);
      setTimeout(() => {
        setSavedBultoCode(curr => (curr === cleanCode ? null : curr));
      }, 1500);
    } catch (e: any) {
      setData(previousData);
      alert(`No se pudo guardar la cantidad del bulto: ${e.message}`);
    } finally {
      setSavingBultoCode(curr => (curr === cleanCode ? null : curr));
    }
  };

  const commitBultoColumn = (row: any, columnType: BultoType) => {
    const cleanCode = String(row?.codigo || '').trim();
    if (!cleanCode) return;
    const draftKey = columnType === 'PACK' ? 'pack' : 'caja';
    const rawDraft = bultoDrafts[cleanCode]?.[draftKey];
    if (rawDraft === undefined) return;

    const trimmed = String(rawDraft).trim();
    const parsed = trimmed === '' ? null : parseInt(trimmed, 10);
    const validUnits = parsed !== null && !isNaN(parsed) && parsed >= 2 ? parsed : null;

    const savedUnits = Number(row?.unidades_bulto) || 0;
    const savedType: BultoType | null = savedUnits >= 2 ? getBultoLabel(row?.tipo_bulto) : null;

    if (validUnits === null) {
      if (savedType === columnType) {
        handleSaveBulto(cleanCode, null, null);
      } else {
        setBultoDrafts(prev => {
          const entry = { ...(prev[cleanCode] || {}) };
          delete entry[draftKey];
          const copy = { ...prev };
          if (Object.keys(entry).length === 0) {
            delete copy[cleanCode];
          } else {
            copy[cleanCode] = entry;
          }
          return copy;
        });
      }
      return;
    }

    handleSaveBulto(cleanCode, validUnits, columnType);
  };

  const buildPosterItems = (mode: 'unit' | 'box'): { items: PosterData[]; boxCount: number; unitCount: number } => {
    const selectedPromo = PROMOS.find(p => p.id === selectedPromoId);
    let boxCount = 0;
    let unitCount = 0;

    const selectedItems: PosterData[] = data.filter(item => selectedIds.has(item.id)).map(item => {
      const manualUnitVal =
        item.precio_final !== null && item.precio_final !== undefined && item.precio_final !== ''
          ? parsePriceNumber(item.precio_final)
          : null;
      const finalPrice =
        manualUnitVal !== null && manualUnitVal > 0
          ? manualUnitVal
          : calculateFinalPrice(item.precio_fidelizado, item.combo);
      const isLlevandoCombo = (item.combo || '').toLowerCase().includes('llevando');
      const effectiveBulto = getEffectiveBulto(item);

      if (mode === 'box' && effectiveBulto.units >= 2) {
        const boxInfo = calculateBoxPricing(
          item.precio_fidelizado,
          item.combo,
          effectiveBulto.units,
          manualUnitVal,
          selectedPromo
        );
        boxCount++;
        return {
          codigo: item.codigo,
          articulo: item.articulo,
          combo: item.combo,
          precioOriginal: item.precio_fidelizado,
          precioFinal: finalPrice,
          desde: item.fecha_desde,
          hasta: item.fecha_hasta,
          cashbackPrice: selectedPromo ? boxInfo.boxFinalPrice : undefined,
          cashbackLabel: selectedPromo?.name,
          cashbackCondition: selectedPromo?.condition,
          cashbackPercentage: selectedPromo ? `${Math.round(selectedPromo.discount * 100)}%` : undefined,
          cashbackDay: selectedPromo?.day,
          requiredUnits: isLlevandoCombo && item.cantidades ? parseInt(item.cantidades) : undefined,
          isBoxMode: true,
          boxUnits: boxInfo.units,
          boxPaidUnits: boxInfo.paidUnits,
          boxFreeUnits: boxInfo.freeUnits,
          boxOfferPrice: boxInfo.boxOfferPrice,
          boxFinalPrice: selectedPromo ? boxInfo.boxFinalPrice : undefined,
          boxUnitFinalPrice: boxInfo.unitFinalPrice,
          boxUnitOfferPrice: boxInfo.unitOfferPrice,
          boxCapApplied: boxInfo.capApplied,
          boxCapAmount: selectedPromo?.maxRebate,
          boxType: effectiveBulto.type,
          boxPromoSubtitle: boxInfo.promoSubLabel,
        };
      }

      unitCount++;
      return {
        codigo: item.codigo,
        articulo: item.articulo,
        combo: item.combo,
        precioOriginal: item.precio_fidelizado,
        precioFinal: finalPrice,
        desde: item.fecha_desde,
        hasta: item.fecha_hasta,
        cashbackPrice: selectedPromo ? finalPrice * (1 - selectedPromo.discount) : undefined,
        cashbackLabel: selectedPromo?.name,
        cashbackCondition: selectedPromo?.condition,
        cashbackPercentage: selectedPromo ? `${Math.round(selectedPromo.discount * 100)}%` : undefined,
        cashbackDay: selectedPromo?.day,
        requiredUnits: isLlevandoCombo && item.cantidades ? parseInt(item.cantidades) : undefined,
      };
    });

    const uniqueItems = deduplicateByCode(selectedItems);
    return { items: uniqueItems, boxCount, unitCount };
  };

  const handlePreviewPosters = (overrideMode?: 'unit' | 'box') => {
    let mode: 'unit' | 'box';
    if (overrideMode) {
      mode = overrideMode;
      setPosterMode(overrideMode);
    } else {
      const hasBoxSelected = data.some(item => selectedIds.has(item.id) && getEffectiveBulto(item).units >= 2);
      mode = hasBoxSelected ? 'box' : posterMode;
      if (hasBoxSelected && posterMode !== 'box') {
        setPosterMode('box');
      }
    }
    const { items: uniqueItems, boxCount, unitCount } = buildPosterItems(mode);
    setPreviewSummary({ boxCount, unitCount });
    const url = generatePosters(uniqueItems, true) as string
    setPdfPreviewUrl(url)
  }

  const handleDownloadPosters = () => {
    const { items: uniqueItems } = buildPosterItems(posterMode);
    generatePosters(uniqueItems, false)
  }

  const handleExport = (type: string) => {
    const listToExport = sortedAndFilteredData.length > 0 ? sortedAndFilteredData : data;
    if (listToExport.length === 0) {
      alert('No hay datos para exportar en esta vista.');
      return;
    }

    if (type === 'excel' || type === 'csv') {
      const headers = ['Codigo', 'Articulo', 'Combo', 'Precio Fidelizado', 'Precio Final', 'Fecha Desde', 'Fecha Hasta', 'Stock', 'Cantidades'];
      const rows = listToExport.map(item => {
        const finalPrice = item.precio_final !== null && item.precio_final !== undefined && item.precio_final !== ''
          ? String(item.precio_final).replace('.', ',')
          : String(calculateFinalPrice(item.precio_fidelizado, item.combo).toFixed(2)).replace('.', ',');
        return [
          `"${item.codigo || ''}"`,
          `"${(item.articulo || '').replace(/"/g, '""')}"`,
          `"${item.combo || ''}"`,
          `"${item.precio_fidelizado || '0,00'}"`,
          `"${finalPrice}"`,
          `"${item.fecha_desde || ''}"`,
          `"${item.fecha_hasta || ''}"`,
          `"${item.stock || 0}"`,
          `"${item.cantidades || 1}"`
        ].join(';');
      });

      const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      const fileName = selectedExtraction 
        ? `extraccion_${selectedExtraction}_export.csv`
        : `extraccion_unificada_${dateStr}.csv`;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } else if (type === 'json') {
      const jsonStr = JSON.stringify(listToExport, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      const fileName = selectedExtraction 
        ? `extraccion_${selectedExtraction}_export.json`
        : `extraccion_unificada_${dateStr}.json`;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }
  }


  const presetCombos = ['15%', '20%', '25%', '30%', '35%', '40%', '50%', '2DO AL 30%', '2DO AL 40%', '2DO AL 50%', '2DO AL 60%', '2DO AL 70%', '2DO AL 80%', '2X1', '3X2', '4X3', 'LLEVANDO'];
  const uniqueCombos = Array.from(new Set(data.map(item => item.combo))).filter(Boolean)
  const allComboOptions = Array.from(new Set([...presetCombos, ...uniqueCombos])).filter(Boolean)

  return (
    <>
      {/* PDF PREVIEW MODAL - MOVED TO TOP OF FRAGMENT */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-6xl h-[95vh] flex flex-col shadow-2xl overflow-hidden animate-fade-in">
            <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-900/80">
              <div className="flex flex-col">
                <h3 className="font-bold text-white text-lg flex items-center gap-2">
                  <Printer size={18} className="text-red-500" />
                  Vista Previa de Cartelería
                </h3>
                <p className="text-xs text-slate-400">
                  Revisa el diseño antes de descargar el PDF final.
                  {posterMode === 'box' && previewSummary && (
                    <span className="ml-2 text-amber-300 font-medium">
                      ({previewSummary.boxCount} en Bulto{previewSummary.unitCount > 0 ? `, ${previewSummary.unitCount} unitario sin bulto` : ''})
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setPosterMode('unit');
                      handlePreviewPosters('unit');
                    }}
                    className={`px-3 py-1.5 rounded-md font-bold transition-all ${
                      posterMode === 'unit' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Unitario
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPosterMode('box');
                      handlePreviewPosters('box');
                    }}
                    className={`px-3 py-1.5 rounded-md font-bold transition-all ${
                      posterMode === 'box' ? 'bg-amber-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Bulto (Pack/Caja)
                  </button>
                </div>
                <button 
                  onClick={handleDownloadPosters}
                  className="btn-primary bg-emerald-600 hover:bg-emerald-500 py-2.5 px-6 text-sm shadow-emerald-900/20"
                >
                  <Download size={16} /> Descargar PDF
                </button>
                <button 
                  onClick={() => setPdfPreviewUrl(null)}
                  className="p-2.5 hover:bg-slate-800 rounded-full text-slate-400 transition-all active:scale-90"
                >
                  <X size={24} />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-950">
              <iframe 
                src={pdfPreviewUrl} 
                className="w-full h-full border-none" 
                title="PDF Preview"
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FILTRAR POR LISTA DE CÓDIGOS DIA */}
      {isCodeListModalOpen && (() => {
        const parsedTokens = parseCodeList(codeListInput);
        const matchCount = data.filter(item => {
          const itemCodeStr = String(item.codigo || '').trim();
          const itemCodeNum = parseInt(itemCodeStr);
          return parsedTokens.some(c => c === itemCodeStr || (!isNaN(itemCodeNum) && parseInt(c) === itemCodeNum));
        }).length;

        return (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg flex flex-col shadow-2xl overflow-hidden animate-slide-up">
              {/* Header */}
              <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30">
                    <FileText size={18} />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-base">Filtrar por Lista de Códigos DIA</h3>
                    <p className="text-xs text-slate-400">Pega o escribe varios códigos DIA a la vez</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsCodeListModalOpen(false)}
                  className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 flex flex-col gap-3">
                <label className="text-xs text-slate-300 font-medium flex items-center justify-between">
                  <span>Lista de códigos DIA (1 por renglón, comas o espacios):</span>
                  <span className="text-[11px] text-slate-500 font-normal">Detecta números automáticamente</span>
                </label>
                <textarea
                  value={codeListInput}
                  onChange={(e) => setCodeListInput(e.target.value)}
                  placeholder={`Ejemplo:\n102458\n203491\n304582\n405912\n\n(Puedes copiar y pegar directo desde una columna de Excel)`}
                  rows={8}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none transition-all"
                  autoFocus
                />

                {/* Counters and feedback */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-slate-950/60 rounded-xl border border-slate-800/80 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <span className="text-slate-500">Códigos detectados:</span>
                    <strong className="text-blue-400 font-mono text-sm">{parsedTokens.length}</strong>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <span className="text-slate-500">Coincidencias en extracción:</span>
                    <strong className={`font-mono text-sm ${matchCount > 0 ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {matchCount}
                    </strong>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 italic">
                  💡 Se omiten textos o encabezados no numéricos (p. ej. "Código").
                </p>
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-slate-800 bg-slate-950/40 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setCodeListInput('');
                    setCodeListFilter([]);
                  }}
                  disabled={!codeListInput && codeListFilter.length === 0}
                  className="px-3 py-2 text-xs font-semibold text-slate-400 hover:text-red-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  Limpiar lista
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCodeListModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCodeListFilter(parsedTokens);
                      setIsCodeListModalOpen(false);
                    }}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 shadow-lg shadow-blue-600/20 transition-all flex items-center gap-1.5"
                  >
                    <Check size={14} />
                    <span>Aplicar Filtro {parsedTokens.length > 0 ? `(${parsedTokens.length})` : ''}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <div className="flex flex-col gap-6 animate-fade-in">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-white">Explorador de Datos</h2>
            <div className="flex items-center gap-4">
              <p className="text-slate-400 text-sm">Visualiza y gestiona la cartelería de tus productos.</p>
              <div className="h-4 w-[1px] bg-slate-800 hidden sm:block"></div>
              <button 
                onClick={() => setShowOutOfStock(!showOutOfStock)}
                className={`flex items-center gap-2 text-xs font-bold transition-colors ${showOutOfStock ? 'text-red-400' : 'text-emerald-400'}`}
              >
                {showOutOfStock ? <Package size={14} /> : <PackageX size={14} />}
                {showOutOfStock ? 'Mostrando todos los artículos' : 'Filtrando por Stock Real'}
              </button>
            </div>
          </div>

          {selectedIds.size > 0 && (() => {
            const hasSelectedWithBulto = data.some(item => selectedIds.has(item.id) && getEffectiveBulto(item).units >= 2);
            const showBoxTag = hasSelectedWithBulto && posterMode === 'box';
            return (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setPosterMode('unit')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                      posterMode === 'unit' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Unitario
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosterMode('box')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                      posterMode === 'box' ? 'bg-amber-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Generar cartelería de bulto cerrado (PACK o CAJA) según la columna cargada"
                  >
                    Bulto (Pack/Caja)
                  </button>
                </div>
                <button 
                  onClick={() => handlePreviewPosters()}
                  className="btn-primary px-6 py-3 bg-red-600 hover:bg-red-500 shadow-lg shadow-red-900/40 animate-bounce-subtle"
                >
                  <Printer size={20} />
                  <span className="hidden sm:inline">
                    Previsualizar {selectedIds.size} Carteles{showBoxTag ? ' (BULTO)' : ''}
                  </span>
                  <span className="sm:hidden">Preview ({selectedIds.size})</span>
                </button>
              </div>
            );
          })()}
        </header>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Extraction History */}
          <div className="lg:w-72 shrink-0">
            <div className="glass-card p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                  <Calendar size={14} /> Historial
                </h3>
                <div className="flex items-center gap-1.5">
                  <button 
                    onClick={() => loadHistory(selectedExtraction)}
                    disabled={isLoadingHistory}
                    className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors border border-slate-700/50 disabled:opacity-50"
                    title="Actualizar historial"
                  >
                    <RefreshCw size={12} className={isLoadingHistory ? 'animate-spin text-red-400' : ''} />
                  </button>
                  <button 
                    onClick={handleResetSystem}
                    className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-bold text-red-400 hover:text-red-300 transition-colors border border-red-500/20 rounded-md hover:bg-red-500/10"
                    title="Reiniciar base de datos"
                  >
                    <Trash2 size={12} /> REINICIAR
                  </button>
                </div>
              </div>

              {selectedHistoryIds.size > 0 && (
                <button 
                  onClick={handleUnifyExtractions}
                  className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-indigo-900/40 flex items-center justify-center gap-2 transition-all animate-pulse"
                >
                  <Package size={14} />
                  Unificar Seleccionadas ({selectedHistoryIds.size})
                </button>
              )}

              {isLoadingHistory && history.length === 0 ? (
                <div className="p-4 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs py-8">
                  <Loader2 size={20} className="animate-spin text-red-400" />
                  <span>Cargando historial...</span>
                </div>
              ) : history.length === 0 ? (
                <div className="p-4 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs py-6 text-center border border-dashed border-slate-800 rounded-xl">
                  <span>{historyError || 'No hay extracciones registradas.'}</span>
                  <button
                    onClick={() => loadHistory()}
                    className="mt-1 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px] font-semibold transition-colors"
                  >
                    Reintentar
                  </button>
                </div>
              ) : (
                <div className="flex flex-row lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto lg:max-h-[500px] pb-2 lg:pb-0 scrollbar-hide">
                  {history.map((run) => (
                    <div
                      key={run.id}
                      onClick={() => setSelectedExtraction(run.id)}
                      className={`group relative p-3 rounded-xl text-left transition-all border min-w-[180px] lg:min-w-0 cursor-pointer flex items-center gap-2.5 ${
                        selectedExtraction === run.id 
                        ? 'bg-red-600/20 border-red-500/40 text-white shadow-inner' 
                        : selectedHistoryIds.has(run.id)
                          ? 'bg-indigo-600/20 border-indigo-500/40 text-white'
                          : 'bg-slate-900/30 border-slate-800/50 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <input 
                        type="checkbox"
                        checked={selectedHistoryIds.has(run.id)}
                        onChange={(e) => toggleHistorySelection(e as any, run.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded border-slate-700 bg-slate-900 text-indigo-500 focus:ring-0 shrink-0 cursor-pointer"
                        title="Seleccionar para unificar"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate pr-4">
                          {new Date(run.timestamp).toLocaleDateString()} - {new Date(run.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                        </div>
                        <div className="text-[10px] opacity-50 mt-1 flex justify-between items-center">
                          <span>{run.items_count} items</span>
                          <span className="capitalize">{run.status}</span>
                        </div>
                      </div>
                      <div 
                        onClick={(e) => handleDeleteExtraction(e, run.id)}
                        className="p-1 rounded-md opacity-0 group-hover:opacity-100 hover:bg-red-600 hover:text-white transition-all text-slate-500 shrink-0"
                      >
                        <Trash2 size={12} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </div>

            {/* NEW: PROMOTION PANEL */}
            <div className="mt-6 flex flex-col gap-4 animate-slide-up">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                  <Wallet size={14} className="text-emerald-500" /> Beneficios Bancarios
                </h3>
                {selectedPromoId && (
                  <button onClick={() => setSelectedPromoId(null)} className="text-[10px] text-red-400 hover:underline">Limpiar</button>
                )}
              </div>
              
              {/* Day Selector */}
              <div className="flex gap-1 overflow-x-auto pb-2 scrollbar-hide">
                {DAYS.map(day => (
                  <button
                    key={day}
                    onClick={() => setSelectedDay(day)}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap ${
                      selectedDay === day ? 'bg-white text-slate-900 shadow-lg' : 'bg-slate-800 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {day === 'Todos' ? 'TODOS' : day.substring(0, 3).toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Promo List */}
              <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                {PROMOS.filter(p => selectedDay === 'Todos' || p.day.includes(selectedDay.substring(0, 3))).map(promo => (
                  <button
                    key={promo.id}
                    onClick={() => setSelectedPromoId(promo.id === selectedPromoId ? null : promo.id)}
                    className={`p-3 rounded-xl border transition-all text-left group ${
                      selectedPromoId === promo.id
                      ? 'bg-emerald-600/20 border-emerald-500/40 ring-1 ring-emerald-500/20'
                      : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className={`font-bold text-xs ${selectedPromoId === promo.id ? 'text-emerald-400' : 'text-slate-200'}`}>
                        {promo.name}
                      </span>
                      <span className="text-[10px] bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded-full">
                        -{promo.discount * 100}%
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 flex flex-col gap-1">
                      <div className="flex items-center gap-1">
                        <Calendar size={10} /> {promo.day}
                      </div>
                      <div className="flex items-center gap-1 italic">
                        <Info size={10} /> {promo.condition}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Results Area */}
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            {/* DUAL PROGRESS BARS */}
            {(selectedExtraction && history.find(h => h.id === selectedExtraction)?.status === 'running' || enrichmentStatus?.status === 'running') && (
              <div className="glass-card p-6 border-indigo-500/30 bg-indigo-500/5 animate-pulse-subtle">
                <div className="flex flex-col gap-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-indigo-500 animate-ping"></div>
                      Procesando Automatización de Datos
                    </h3>
                    <span className="text-[10px] bg-indigo-500/20 text-indigo-400 px-2 py-0.5 rounded-full font-mono uppercase tracking-tighter">
                      Cero a Cartel
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Step 1: Portal */}
                    <div className="flex flex-col gap-3">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400 flex items-center gap-2">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                            history.find(h => h.id === selectedExtraction)?.status === 'completed' 
                            ? 'bg-emerald-500 text-white' 
                            : 'bg-indigo-600 text-white'
                          }`}>1</span>
                          Importando Promos (Portal)
                        </span>
                        <span className="text-indigo-400 font-bold">
                          {history.find(h => h.id === selectedExtraction)?.status === 'completed' ? '100%' : 'En curso...'}
                        </span>
                      </div>
                      <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div 
                          className={`h-full transition-all duration-500 ${
                            history.find(h => h.id === selectedExtraction)?.status === 'completed' ? 'bg-emerald-500' : 'bg-indigo-500'
                          }`}
                          style={{ width: history.find(h => h.id === selectedExtraction)?.status === 'completed' ? '100%' : '45%' }}
                        ></div>
                      </div>
                      <p className="text-[10px] text-slate-500 italic truncate">
                        {history.find(h => h.id === selectedExtraction)?.status === 'completed' 
                          ? '✓ Datos básicos capturados' 
                          : 'Capturando códigos y combinaciones comerciales...'}
                      </p>
                    </div>

                    {/* Step 2: IET */}
                    <div className="flex flex-col gap-3">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400 flex items-center gap-2">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                            enrichmentStatus?.status === 'completed' 
                            ? 'bg-emerald-500 text-white' 
                            : enrichmentStatus?.status === 'running' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-500'
                          }`}>2</span>
                          Enriquecimiento Oficial (IET)
                        </span>
                        <span className="text-purple-400 font-bold">
                          {enrichmentStatus?.status === 'completed' ? '100%' : enrichmentStatus?.status === 'running' ? 'En curso...' : 'Esperando...'}
                        </span>
                      </div>
                      <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div 
                          className={`h-full transition-all duration-500 ${
                            enrichmentStatus?.status === 'completed' ? 'bg-emerald-500' : 'bg-purple-500'
                          }`}
                          style={{ width: enrichmentStatus?.status === 'completed' ? '100%' : enrichmentStatus?.status === 'running' ? '65%' : '0%' }}
                        ></div>
                      </div>
                      <p className="text-[10px] text-slate-500 italic truncate">
                        {enrichmentStatus?.message || 'Pendiente de inicio automático...'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Promo Mode Tabs & Copy DIA Codes */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 hidden sm:inline">
                  Tipo Oferta:
                </span>
                <button
                  onClick={() => setPromoFilterMode('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    promoFilterMode === 'all'
                      ? 'bg-slate-700 text-white shadow-sm ring-1 ring-slate-600'
                      : 'bg-slate-800/50 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <span>Todos</span>
                  <span className="text-[10px] bg-slate-950/60 px-1.5 py-0.5 rounded-full font-mono text-slate-300">
                    {data.length}
                  </span>
                </button>

                <button
                  onClick={() => setPromoFilterMode('with_promo')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    promoFilterMode === 'with_promo'
                      ? 'bg-red-600 text-white shadow-sm shadow-red-900/30'
                      : 'bg-slate-800/50 text-slate-400 hover:text-red-300 hover:bg-slate-800'
                  }`}
                  title="Artículos con combinaciones o combos de oferta activa"
                >
                  <span>🏷️ Con Oferta / Combo</span>
                  <span className="text-[10px] bg-slate-950/60 px-1.5 py-0.5 rounded-full font-mono text-slate-300">
                    {data.length - comboStats.sinOfertaCount}
                  </span>
                </button>

                <button
                  onClick={() => setPromoFilterMode('direct_price')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    promoFilterMode === 'direct_price'
                      ? 'bg-amber-600 text-white shadow-sm shadow-amber-900/30 font-bold'
                      : 'bg-slate-800/50 text-slate-400 hover:text-amber-300 hover:bg-slate-800'
                  }`}
                  title="Promociones semanales directas: el precio base ya es la oferta (figuran sin combo o N/A en DIA)"
                >
                  <span>⚡ Promociones Semanales Directas (Sin Oferta / N/A)</span>
                  <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded-full font-mono font-bold">
                    {comboStats.sinOfertaCount}
                  </span>
                </button>
              </div>

              {/* Botón Copiar Códigos DIA */}
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyFilteredCodes}
                  disabled={sortedAndFilteredData.length === 0}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 border shadow-sm ${
                    isCopiedCodes
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-400 hover:bg-amber-500/25 hover:border-amber-500/60'
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
                  title="Copia los códigos DIA filtrados (1 por línea) para pegar directamente en generadores de carteles"
                >
                  {isCopiedCodes ? (
                    <>
                      <Check size={15} className="text-white" />
                      <span>¡Códigos Copiados!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={15} />
                      <span>
                        Copiar Códigos DIA {selectedIds.size > 0 ? `(${selectedIds.size} selec.)` : `(${sortedAndFilteredData.length})`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Toolbar */}
            <div className="glass-card p-4 flex flex-col md:flex-row gap-4 items-center justify-between border-slate-800/50">
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-80">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                  <input 
                    type="text" 
                    placeholder="Buscar código o nombre..." 
                    className="input-field pl-10 text-sm py-2"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!codeListInput && codeListFilter.length > 0) {
                      setCodeListInput(codeListFilter.join('\n'));
                    }
                    setIsCodeListModalOpen(true);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border shrink-0 ${
                    codeListFilter.length > 0
                      ? 'bg-blue-600/20 border-blue-500/50 text-blue-400 shadow-sm ring-1 ring-blue-500/30'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                  title="Filtrar pegando una lista masiva de códigos DIA"
                >
                  <FileText size={15} className={codeListFilter.length > 0 ? 'text-blue-400' : 'text-slate-400'} />
                  <span>{codeListFilter.length > 0 ? `Lista (${codeListFilter.length})` : 'Pegar Lista'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
                <div className="flex items-center gap-1.5">
                  <div className="flex flex-col">
                    <label className="text-[8px] text-slate-500 uppercase font-bold px-1">Fecha Desde</label>
                    <input 
                      type="date" 
                      className="bg-transparent text-[10px] text-white focus:outline-none cursor-pointer"
                      value={dateFilterStart}
                      onChange={(e) => setDateFilterStart(e.target.value)}
                    />
                  </div>
                  {dateFilterStart && (
                    <label className="flex items-center gap-1 text-[9px] text-slate-400 cursor-pointer bg-slate-800/60 px-1.5 py-0.5 rounded border border-slate-700">
                      <input 
                        type="checkbox" 
                        checked={exactStartMatch} 
                        onChange={(e) => setExactStartMatch(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-900 text-red-500 focus:ring-0"
                      />
                      <span>Exacto</span>
                    </label>
                  )}
                </div>

                <div className="w-[1px] h-6 bg-slate-800 hidden sm:block"></div>

                <div className="flex items-center gap-1.5">
                  <div className="flex flex-col">
                    <label className="text-[8px] text-slate-500 uppercase font-bold px-1">Fecha Hasta</label>
                    <input 
                      type="date" 
                      className="bg-transparent text-[10px] text-white focus:outline-none cursor-pointer"
                      value={dateFilterEnd}
                      onChange={(e) => setDateFilterEnd(e.target.value)}
                    />
                  </div>
                  {dateFilterEnd && (
                    <label className="flex items-center gap-1 text-[9px] text-slate-400 cursor-pointer bg-slate-800/60 px-1.5 py-0.5 rounded border border-slate-700">
                      <input 
                        type="checkbox" 
                        checked={exactEndMatch} 
                        onChange={(e) => setExactEndMatch(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-900 text-red-500 focus:ring-0"
                      />
                      <span>Exacto</span>
                    </label>
                  )}
                </div>

                {(dateFilterStart || dateFilterEnd) && (
                  <button 
                    onClick={() => { setDateFilterStart(''); setDateFilterEnd(''); setExactStartMatch(false); setExactEndMatch(false); }}
                    className="p-1 hover:bg-slate-800 rounded text-red-400"
                    title="Limpiar filtros de fecha"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 w-full md:w-auto overflow-x-auto pb-1 md:pb-0 scrollbar-hide">
                {uniqueCombos.length > 0 && (
                  <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-2 shrink-0">
                    <Filter size={14} className="text-slate-500" />
                    <select 
                      value={selectedCombo}
                      onChange={(e) => setSelectedCombo(e.target.value)}
                      className="bg-slate-900 text-xs py-2 pr-2 text-slate-200 focus:outline-none cursor-pointer"
                    >
                      <option value="" className="bg-slate-900 text-slate-400">Todos los combos</option>
                      <option value="__SIN_COMBO__" className="bg-slate-900 text-amber-400 font-bold">⚡ Sin Oferta / N/A (Semanales)</option>
                      {uniqueCombos.filter(c => !isSinOferta(c)).map(c => (
                        <option key={c} value={c} className="bg-slate-900 text-slate-200">
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  <button 
                    onClick={handleEnrichDescriptions} 
                    disabled={data.length === 0 || enrichmentStatus?.status === 'running'}
                    className={`p-2 rounded-lg transition-colors flex items-center gap-2 px-3 text-xs font-bold ${
                      enrichmentStatus?.status === 'running' 
                      ? 'bg-indigo-600/40 text-indigo-200 cursor-not-allowed' 
                      : 'bg-indigo-600/10 text-indigo-400 hover:bg-indigo-600/20'
                    }`}
                    title="Completar descripciones oficiales desde IET"
                  >
                    <Search size={16} />
                    <span>Enriquecer</span>
                  </button>

                  <div className="w-[1px] h-6 bg-slate-800 mx-1"></div>

                  <button onClick={() => handleExport('excel')} className="p-2 bg-emerald-600/10 text-emerald-500 rounded-lg hover:bg-emerald-600/20 transition-colors" title="Exportar Excel">
                    <FileSpreadsheet size={18} />
                  </button>
                  <button onClick={() => handleExport('csv')} className="p-2 bg-slate-800 text-slate-400 rounded-lg hover:bg-slate-700 transition-colors" title="Exportar CSV">
                    <FileText size={18} />
                  </button>
                  <button onClick={() => handleExport('json')} className="p-2 bg-blue-600/10 text-blue-500 rounded-lg hover:bg-blue-600/20 transition-colors" title="Exportar JSON">
                    <FileJson size={18} />
                  </button>
                </div>
              </div>

              {enrichmentStatus?.status === 'running' && (
                <div className="absolute -bottom-1 left-0 right-0 h-1 overflow-hidden rounded-full px-4">
                  <div className="h-full bg-indigo-500 animate-pulse-fast"></div>
                </div>
              )}
            </div>

            {/* Active Filters Row */}
            {activeFiltersCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 p-2.5 bg-slate-900/60 border border-slate-800/80 rounded-xl text-xs">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 mr-1">
                  <Filter size={12} className="text-red-400" />
                  Filtros activos ({activeFiltersCount}):
                </span>

                {searchTerm && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700 text-[11px]">
                    Texto: "{searchTerm}"
                    <button onClick={() => clearColumnFilter('producto')} className="hover:text-red-400 ml-1"><X size={11} /></button>
                  </span>
                )}

                {codeListFilter.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-950/60 text-blue-300 border border-blue-800/50 text-[11px]">
                    <span 
                      onClick={() => {
                        if (!codeListInput && codeListFilter.length > 0) {
                          setCodeListInput(codeListFilter.join('\n'));
                        }
                        setIsCodeListModalOpen(true);
                      }}
                      className="cursor-pointer hover:underline flex items-center gap-1"
                      title="Clic para ver o modificar la lista de códigos"
                    >
                      <FileText size={11} />
                      Lista: {codeListFilter.length} códigos ({sortedAndFilteredData.length} en pantalla)
                    </span>
                    <button 
                      onClick={() => { setCodeListFilter([]); setCodeListInput(''); }} 
                      className="hover:text-blue-100 ml-1"
                      title="Quitar filtro de lista de códigos"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}

                {promoFilterMode === 'with_promo' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-950/60 text-red-300 border border-red-800/50 text-[11px]">
                    🏷️ Con Oferta / Combo
                    <button onClick={() => setPromoFilterMode('all')} className="hover:text-red-200 ml-1"><X size={11} /></button>
                  </span>
                )}

                {promoFilterMode === 'direct_price' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-950/60 text-amber-300 border border-amber-800/50 text-[11px]">
                    ⚡ Promo Semanal Directa (Sin Oferta / N/A)
                    <button onClick={() => setPromoFilterMode('all')} className="hover:text-amber-200 ml-1"><X size={11} /></button>
                  </span>
                )}

                {selectedCombo && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-950/60 text-indigo-300 border border-indigo-800/50 text-[11px]">
                    Combo: {selectedCombo === '__SIN_COMBO__' ? 'Sin Oferta / N/A' : selectedCombo}
                    <button onClick={() => setSelectedCombo('')} className="hover:text-indigo-200 ml-1"><X size={11} /></button>
                  </span>
                )}

                {columnFilters.selectedCombos.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-950/60 text-indigo-300 border border-indigo-800/50 text-[11px]">
                    Combos: {columnFilters.selectedCombos.length} selec.
                    <button onClick={() => setColumnFilters(f => ({ ...f, selectedCombos: [] }))} className="hover:text-indigo-200 ml-1"><X size={11} /></button>
                  </span>
                )}

                {(dateFilterStart || columnFilters.dateDesde) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700 text-[11px]">
                    Desde: {columnFilters.dateDesde || dateFilterStart} {exactStartMatch ? '(Exacto)' : ''}
                    <button onClick={() => clearColumnFilter('desde')} className="hover:text-red-400 ml-1"><X size={11} /></button>
                  </span>
                )}

                {(dateFilterEnd || columnFilters.dateHasta) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700 text-[11px]">
                    Hasta: {columnFilters.dateHasta || dateFilterEnd} {exactEndMatch ? '(Exacto)' : ''}
                    <button onClick={() => clearColumnFilter('hasta')} className="hover:text-red-400 ml-1"><X size={11} /></button>
                  </span>
                )}

                {(columnFilters.stockMode !== 'all' || showOutOfStock || columnFilters.stockMin || columnFilters.stockMax) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700 text-[11px]">
                    Stock: {columnFilters.stockMode === 'in_stock' ? 'Solo con stock' : columnFilters.stockMode === 'out_of_stock' ? 'Sin stock' : columnFilters.stockMin || columnFilters.stockMax ? `${columnFilters.stockMin || 0} - ${columnFilters.stockMax || '∞'}` : 'Todos'}
                    <button onClick={() => clearColumnFilter('stock')} className="hover:text-red-400 ml-1"><X size={11} /></button>
                  </span>
                )}

                {(columnFilters.precioMin || columnFilters.precioMax) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700 text-[11px]">
                    Precio: ${columnFilters.precioMin || 0} - ${columnFilters.precioMax || '∞'}
                    <button onClick={() => clearColumnFilter('precio')} className="hover:text-red-400 ml-1"><X size={11} /></button>
                  </span>
                )}

                {(columnFilters.finalMin || columnFilters.finalMax) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700 text-[11px]">
                    Precio Final: ${columnFilters.finalMin || 0} - ${columnFilters.finalMax || '∞'}
                    <button onClick={() => clearColumnFilter('final')} className="hover:text-red-400 ml-1"><X size={11} /></button>
                  </span>
                )}

                <div className="ml-auto flex items-center gap-3">
                  <span className="text-[11px] text-slate-400 font-medium">
                    Mostrando <strong className="text-white">{sortedAndFilteredData.length}</strong> de {data.length}
                  </span>
                  <button
                    onClick={handleClearAllFilters}
                    className="text-[11px] text-red-400 hover:text-red-300 underline font-semibold"
                  >
                    Limpiar filtros
                  </button>
                </div>
              </div>
            )}
            
            {enrichmentStatus && (
              <div className={`text-[10px] px-4 py-1.5 rounded-lg border flex items-center gap-2 ${
                enrichmentStatus.status === 'completed' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' :
                enrichmentStatus.status === 'failed' ? 'bg-red-500/10 border-red-500/20 text-red-400' :
                'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'
              }`}>
                <Info size={12} />
                <span className="font-medium">{enrichmentStatus.message}</span>
                {enrichmentStatus.status === 'running' && <span className="animate-pulse">...</span>}
              </div>
            )}

            <div className="glass-card overflow-hidden border-slate-800/50 shadow-2xl relative">
              {openPopover && (
                <div 
                  className="fixed inset-0 z-40 bg-black/10" 
                  onClick={() => setOpenPopover(null)} 
                />
              )}

              <div className="overflow-x-auto min-h-[420px]">
                <table className="w-full text-left border-collapse min-w-[800px]">
                  <thead>
                    <tr className="bg-slate-900/80 text-slate-500 text-[10px] uppercase tracking-[0.15em] font-bold">
                      <th className="px-6 py-4 border-b border-slate-800 w-12 text-center">
                        <input 
                          type="checkbox" 
                          checked={selectedIds.size > 0 && selectedIds.size === sortedAndFilteredData.length}
                          onChange={toggleSelectAll}
                          className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-red-600 focus:ring-red-500 focus:ring-offset-slate-900"
                        />
                      </th>

                      {/* PRODUCTO */}
                      <th className="px-6 py-4 border-b border-slate-800 select-none relative">
                        <div className="flex items-center justify-between gap-1.5">
                          <div 
                            onClick={() => handleSort('producto')} 
                            className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors flex-1"
                            title="Ordenar por Producto (A-Z / Z-A)"
                          >
                            <span>Producto</span>
                            {sortColumn === 'producto' ? (
                              sortDirection === 'asc' ? <ArrowUp size={12} className="text-red-400 shrink-0" /> : <ArrowDown size={12} className="text-red-400 shrink-0" />
                            ) : (
                              <ArrowUpDown size={12} className="opacity-30 group-hover:opacity-100 shrink-0" />
                            )}
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpenPopover(openPopover === 'producto' ? null : 'producto'); }}
                            className={`p-1 rounded hover:bg-slate-800 transition-colors ${searchTerm ? 'text-red-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Filtrar Producto"
                          >
                            <Filter size={12} />
                          </button>
                        </div>

                        {openPopover === 'producto' && (
                          <div 
                            onClick={(e) => e.stopPropagation()} 
                            className="absolute top-full left-0 mt-2 z-50 w-72 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl p-3.5 text-slate-200 normal-case font-normal animate-slide-up"
                          >
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                              <span className="text-xs font-bold text-slate-300">Filtrar Producto</span>
                              <button onClick={() => setOpenPopover(null)} className="text-slate-400 hover:text-white"><X size={14} /></button>
                            </div>
                            <div className="space-y-2">
                              <label className="text-[10px] text-slate-400 uppercase font-bold">Buscar por código o nombre</label>
                              <div className="relative">
                                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
                                <input
                                  type="text"
                                  placeholder="Escribe código o descripción..."
                                  value={searchTerm}
                                  onChange={(e) => setSearchTerm(e.target.value)}
                                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500"
                                  autoFocus
                                />
                              </div>
                              <div className="pt-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenPopover(null);
                                    if (!codeListInput && codeListFilter.length > 0) {
                                      setCodeListInput(codeListFilter.join('\n'));
                                    }
                                    setIsCodeListModalOpen(true);
                                  }}
                                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-blue-600/10 border border-blue-500/30 text-blue-400 hover:bg-blue-600/20 text-[11px] font-semibold transition-colors"
                                >
                                  <FileText size={12} />
                                  <span>{codeListFilter.length > 0 ? `Ver lista (${codeListFilter.length} códigos)` : 'Pegar lista masiva de códigos...'}</span>
                                </button>
                              </div>
                            </div>
                            <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-800">
                              <button 
                                onClick={() => { setSearchTerm(''); setOpenPopover(null); }}
                                className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                              >
                                Limpiar
                              </button>
                              <button 
                                onClick={() => setOpenPopover(null)}
                                className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition-colors"
                              >
                                Listo
                              </button>
                            </div>
                          </div>
                        )}
                      </th>

                      {/* DESDE */}
                      <th className="px-6 py-4 border-b border-slate-800 select-none relative">
                        <div className="flex items-center justify-between gap-1.5">
                          <div 
                            onClick={() => handleSort('desde')} 
                            className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors flex-1"
                            title="Ordenar por Fecha Desde"
                          >
                            <span>Desde</span>
                            {sortColumn === 'desde' ? (
                              sortDirection === 'asc' ? <ArrowUp size={12} className="text-red-400 shrink-0" /> : <ArrowDown size={12} className="text-red-400 shrink-0" />
                            ) : (
                              <ArrowUpDown size={12} className="opacity-30 group-hover:opacity-100 shrink-0" />
                            )}
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpenPopover(openPopover === 'desde' ? null : 'desde'); }}
                            className={`p-1 rounded hover:bg-slate-800 transition-colors ${dateFilterStart || columnFilters.dateDesde ? 'text-red-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Filtrar Fecha Desde"
                          >
                            <Filter size={12} />
                          </button>
                        </div>

                        {openPopover === 'desde' && (
                          <div 
                            onClick={(e) => e.stopPropagation()} 
                            className="absolute top-full left-0 mt-2 z-50 w-64 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl p-3.5 text-slate-200 normal-case font-normal animate-slide-up"
                          >
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                              <span className="text-xs font-bold text-slate-300">Fecha Desde</span>
                              <button onClick={() => setOpenPopover(null)} className="text-slate-400 hover:text-white"><X size={14} /></button>
                            </div>
                            <div className="space-y-2">
                              <input
                                type="date"
                                value={columnFilters.dateDesde || dateFilterStart}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDateFilterStart(val);
                                  setColumnFilters(f => ({ ...f, dateDesde: val }));
                                }}
                                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-red-500"
                              />
                              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                                <input
                                  type="checkbox"
                                  checked={exactStartMatch}
                                  onChange={(e) => setExactStartMatch(e.target.checked)}
                                  className="rounded border-slate-700 bg-slate-950 text-red-600 focus:ring-0"
                                />
                                <span>Coincidencia exacta de fecha</span>
                              </label>
                            </div>
                            <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-800">
                              <button 
                                onClick={() => {
                                  setDateFilterStart('');
                                  setColumnFilters(f => ({ ...f, dateDesde: '' }));
                                  setExactStartMatch(false);
                                  setOpenPopover(null);
                                }}
                                className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                              >
                                Limpiar
                              </button>
                              <button 
                                onClick={() => setOpenPopover(null)}
                                className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition-colors"
                              >
                                Listo
                              </button>
                            </div>
                          </div>
                        )}
                      </th>

                      {/* HASTA */}
                      <th className="px-6 py-4 border-b border-slate-800 select-none relative">
                        <div className="flex items-center justify-between gap-1.5">
                          <div 
                            onClick={() => handleSort('hasta')} 
                            className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors flex-1"
                            title="Ordenar por Fecha Hasta"
                          >
                            <span>Hasta</span>
                            {sortColumn === 'hasta' ? (
                              sortDirection === 'asc' ? <ArrowUp size={12} className="text-red-400 shrink-0" /> : <ArrowDown size={12} className="text-red-400 shrink-0" />
                            ) : (
                              <ArrowUpDown size={12} className="opacity-30 group-hover:opacity-100 shrink-0" />
                            )}
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpenPopover(openPopover === 'hasta' ? null : 'hasta'); }}
                            className={`p-1 rounded hover:bg-slate-800 transition-colors ${dateFilterEnd || columnFilters.dateHasta ? 'text-red-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Filtrar Fecha Hasta"
                          >
                            <Filter size={12} />
                          </button>
                        </div>

                        {openPopover === 'hasta' && (
                          <div 
                            onClick={(e) => e.stopPropagation()} 
                            className="absolute top-full left-0 mt-2 z-50 w-64 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl p-3.5 text-slate-200 normal-case font-normal animate-slide-up"
                          >
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                              <span className="text-xs font-bold text-slate-300">Fecha Hasta</span>
                              <button onClick={() => setOpenPopover(null)} className="text-slate-400 hover:text-white"><X size={14} /></button>
                            </div>
                            <div className="space-y-2">
                              <input
                                type="date"
                                value={columnFilters.dateHasta || dateFilterEnd}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDateFilterEnd(val);
                                  setColumnFilters(f => ({ ...f, dateHasta: val }));
                                }}
                                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-red-500"
                              />
                              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                                <input
                                  type="checkbox"
                                  checked={exactEndMatch}
                                  onChange={(e) => setExactEndMatch(e.target.checked)}
                                  className="rounded border-slate-700 bg-slate-950 text-red-600 focus:ring-0"
                                />
                                <span>Coincidencia exacta de fecha</span>
                              </label>
                            </div>
                            <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-800">
                              <button 
                                onClick={() => {
                                  setDateFilterEnd('');
                                  setColumnFilters(f => ({ ...f, dateHasta: '' }));
                                  setExactEndMatch(false);
                                  setOpenPopover(null);
                                }}
                                className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                              >
                                Limpiar
                              </button>
                              <button 
                                onClick={() => setOpenPopover(null)}
                                className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition-colors"
                              >
                                Listo
                              </button>
                            </div>
                          </div>
                        )}
                      </th>

                      {/* STOCK */}
                      <th className="px-6 py-4 border-b border-slate-800 select-none relative">
                        <div className="flex items-center justify-between gap-1.5">
                          <div 
                            onClick={() => handleSort('stock')} 
                            className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors flex-1"
                            title="Ordenar por Stock"
                          >
                            <span>Stock</span>
                            {sortColumn === 'stock' ? (
                              sortDirection === 'asc' ? <ArrowUp size={12} className="text-red-400 shrink-0" /> : <ArrowDown size={12} className="text-red-400 shrink-0" />
                            ) : (
                              <ArrowUpDown size={12} className="opacity-30 group-hover:opacity-100 shrink-0" />
                            )}
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpenPopover(openPopover === 'stock' ? null : 'stock'); }}
                            className={`p-1 rounded hover:bg-slate-800 transition-colors ${showOutOfStock || columnFilters.stockMode !== 'all' || columnFilters.stockMin || columnFilters.stockMax ? 'text-red-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Filtrar Stock"
                          >
                            <Filter size={12} />
                          </button>
                        </div>

                        {openPopover === 'stock' && (
                          <div 
                            onClick={(e) => e.stopPropagation()} 
                            className="absolute top-full left-0 mt-2 z-50 w-64 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl p-3.5 text-slate-200 normal-case font-normal animate-slide-up"
                          >
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                              <span className="text-xs font-bold text-slate-300">Filtrar por Stock</span>
                              <button onClick={() => setOpenPopover(null)} className="text-slate-400 hover:text-white"><X size={14} /></button>
                            </div>

                            <div className="space-y-1.5 mb-3">
                              <label className="text-[10px] text-slate-400 uppercase font-bold">Disponibilidad</label>
                              <div className="flex flex-col gap-1">
                                <button
                                  onClick={() => {
                                    setShowOutOfStock(false);
                                    setColumnFilters(f => ({ ...f, stockMode: 'in_stock' }));
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors ${
                                    columnFilters.stockMode === 'in_stock' && !showOutOfStock ? 'bg-red-600/30 text-red-300 font-bold border border-red-500/50' : 'text-slate-400 hover:bg-slate-800/50'
                                  }`}
                                >
                                  Solo con stock disponible (&gt; 0)
                                </button>
                                <button
                                  onClick={() => {
                                    setShowOutOfStock(true);
                                    setColumnFilters(f => ({ ...f, stockMode: 'all' }));
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors ${
                                    showOutOfStock && columnFilters.stockMode === 'all' ? 'bg-slate-800 text-white font-bold border border-slate-700' : 'text-slate-400 hover:bg-slate-800/50'
                                  }`}
                                >
                                  Incluir agotados (Stock = 0)
                                </button>
                                <button
                                  onClick={() => {
                                    setShowOutOfStock(true);
                                    setColumnFilters(f => ({ ...f, stockMode: 'out_of_stock' }));
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors ${
                                    columnFilters.stockMode === 'out_of_stock' ? 'bg-red-600/30 text-red-300 font-bold border border-red-500/50' : 'text-slate-400 hover:bg-slate-800/50'
                                  }`}
                                >
                                  Solo agotados (= 0)
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[10px] text-slate-400 uppercase font-bold">Rango de Unidades</label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  placeholder="Mín"
                                  value={columnFilters.stockMin}
                                  onChange={(e) => setColumnFilters(f => ({ ...f, stockMin: e.target.value }))}
                                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500"
                                />
                                <span className="text-slate-500">-</span>
                                <input
                                  type="number"
                                  placeholder="Máx"
                                  value={columnFilters.stockMax}
                                  onChange={(e) => setColumnFilters(f => ({ ...f, stockMax: e.target.value }))}
                                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500"
                                />
                              </div>
                            </div>

                            <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-800">
                              <button 
                                onClick={() => {
                                  setShowOutOfStock(false);
                                  setColumnFilters(f => ({ ...f, stockMode: 'all', stockMin: '', stockMax: '' }));
                                  setOpenPopover(null);
                                }}
                                className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                              >
                                Limpiar
                              </button>
                              <button 
                                onClick={() => setOpenPopover(null)}
                                className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition-colors"
                              >
                                Listo
                              </button>
                            </div>
                          </div>
                        )}
                      </th>

                      {/* COMBO */}
                      <th className="px-6 py-4 border-b border-slate-800 select-none relative">
                        <div className="flex items-center justify-between gap-1.5">
                          <div 
                            onClick={() => handleSort('combo')} 
                            className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors flex-1"
                            title="Ordenar por Combo / Oferta"
                          >
                            <span>Combo</span>
                            {sortColumn === 'combo' ? (
                              sortDirection === 'asc' ? <ArrowUp size={12} className="text-red-400 shrink-0" /> : <ArrowDown size={12} className="text-red-400 shrink-0" />
                            ) : (
                              <ArrowUpDown size={12} className="opacity-30 group-hover:opacity-100 shrink-0" />
                            )}
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpenPopover(openPopover === 'combo' ? null : 'combo'); }}
                            className={`p-1 rounded hover:bg-slate-800 transition-colors ${promoFilterMode !== 'all' || selectedCombo || columnFilters.selectedCombos.length > 0 ? 'text-red-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Filtrar por Combo / Ofertas Semanales Directas"
                          >
                            <Filter size={12} />
                          </button>
                        </div>

                        {openPopover === 'combo' && (
                          <div 
                            onClick={(e) => e.stopPropagation()} 
                            className="absolute top-full left-0 mt-2 z-50 w-80 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl p-3.5 text-slate-200 normal-case font-normal animate-slide-up"
                          >
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                              <span className="text-xs font-bold text-slate-300">Filtrar Oferta / Combo</span>
                              <button onClick={() => setOpenPopover(null)} className="text-slate-400 hover:text-white"><X size={14} /></button>
                            </div>

                            {/* Preset Buttons */}
                            <div className="space-y-1.5 mb-3">
                              <label className="text-[10px] text-slate-400 uppercase font-bold">Tipo de Promoción</label>
                              <div className="flex flex-col gap-1">
                                <button
                                  onClick={() => setPromoFilterMode('all')}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs text-left flex justify-between items-center transition-colors ${
                                    promoFilterMode === 'all' ? 'bg-slate-800 text-white font-bold border border-slate-700' : 'text-slate-400 hover:bg-slate-800/50'
                                  }`}
                                >
                                  <span>Todos los artículos</span>
                                  <span className="text-[10px] bg-slate-950 px-1.5 py-0.5 rounded text-slate-400">{data.length}</span>
                                </button>

                                <button
                                  onClick={() => setPromoFilterMode('direct_price')}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs text-left flex justify-between items-center transition-colors ${
                                    promoFilterMode === 'direct_price' ? 'bg-amber-600/30 text-amber-300 font-bold border border-amber-500/50' : 'text-slate-400 hover:bg-slate-800/50'
                                  }`}
                                >
                                  <span>⚡ Promociones Semanales (Sin Oferta / N/A)</span>
                                  <span className="text-[10px] bg-amber-500/20 text-amber-300 font-bold px-1.5 py-0.5 rounded">{comboStats.sinOfertaCount}</span>
                                </button>

                                <button
                                  onClick={() => setPromoFilterMode('with_promo')}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs text-left flex justify-between items-center transition-colors ${
                                    promoFilterMode === 'with_promo' ? 'bg-red-600/30 text-red-300 font-bold border border-red-500/50' : 'text-slate-400 hover:bg-slate-800/50'
                                  }`}
                                >
                                  <span>🏷️ Artículos con Oferta / Combo</span>
                                  <span className="text-[10px] bg-slate-950 px-1.5 py-0.5 rounded text-slate-400">{data.length - comboStats.sinOfertaCount}</span>
                                </button>
                              </div>
                            </div>

                            {/* Checkboxes por cada combo */}
                            <div className="space-y-1.5">
                              <div className="flex justify-between items-center">
                                <label className="text-[10px] text-slate-400 uppercase font-bold">Combos específicos</label>
                                {columnFilters.selectedCombos.length > 0 && (
                                  <button 
                                    onClick={() => setColumnFilters(f => ({ ...f, selectedCombos: [] }))}
                                    className="text-[10px] text-red-400 hover:underline"
                                  >
                                    Deseleccionar
                                  </button>
                                )}
                              </div>
                              <div className="max-h-36 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                                <label className="flex items-center justify-between p-1.5 hover:bg-slate-800/60 rounded cursor-pointer text-xs">
                                  <div className="flex items-center gap-2 truncate">
                                    <input
                                      type="checkbox"
                                      checked={columnFilters.selectedCombos.includes('__SIN_COMBO__')}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        setColumnFilters(f => ({
                                          ...f,
                                          selectedCombos: checked 
                                            ? [...f.selectedCombos, '__SIN_COMBO__'] 
                                            : f.selectedCombos.filter(c => c !== '__SIN_COMBO__')
                                        }));
                                      }}
                                      className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-0"
                                    />
                                    <span className="text-amber-300 font-medium truncate">Sin Oferta / N/A (Semanales)</span>
                                  </div>
                                  <span className="text-[10px] text-slate-500 font-mono shrink-0 ml-2">{comboStats.sinOfertaCount}</span>
                                </label>

                                {Array.from(comboStats.counts.entries()).map(([comboName, count]) => (
                                  <label key={comboName} className="flex items-center justify-between p-1.5 hover:bg-slate-800/60 rounded cursor-pointer text-xs">
                                    <div className="flex items-center gap-2 truncate">
                                      <input
                                        type="checkbox"
                                        checked={columnFilters.selectedCombos.includes(comboName)}
                                        onChange={(e) => {
                                          const checked = e.target.checked;
                                          setColumnFilters(f => ({
                                            ...f,
                                            selectedCombos: checked 
                                              ? [...f.selectedCombos, comboName] 
                                              : f.selectedCombos.filter(c => c !== comboName)
                                          }));
                                        }}
                                        className="rounded border-slate-700 bg-slate-950 text-red-500 focus:ring-0"
                                      />
                                      <span className="text-slate-300 truncate">{comboName}</span>
                                    </div>
                                    <span className="text-[10px] text-slate-500 font-mono shrink-0 ml-2">{count}</span>
                                  </label>
                                ))}
                              </div>
                            </div>

                            <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-800">
                              <button 
                                onClick={() => {
                                  setPromoFilterMode('all');
                                  setSelectedCombo('');
                                  setColumnFilters(f => ({ ...f, selectedCombos: [] }));
                                  setOpenPopover(null);
                                }}
                                className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                              >
                                Limpiar
                              </button>
                              <button 
                                onClick={() => setOpenPopover(null)}
                                className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition-colors"
                              >
                                Listo
                              </button>
                            </div>
                          </div>
                        )}
                      </th>

                      {/* PACK (Unid.) */}
                      <th className="px-3 py-4 border-b border-slate-800 select-none whitespace-nowrap" title="Unidades que trae el bulto cerrado en formato PACK">
                        <span className="text-sky-400">PACK (Unid.)</span>
                      </th>

                      {/* CAJA (Unid.) */}
                      <th className="px-3 py-4 border-b border-slate-800 select-none whitespace-nowrap" title="Unidades que trae el bulto cerrado en formato CAJA">
                        <span className="text-amber-400">CAJA (Unid.)</span>
                      </th>

                      {/* PRECIO */}
                      <th className="px-6 py-4 border-b border-slate-800 select-none relative">
                        <div className="flex items-center justify-between gap-1.5">
                          <div 
                            onClick={() => handleSort('precio')} 
                            className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors flex-1"
                            title="Ordenar por Precio Base"
                          >
                            <span>Precio</span>
                            {sortColumn === 'precio' ? (
                              sortDirection === 'asc' ? <ArrowUp size={12} className="text-red-400 shrink-0" /> : <ArrowDown size={12} className="text-red-400 shrink-0" />
                            ) : (
                              <ArrowUpDown size={12} className="opacity-30 group-hover:opacity-100 shrink-0" />
                            )}
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpenPopover(openPopover === 'precio' ? null : 'precio'); }}
                            className={`p-1 rounded hover:bg-slate-800 transition-colors ${columnFilters.precioMin || columnFilters.precioMax ? 'text-red-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Filtrar Rango de Precio Base"
                          >
                            <Filter size={12} />
                          </button>
                        </div>

                        {openPopover === 'precio' && (
                          <div 
                            onClick={(e) => e.stopPropagation()} 
                            className="absolute top-full right-0 mt-2 z-50 w-64 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl p-3.5 text-slate-200 normal-case font-normal animate-slide-up"
                          >
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                              <span className="text-xs font-bold text-slate-300">Rango de Precio Base</span>
                              <button onClick={() => setOpenPopover(null)} className="text-slate-400 hover:text-white"><X size={14} /></button>
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[10px] text-slate-400 uppercase font-bold">Precio Fidelizado ($)</label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  placeholder="Mín $"
                                  value={columnFilters.precioMin}
                                  onChange={(e) => setColumnFilters(f => ({ ...f, precioMin: e.target.value }))}
                                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500"
                                />
                                <span className="text-slate-500">-</span>
                                <input
                                  type="number"
                                  placeholder="Máx $"
                                  value={columnFilters.precioMax}
                                  onChange={(e) => setColumnFilters(f => ({ ...f, precioMax: e.target.value }))}
                                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500"
                                />
                              </div>
                            </div>

                            <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-800">
                              <button 
                                onClick={() => {
                                  setColumnFilters(f => ({ ...f, precioMin: '', precioMax: '' }));
                                  setOpenPopover(null);
                                }}
                                className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                              >
                                Limpiar
                              </button>
                              <button 
                                onClick={() => setOpenPopover(null)}
                                className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition-colors"
                              >
                                Listo
                              </button>
                            </div>
                          </div>
                        )}
                      </th>

                      {/* FINAL */}
                      <th className="px-6 py-4 border-b border-slate-800 select-none relative">
                        <div className="flex items-center justify-between gap-1.5">
                          <div 
                            onClick={() => handleSort('final')} 
                            className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors flex-1"
                            title="Ordenar por Precio Final"
                          >
                            <span>Final</span>
                            {sortColumn === 'final' ? (
                              sortDirection === 'asc' ? <ArrowUp size={12} className="text-red-400 shrink-0" /> : <ArrowDown size={12} className="text-red-400 shrink-0" />
                            ) : (
                              <ArrowUpDown size={12} className="opacity-30 group-hover:opacity-100 shrink-0" />
                            )}
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpenPopover(openPopover === 'final' ? null : 'final'); }}
                            className={`p-1 rounded hover:bg-slate-800 transition-colors ${columnFilters.finalMin || columnFilters.finalMax ? 'text-red-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Filtrar Rango de Precio Final"
                          >
                            <Filter size={12} />
                          </button>
                        </div>

                        {openPopover === 'final' && (
                          <div 
                            onClick={(e) => e.stopPropagation()} 
                            className="absolute top-full right-0 mt-2 z-50 w-64 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl p-3.5 text-slate-200 normal-case font-normal animate-slide-up"
                          >
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                              <span className="text-xs font-bold text-slate-300">Rango de Precio Final</span>
                              <button onClick={() => setOpenPopover(null)} className="text-slate-400 hover:text-white"><X size={14} /></button>
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[10px] text-slate-400 uppercase font-bold">Precio con Oferta ($)</label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  placeholder="Mín $"
                                  value={columnFilters.finalMin}
                                  onChange={(e) => setColumnFilters(f => ({ ...f, finalMin: e.target.value }))}
                                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500"
                                />
                                <span className="text-slate-500">-</span>
                                <input
                                  type="number"
                                  placeholder="Máx $"
                                  value={columnFilters.finalMax}
                                  onChange={(e) => setColumnFilters(f => ({ ...f, finalMax: e.target.value }))}
                                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500"
                                />
                              </div>
                            </div>

                            <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-800">
                              <button 
                                onClick={() => {
                                  setColumnFilters(f => ({ ...f, finalMin: '', finalMax: '' }));
                                  setOpenPopover(null);
                                }}
                                className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                              >
                                Limpiar
                              </button>
                              <button 
                                onClick={() => setOpenPopover(null)}
                                className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition-colors"
                              >
                                Listo
                              </button>
                            </div>
                          </div>
                        )}
                      </th>

                      <th className="px-6 py-4 border-b border-slate-800 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50 text-xs">
                    {paginatedData.length > 0 ? paginatedData.map((row) => {

                      const manualFinalVal = row.precio_final !== null && row.precio_final !== undefined && row.precio_final !== ''
                        ? parsePriceNumber(row.precio_final)
                        : null;
                      const finalPrice = manualFinalVal !== null && manualFinalVal > 0
                        ? manualFinalVal
                        : calculateFinalPrice(row.precio_fidelizado, row.combo);
                      const selectedPromo = PROMOS.find(p => p.id === selectedPromoId);
                      const effectiveBulto = getEffectiveBulto(row);
                      const boxInfo = effectiveBulto.units >= 2
                        ? calculateBoxPricing(row.precio_fidelizado, row.combo, effectiveBulto.units, manualFinalVal, selectedPromo)
                        : null;
                      const cleanCode = String(row.codigo || '').trim();
                      const rawSavedBulto = Number(row.unidades_bulto) || 0;
                      const savedBultoType: BultoType | null = rawSavedBulto >= 2 ? getBultoLabel(row.tipo_bulto) : null;
                      const draftPackValue = bultoDrafts[cleanCode]?.pack !== undefined
                        ? bultoDrafts[cleanCode].pack!
                        : (savedBultoType === 'PACK' ? String(rawSavedBulto) : '');
                      const draftCajaValue = bultoDrafts[cleanCode]?.caja !== undefined
                        ? bultoDrafts[cleanCode].caja!
                        : (savedBultoType === 'CAJA' ? String(rawSavedBulto) : '');
                      const isSelected = selectedIds.has(row.id);
                      const outOfStock = row.stock <= 0;
                      const isEditing = editingId === row.id;

                      return (
                        <tr 
                          key={row.id} 
                          className={`group transition-all duration-150 ${isSelected ? 'bg-red-600/5' : 'hover:bg-slate-800/20'} ${outOfStock ? 'opacity-60' : ''}`}
                          onClick={() => !isEditing && toggleSelectItem(row.id)}
                        >
                          <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                            <input 
                              type="checkbox" 
                              checked={isSelected}
                              onChange={() => toggleSelectItem(row.id)}
                              className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-red-600 focus:ring-red-500 focus:ring-offset-slate-900"
                            />
                          </td>
                          <td className="px-6 py-4">
                            {isEditing ? (
                              <div className="flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
                                <input 
                                  className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white w-full"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  placeholder="Nombre del artículo"
                                />
                                <div className="flex gap-2">
                                  <input 
                                    className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white text-[10px] w-24"
                                    value={editCode}
                                    onChange={(e) => setEditCode(e.target.value)}
                                    placeholder="Código"
                                  />
                                  {((isEditing ? editCombo : row.combo) || '').toLowerCase().includes('llevando') && (
                                    <input 
                                      className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white text-[10px] w-20"
                                      value={editUnits}
                                      onChange={(e) => setEditUnits(e.target.value)}
                                      placeholder="Unid."
                                      type="number"
                                      min="1"
                                      title="Cantidad de unidades que debe llevar el cliente"
                                    />
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <span className="text-white font-semibold group-hover:text-red-400 transition-colors uppercase">{row.articulo || '(Sin descripción)'}</span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] text-slate-500 font-mono tracking-tighter">ID: {row.codigo}</span>
                                  {(row.combo || '').toLowerCase().includes('llevando') && row.cantidades && (
                                    <span className="text-[10px] bg-red-600/20 text-red-400 px-1 rounded font-bold">REQ: {row.cantidades}</span>
                                  )}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-slate-400 font-mono text-[10px]">{row.fecha_desde}</span>
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-slate-400 font-mono text-[10px]">{row.fecha_hasta}</span>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`px-2 py-1 rounded text-[10px] font-bold ${outOfStock ? 'bg-red-500/10 text-red-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
                              {row.stock} un.
                            </span>
                          </td>
                          <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                            {isEditing ? (
                              <select
                                className="bg-slate-800 border border-red-500/60 rounded px-2 py-1 text-red-300 font-bold text-xs focus:outline-none focus:border-red-400 cursor-pointer max-w-[130px]"
                                value={editCombo}
                                onChange={(e) => {
                                  const newCombo = e.target.value;
                                  setEditCombo(newCombo);
                                  if (editPrice && !isNaN(parseFloat(editPrice))) {
                                    const calc = calculateFinalPrice(editPrice, newCombo);
                                    setEditFinalPrice(String(calc));
                                  }
                                }}
                              >
                                <option value="">(Sin combo / N/A)</option>
                                {allComboOptions.map((c) => (
                                  <option key={c} value={c}>{c}</option>
                                ))}
                              </select>
                            ) : (
                              <span className={`px-2 py-1 rounded text-[10px] font-bold ${row.combo ? 'bg-red-500/10 text-red-400' : 'text-slate-600'}`}>
                                {row.combo || 'N/A'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-4" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min="2"
                                max="999"
                                placeholder="Pack"
                                value={draftPackValue}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setBultoDrafts(prev => ({
                                    ...prev,
                                    [cleanCode]: { ...(prev[cleanCode] || {}), pack: val }
                                  }));
                                }}
                                onBlur={() => commitBultoColumn(row, 'PACK')}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                className={`w-16 bg-slate-900 rounded-md px-2 py-1 text-xs font-mono text-center focus:outline-none transition-colors ${
                                  savedBultoType === 'PACK'
                                    ? 'border border-sky-500/70 text-sky-300'
                                    : 'border border-slate-700 hover:border-sky-500/50 focus:border-sky-400 text-sky-200'
                                }`}
                                title="Ingresar unidades si el producto viene en PACK"
                              />
                              {savingBultoCode === cleanCode && effectiveBulto.type === 'PACK' && (
                                <Loader2 size={12} className="animate-spin text-sky-400 shrink-0" />
                              )}
                              {savedBultoCode === cleanCode && savedBultoType === 'PACK' && (
                                <Check size={12} className="text-emerald-400 shrink-0" />
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-4" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min="2"
                                max="999"
                                placeholder="Caja"
                                value={draftCajaValue}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setBultoDrafts(prev => ({
                                    ...prev,
                                    [cleanCode]: { ...(prev[cleanCode] || {}), caja: val }
                                  }));
                                }}
                                onBlur={() => commitBultoColumn(row, 'CAJA')}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                className={`w-16 bg-slate-900 rounded-md px-2 py-1 text-xs font-mono text-center focus:outline-none transition-colors ${
                                  savedBultoType === 'CAJA'
                                    ? 'border border-amber-500/70 text-amber-300'
                                    : 'border border-slate-700 hover:border-amber-500/50 focus:border-amber-400 text-amber-200'
                                }`}
                                title="Ingresar unidades si el producto viene en CAJA"
                              />
                              {savingBultoCode === cleanCode && effectiveBulto.type === 'CAJA' && (
                                <Loader2 size={12} className="animate-spin text-amber-400 shrink-0" />
                              )}
                              {savedBultoCode === cleanCode && savedBultoType === 'CAJA' && (
                                <Check size={12} className="text-emerald-400 shrink-0" />
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-slate-500" onClick={(e) => e.stopPropagation()}>
                            {isEditing ? (
                              <input
                                className="bg-slate-800 border border-amber-500/60 rounded px-2 py-1 text-amber-300 font-mono w-28 text-xs focus:outline-none focus:border-amber-400"
                                value={editPrice}
                                onChange={(e) => setEditPrice(e.target.value)}
                                placeholder="Precio"
                                type="number"
                                min="0"
                                step="0.01"
                                title="Precio fidelizado (antes del descuento)"
                              />
                            ) : (
                              <span className="line-through decoration-red-500/30">{formatCurrency(row.precio_fidelizado)}</span>
                            )}
                          </td>
                          <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center gap-2">
                              {isEditing ? (
                                <div className="flex flex-col gap-1">
                                  <input
                                    className="bg-slate-800 border border-emerald-500/60 rounded px-2 py-1 text-emerald-400 font-bold w-24 text-xs focus:outline-none focus:border-emerald-400"
                                    value={editFinalPrice}
                                    onChange={(e) => setEditFinalPrice(e.target.value)}
                                    placeholder="Precio Final"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    title="Precio final (después del descuento/promo)"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const calc = calculateFinalPrice(editPrice, editCombo);
                                      setEditFinalPrice(String(calc));
                                    }}
                                    className="text-[9px] text-slate-500 hover:text-slate-300 text-left underline"
                                  >
                                    Auto-calcular
                                  </button>
                                </div>
                              ) : (
                                <div className="flex flex-col gap-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="text-emerald-400 font-bold text-sm">
                                      {formatCurrency(finalPrice)}
                                    </span>
                                    {row.precio_final !== null && row.precio_final !== undefined && row.precio_final !== '' && (
                                      <span className="text-[8px] bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded font-mono font-bold" title="Modificado manualmente">Manual</span>
                                    )}
                                  </div>
                                  {boxInfo && (
                                    <div className="flex flex-col gap-0.5 mt-0.5 pt-1 border-t border-slate-800/70">
                                      <span className={`text-[10px] font-semibold whitespace-nowrap ${effectiveBulto.type === 'PACK' ? 'text-sky-300' : 'text-amber-300'}`}>
                                        {effectiveBulto.type} x{boxInfo.units}: {formatCurrency(boxInfo.boxOfferPrice)}
                                        {boxInfo.freeUnits > 0 ? ` (${boxInfo.paidUnits}+${boxInfo.freeUnits})` : ''}
                                      </span>
                                      {boxInfo.promoMinUnitsWarning && (
                                        <span className="text-[9px] bg-rose-500/10 text-rose-300 px-1 rounded w-fit">
                                          Mín. {boxInfo.promoMinUnitsWarning} un.
                                        </span>
                                      )}
                                      {boxInfo.hasWallet && selectedPromo && (
                                        <span className="text-[10px] text-emerald-300 font-bold whitespace-nowrap">
                                          {selectedPromo.name}: {formatCurrency(boxInfo.boxFinalPrice)} ({formatCurrency(boxInfo.unitFinalPrice)} c/u)
                                        </span>
                                      )}
                                      {boxInfo.hasWallet && selectedPromo && (boxInfo.belowMinPurchase || boxInfo.capApplied) && (
                                        <div className="flex flex-wrap gap-1 mt-0.5">
                                          {boxInfo.belowMinPurchase && selectedPromo.minPurchase && (
                                            <span className="text-[9px] bg-amber-500/10 text-amber-300 px-1 rounded">
                                              Mín. ${selectedPromo.minPurchase.toLocaleString('es-AR')}
                                            </span>
                                          )}
                                          {boxInfo.capApplied && selectedPromo.maxRebate && (
                                            <span className="text-[9px] bg-blue-500/10 text-blue-300 px-1 rounded">
                                              Tope -${selectedPromo.maxRebate.toLocaleString('es-AR')}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-2">
                              {isEditing ? (
                                <>
                                  <button
                                    onClick={() => handleUpdateRecord(row.id)}
                                    className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600/20 text-emerald-400 rounded-md hover:bg-emerald-600/40 text-xs font-bold transition-colors"
                                    title="Guardar cambios"
                                  >
                                    <Check size={13} /> Guardar
                                  </button>
                                  <button
                                    onClick={() => setEditingId(null)}
                                    className="p-1.5 bg-slate-800 text-slate-400 rounded-md hover:bg-slate-700 transition-colors"
                                    title="Cancelar"
                                  >
                                    <X size={14} />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    onClick={() => handleEditStart(row)}
                                    className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-600/10 text-blue-400 rounded-md hover:bg-blue-600/25 text-[10px] font-bold transition-colors"
                                    title="Editar nombre, código, precio y unidades"
                                  >
                                    <Pencil size={11} /> Editar
                                  </button>
                                  <button
                                    onClick={() => handleDeleteRecord(row.id)}
                                    className="p-1.5 bg-red-600/10 text-red-400 rounded-md hover:bg-red-600/20 opacity-0 group-hover:opacity-100 transition-opacity"
                                    title="Eliminar"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    }) : (
                      <tr>
                        <td colSpan={11} className="px-6 py-16 text-center text-slate-600">
                          {isLoadingData ? (
                            <div className="flex flex-col items-center gap-3 py-6">
                              <Loader2 size={36} className="animate-spin text-red-500" />
                              <p className="text-slate-300 font-semibold text-sm">Cargando artículos de la extracción...</p>
                              <p className="text-slate-500 text-xs">Obteniendo datos del servidor, un momento por favor.</p>
                            </div>
                          ) : !selectedExtraction ? (
                            <div className="flex flex-col items-center gap-2">
                              <Package size={40} className="opacity-20 text-slate-500" />
                              <p className="text-slate-400 font-medium">Selecciona una extracción del historial para ver sus artículos.</p>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-2">
                              <Search size={40} className="opacity-20" />
                              <p className="italic">No hay artículos con los filtros aplicados para mostrar.</p>
                              {!showOutOfStock && (
                                <button
                                  onClick={() => setShowOutOfStock(true)}
                                  className="mt-2 text-xs text-emerald-400 hover:underline flex items-center gap-1 font-semibold"
                                >
                                  <Package size={13} />
                                  Mostrar todos los artículos (desactivar filtro de stock)
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Bar */}
              {sortedAndFilteredData.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-4 p-3.5 border-t border-slate-800 bg-slate-900/60 text-xs">
                  <div className="flex items-center gap-3 text-slate-400">
                    <span>
                      Mostrando {pageSize === 'all' ? 1 : (currentPage - 1) * pageSize + 1} a{' '}
                      {pageSize === 'all' ? sortedAndFilteredData.length : Math.min(currentPage * pageSize, sortedAndFilteredData.length)} de{' '}
                      <strong className="text-white">{sortedAndFilteredData.length}</strong> artículos
                    </span>

                    <div className="flex items-center gap-1.5 ml-2">
                      <span className="text-[11px] text-slate-500">Filas:</span>
                      <select
                        value={pageSize}
                        onChange={(e) => {
                          const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                          setPageSize(val);
                          setCurrentPage(1);
                        }}
                        className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-300 text-xs focus:outline-none focus:border-red-500 cursor-pointer"
                      >
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                        <option value={200}>200</option>
                        <option value={500}>500</option>
                        <option value="all">Todos ({sortedAndFilteredData.length})</option>
                      </select>
                    </div>
                  </div>

                  {pageSize !== 'all' && totalPages > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setCurrentPage(1)}
                        disabled={currentPage === 1}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-xs font-bold"
                      >
                        « Primero
                      </button>
                      <button
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-xs"
                      >
                        ‹ Anterior
                      </button>

                      <span className="px-3 py-1 bg-slate-950 border border-slate-800 rounded text-slate-200 text-xs font-mono font-bold">
                        Pág. {currentPage} de {totalPages}
                      </span>

                      <button
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-xs"
                      >
                        Siguiente ›
                      </button>
                      <button
                        onClick={() => setCurrentPage(totalPages)}
                        disabled={currentPage === totalPages}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-xs font-bold"
                      >
                        Último »
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
