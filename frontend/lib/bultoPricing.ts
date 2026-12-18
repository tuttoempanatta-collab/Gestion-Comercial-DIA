export interface WalletPromo {
  id: string;
  name: string;
  day: string;
  discount: number;
  condition: string;
  maxRebate?: number;
  minPurchase?: number;
}

export interface BoxPricingResult {
  units: number;
  unitNormalPrice: number;
  boxNormalPrice: number;
  paidUnits: number;
  freeUnits: number;
  boxOfferPrice: number;
  unitOfferPrice: number;
  hasWallet: boolean;
  walletRebate: number;
  capApplied: boolean;
  belowMinPurchase: boolean;
  boxFinalPrice: number;
  unitFinalPrice: number;
}

export function getBultoLabel(articulo?: string | null): 'PACK' | 'CAJA' {
  const text = String(articulo || '');
  return /\blatas?\b|473\s*ml/i.test(text) ? 'PACK' : 'CAJA';
}

export function parsePriceNumber(priceStr: string | number | null | undefined): number {
  if (priceStr === null || priceStr === undefined || priceStr === '') return 0;
  if (typeof priceStr === 'number') {
    return isFinite(priceStr) ? priceStr : 0;
  }

  let s = String(priceStr).replace(/\$/g, '').replace(/\s+/g, '').trim();
  if (!s) return 0;

  if (s.includes(',')) {
    // Formato argentino con coma decimal: ej "12.200,00" o "5540,00"
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    // Si tiene múltiples puntos (ej "12.200.000"), todos son separadores de miles
    const dotMatches = s.match(/\./g);
    if (dotMatches && dotMatches.length > 1) {
      s = s.replace(/\./g, '');
    }
  }

  const parsed = parseFloat(s);
  return isNaN(parsed) || !isFinite(parsed) ? 0 : parsed;
}

export function calculateBoxPricing(
  unitNormalPriceInput: string | number | null | undefined,
  combo: string | null | undefined,
  unitsInput: number,
  manualUnitFinalPrice?: number | null,
  walletPromo?: WalletPromo | null
): BoxPricingResult {
  const units = Math.max(1, Math.floor(Number(unitsInput) || 1));
  const unitNormalPrice = Math.max(0, parsePriceNumber(unitNormalPriceInput));
  const boxNormalPrice = unitNormalPrice * units;

  let paidUnits = units;
  let freeUnits = 0;
  let boxOfferPrice = boxNormalPrice;

  if (
    manualUnitFinalPrice !== null &&
    manualUnitFinalPrice !== undefined &&
    isFinite(manualUnitFinalPrice) &&
    manualUnitFinalPrice > 0
  ) {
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
      boxOfferPrice =
        pairs * unitNormalPrice * (2 - discount / 100) + rem * unitNormalPrice;
    } else if (pctMatch) {
      const discount = parseInt(pctMatch[1], 10);
      boxOfferPrice = unitNormalPrice * (1 - discount / 100) * units;
    } else if (fixedMatch) {
      const fixedUnit = parsePriceNumber(fixedMatch[1]);
      boxOfferPrice = fixedUnit * units;
    }
  }

  const unitOfferPrice = boxOfferPrice / units;

  if (walletPromo && walletPromo.discount > 0) {
    const rawRebate = boxOfferPrice * walletPromo.discount;
    const capApplied = Boolean(
      walletPromo.maxRebate && walletPromo.maxRebate > 0 && rawRebate > walletPromo.maxRebate
    );
    const walletRebate =
      capApplied && walletPromo.maxRebate ? walletPromo.maxRebate : rawRebate;
    const belowMinPurchase = Boolean(
      walletPromo.minPurchase && walletPromo.minPurchase > 0 && boxOfferPrice < walletPromo.minPurchase
    );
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
