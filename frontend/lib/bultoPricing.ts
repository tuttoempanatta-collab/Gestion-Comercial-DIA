export type BultoType = 'PACK' | 'CAJA';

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
  promoSubLabel: string;
  promoMinUnitsWarning?: number;
}

export function getBultoLabel(tipoBulto?: string | null): BultoType {
  return String(tipoBulto || '').trim().toUpperCase() === 'PACK' ? 'PACK' : 'CAJA';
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
  let promoSubLabel = '';
  let promoMinUnitsWarning: number | undefined;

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
        boxOfferPrice =
          pairs * unitNormalPrice * (2 - discount / 100) + rem * unitNormalPrice;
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
