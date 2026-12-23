import { jsPDF } from 'jspdf';
import { BultoType, getBultoLabel, parsePriceNumber } from './bultoPricing';

export interface PosterData {
  codigo: string;
  articulo: string;
  combo: string;
  precioOriginal: string;
  precioFinal: number;
  desde: string;
  hasta: string;
  cashbackPrice?: number;
  cashbackLabel?: string;
  cashbackCondition?: string;
  cashbackPercentage?: string;
  cashbackDay?: string;
  requiredUnits?: number;
  isBoxMode?: boolean;
  boxUnits?: number;
  boxPaidUnits?: number;
  boxFreeUnits?: number;
  boxOfferPrice?: number;
  boxFinalPrice?: number;
  boxUnitFinalPrice?: number;
  boxUnitOfferPrice?: number;
  boxCapApplied?: boolean;
  boxCapAmount?: number;
  boxType?: BultoType;
  boxPromoSubtitle?: string;
}

function formatArAmount(value: number): string {
  if (!isFinite(value)) return '0';
  const rounded = Math.round(value);
  return rounded.toLocaleString('es-AR');
}

export const generatePosters = (items: PosterData[], previewOnly: boolean = false): string | void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  items.forEach((item, index) => {
    if (index > 0) {
      doc.addPage();
    }

    const PAGE_CENTER = 105;
    const isBoxPoster = Boolean(item.isBoxMode && item.boxUnits && item.boxUnits >= 2);
    const bultoLabel = getBultoLabel(item.boxType);
    const bultoClosedText = bultoLabel === 'PACK' ? 'PACK CERRADO' : 'CAJA CERRADA';

    // --- TOP BOXES ---
    doc.setDrawColor(0);
    doc.setLineWidth(1.4);
    
    let mainCombo = item.combo || 'OFERTA';
    let requiredUnits = 0;
    let comboNumber = '';
    let subCombo = '';
    let comboSymbol = '';
    const text = mainCombo.toLowerCase();
    
    const nxmMatch = text.match(/(\d+)\s*x\s*(\d+)/i);
    const llevandoMatch = text.match(/llevando\s*(\d+)/i);
    const is2do = text.includes('2d') || text.includes('segunda') || text.includes('segundo');
    const isLlevandoCombo = text.includes('llevando') || mainCombo.toUpperCase() === 'LLEVANDO';
    const manualUnits = typeof item.requiredUnits === 'string' ? parseInt(item.requiredUnits as string) : item.requiredUnits;
    
    if (nxmMatch) {
      // 1. NxM Combos (e.g. 3X2, 2X1, 4X3): requiredUnits = N (first digit)
      requiredUnits = parseInt(nxmMatch[1]);
      comboNumber = `${nxmMatch[1]}X${nxmMatch[2]}`;
      subCombo = isBoxPoster ? `${bultoLabel} X${item.boxUnits}` : `LLEVANDO ${nxmMatch[1]}`;
    } else if (is2do) {
      // 2. 2da / 2do Combos (e.g. 2DO AL 50%, 2DO AL 70%, 2DA UNIDAD): ALWAYS requiredUnits = 2
      requiredUnits = 2;
      const pctMatch = text.match(/(\d+)\s*(%)/);
      if (pctMatch) {
        comboNumber = pctMatch[1];
        comboSymbol = pctMatch[2];
        subCombo = isBoxPoster ? `${bultoLabel} X${item.boxUnits}` : '2da UNIDAD';
      } else {
        comboNumber = '2da';
        subCombo = isBoxPoster ? `${bultoLabel} X${item.boxUnits}` : 'UNIDAD';
      }
    } else if (isLlevandoCombo) {
      // 3. LLEVANDO Combos: ONLY category where manualUnits / user override is allowed
      comboNumber = 'LLEVANDO';
      if (manualUnits && manualUnits > 0) {
        requiredUnits = manualUnits;
      } else if (llevandoMatch) {
        requiredUnits = parseInt(llevandoMatch[1]);
      } else {
        requiredUnits = 1;
      }
      subCombo = isBoxPoster
        ? `${bultoLabel} X${item.boxUnits}`
        : `${requiredUnits} UNIDAD${requiredUnits === 1 ? '' : 'ES'}`;
    } else if (text.includes('%')) {
      // 4. Simple Percentage Combos (e.g. 25%, 40%, 15%, 50% without 2do): individual promo, requiredUnits = 0
      requiredUnits = 0;
      const pctMatch = text.match(/(\d+)\s*(%)/);
      if (pctMatch) {
        comboNumber = pctMatch[1];
        comboSymbol = pctMatch[2];
        subCombo = isBoxPoster ? `${bultoLabel} X${item.boxUnits}` : 'DESCUENTO';
      }
    } else {
      // 5. Fallback combo
      comboNumber = isBoxPoster && (!item.combo || mainCombo.toUpperCase() === 'N/A') ? bultoLabel : mainCombo.toUpperCase();
      subCombo = isBoxPoster ? `X${item.boxUnits} UNID.` : '';
      requiredUnits = 0;
    }

    const smallBoxWidth = 50;
    const largeBoxWidth = 128;
    const boxGap = 2;
    const totalHeaderWidth = smallBoxWidth + boxGap + largeBoxWidth;
    const headerStartX = PAGE_CENTER - (totalHeaderWidth / 2);

    doc.rect(headerStartX, 65, smallBoxWidth, 28); 
    doc.setFont('helvetica', 'bold');
    
    let numSize = 66; 
    let symSize = 32;
    doc.setFontSize(numSize);
    let numWidth = doc.getTextWidth(comboNumber);
    doc.setFontSize(symSize);
    let symWidth = comboSymbol ? doc.getTextWidth(comboSymbol) : 0;
    
    let totalComboWidth = numWidth + symWidth + (comboSymbol ? 1 : 0);
    while (totalComboWidth > 47 && numSize > 30) {
      numSize -= 2;
      doc.setFontSize(numSize);
      numWidth = doc.getTextWidth(comboNumber);
      symSize = Math.max(16, numSize * 0.5);
      doc.setFontSize(symSize);
      symWidth = comboSymbol ? doc.getTextWidth(comboSymbol) : 0;
      totalComboWidth = numWidth + symWidth + (comboSymbol ? 1 : 0);
    }
    
    const smallBoxCenterX = headerStartX + (smallBoxWidth / 2);
    
    if (comboNumber === 'LLEVANDO' && !isBoxPoster) {
      // Special vertical layout: [LLEVANDO] [2] [UNIDADES]
      const numVal = parseInt(subCombo.split(' ')[0]);
      const unitText = numVal === 1 ? 'UNIDAD' : 'UNIDADES';
      
      doc.setFontSize(14);
      doc.text('LLEVANDO', smallBoxCenterX, 74, { align: 'center' });
      doc.setFontSize(50);
      doc.text(numVal.toString(), smallBoxCenterX, 86, { align: 'center' });
      doc.setFontSize(12);
      doc.text(unitText, smallBoxCenterX, 91, { align: 'center' });
    } else {
      // Standard layout
      let numSize = 66; 
      let symSize = 32;
      doc.setFontSize(numSize);
      let numWidth = doc.getTextWidth(comboNumber);
      
      // Safety check for very long text in standard layout
      while (numWidth > 45 && numSize > 20) {
        numSize -= 4;
        doc.setFontSize(numSize);
        numWidth = doc.getTextWidth(comboNumber);
      }

      doc.setFontSize(symSize);
      let symWidth = comboSymbol ? doc.getTextWidth(comboSymbol) : 0;
      
      let totalComboWidth = numWidth + symWidth + (comboSymbol ? 1 : 0);
      while (totalComboWidth > 47 && numSize > 30) {
        numSize -= 2;
        doc.setFontSize(numSize);
        numWidth = doc.getTextWidth(comboNumber);
        symSize = Math.max(16, numSize * 0.5);
        doc.setFontSize(symSize);
        symWidth = comboSymbol ? doc.getTextWidth(comboSymbol) : 0;
        totalComboWidth = numWidth + symWidth + (comboSymbol ? 1 : 0);
      }
      
      const comboStartX = smallBoxCenterX - (totalComboWidth / 2);
      
      doc.setFontSize(numSize);
      doc.text(comboNumber, comboStartX, isBoxPoster && subCombo ? 83 : 85); 
      if (comboSymbol) {
        doc.setFontSize(symSize);
        doc.text(comboSymbol, comboStartX + numWidth + 1, isBoxPoster && subCombo ? 83 : 85);
      }
      if (subCombo) {
        doc.setFontSize(isBoxPoster ? 13 : 16);
        doc.text(subCombo, smallBoxCenterX, isBoxPoster ? 91 : 92, { align: 'center' });
      }
    }

    const largeBoxStartX = headerStartX + smallBoxWidth + boxGap;
    const largeBoxCenterX = largeBoxStartX + (largeBoxWidth / 2);
    doc.setDrawColor(0);
    doc.setLineWidth(1.4);
    doc.rect(largeBoxStartX, 65, largeBoxWidth, 28, 'S');
    doc.setTextColor(0, 0, 0); 
    
    let legend1Size = 30;
    const legend1Text = isBoxPoster
      ? `${bultoClosedText} X${item.boxUnits}`
      : 'AHORRÁ CON TU COMPRA';
    doc.setFontSize(legend1Size);
    while (doc.getTextWidth(legend1Text) > (largeBoxWidth - 10) && legend1Size > 12) {
      legend1Size -= 1;
      doc.setFontSize(legend1Size);
    }
    doc.text(legend1Text, largeBoxCenterX, 78, { align: 'center' });
    
    let legend2Size = 20;
    const legend2Text = isBoxPoster
      ? (item.boxPromoSubtitle
          ? item.boxPromoSubtitle
          : (item.boxFreeUnits && item.boxFreeUnits > 0
              ? `PAGÁS ${item.boxPaidUnits} · LLEVÁS ${item.boxUnits}`
              : `PRECIO POR ${bultoClosedText}`))
      : 'PAGÁS CADA UNO';
    doc.setFontSize(legend2Size);
    while (doc.getTextWidth(legend2Text) > (largeBoxWidth - 10) && legend2Size > 10) {
      legend2Size -= 1;
      doc.setFontSize(legend2Size);
    }
    doc.text(legend2Text, largeBoxCenterX, 88, { align: 'center' });
    
    doc.setTextColor(0, 0, 0);

    // --- Legal & Title ---
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('Ver legales de esta promoción en diaonline.com.ar', PAGE_CENTER, 100, { align: 'center' });
    
    const hasCashback = isBoxPoster
      ? Boolean(item.boxFinalPrice !== undefined && item.cashbackLabel)
      : !!item.cashbackPrice;
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    let headerTitle = '';
    if (isBoxPoster) {
      headerTitle = hasCashback
        ? `${bultoLabel} X${item.boxUnits} con ${item.cashbackLabel} (-${item.cashbackPercentage})`
        : `PRECIO ${bultoClosedText} (${item.boxUnits} UNIDADES)`;
    } else {
      headerTitle = hasCashback ? `Precio con ${item.cashbackLabel} (-${item.cashbackPercentage})` : 'Precio con descuento';
      if (requiredUnits > 0) {
        headerTitle += ` LLEVANDO ${requiredUnits} UNIDADES`;
      }
    }
    
    let hFontSize = 28;
    doc.setFontSize(hFontSize);
    while (doc.getTextWidth(headerTitle) > 195 && hFontSize > 14) {
      hFontSize -= 1;
      doc.setFontSize(hFontSize);
    }
    doc.text(headerTitle, PAGE_CENTER, 112, { align: 'center' });
    
    if (hasCashback && item.cashbackDay) {
      const dayText = `VÁLIDO: ${item.cashbackDay.toUpperCase()}`;
      doc.setFontSize(22);
      const dayW = doc.getTextWidth(dayText) + 8;
      const dayH = 8;
      doc.setDrawColor(0);
      doc.setLineWidth(0.8);
      (doc as any).roundedRect(PAGE_CENTER - (dayW / 2), 115, dayW, dayH, 2.5, 2.5, 'S');
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'bold');
      doc.text(dayText, PAGE_CENTER, 121, { align: 'center' });
    }

    if (hasCashback && item.cashbackCondition) {
      doc.setFont('helvetica', 'normal');
      let condText = item.cashbackCondition;
      if (isBoxPoster && item.boxCapApplied && item.boxCapAmount) {
        condText += ` · Tope máx. aplicado: -$${formatArAmount(item.boxCapAmount)}`;
      }
      let condSize = 14;
      doc.setFontSize(condSize);
      while (doc.getTextWidth(condText) > 195 && condSize > 9) {
        condSize -= 0.5;
        doc.setFontSize(condSize);
      }
      const condY = item.cashbackDay ? 128 : 120;
      doc.text(condText, PAGE_CENTER, condY, { align: 'center' });
    }

    if (isBoxPoster && item.boxUnits) {
      // --- BOX MODE: MAIN GIGANTIC BOX PRICE (SAME VERTICAL HEIGHT AS UNIT POSTER) ---
      const boxDisplayPrice = hasCashback
        ? (item.boxFinalPrice ?? item.cashbackPrice ?? 0)
        : (item.boxOfferPrice ?? item.precioFinal);
      const priceFull = formatArAmount(boxDisplayPrice);
      const targetFontSize = hasCashback ? 210 : 220;
      const symSize = 70;
      const maxDigitsWidth = 178;
      doc.setFont('helvetica', 'bold');

      doc.setFontSize(symSize);
      const dollarW = doc.getTextWidth('$');

      let fontSize = targetFontSize;
      doc.setFontSize(fontSize);
      let rawPriceWidth = doc.getTextWidth(priceFull);
      let hScale = rawPriceWidth > maxDigitsWidth ? maxDigitsWidth / rawPriceWidth : 1;

      while (hScale < 0.68 && fontSize > 140) {
        fontSize -= 5;
        doc.setFontSize(fontSize);
        rawPriceWidth = doc.getTextWidth(priceFull);
        hScale = rawPriceWidth > maxDigitsWidth ? maxDigitsWidth / rawPriceWidth : 1;
      }

      const effectivePriceWidth = rawPriceWidth * hScale;
      const totalGroupW = dollarW + 2 + effectivePriceWidth;
      const groupStartX = PAGE_CENTER - (totalGroupW / 2);
      const priceBaselineY = 185;

      doc.setFontSize(symSize);
      doc.text('$', groupStartX, priceBaselineY, { horizontalScale: 1 });

      doc.saveGraphicsState();
      doc.setFontSize(fontSize);
      doc.text(priceFull, groupStartX + dollarW + 2, priceBaselineY, { horizontalScale: hScale });
      doc.restoreGraphicsState();
      (doc as any).internal.write('100 Tz');

      // --- PRODUCT DESCRIPTION ---
      doc.setFont('helvetica', 'normal');
      let descSize = 54;
      doc.setFontSize(descSize);
      let splitTitle = doc.splitTextToSize(item.articulo.toUpperCase(), 185);
      while (splitTitle.length > 2 && descSize > 30) {
        descSize -= 2;
        doc.setFontSize(descSize);
        splitTitle = doc.splitTextToSize(item.articulo.toUpperCase(), 185);
      }
      if (splitTitle.length > 2) splitTitle = splitTitle.slice(0, 2);
      doc.text(splitTitle, PAGE_CENTER, 205, { align: 'center', horizontalScale: 1 });

      // --- BOX MODE BOTTOM SECTION (CLOSED BOX NORMAL PRICE COMPARISON) ---
      const bottomY = 235;
      doc.setDrawColor(0);
      doc.setLineWidth(0.4);
      const unitNormalNum = parsePriceNumber(item.precioOriginal);
      const hasAntes = unitNormalNum > 0;
      const boxNormalFormatted = hasAntes ? formatArAmount(unitNormalNum * item.boxUnits) : '';

      if (hasCashback) {
        // BOX 1: OFERTA DIA (box offer price without wallet cashback)
        const box1W = 92;
        const box1H = 40;
        const box1X = hasAntes ? 15 : (PAGE_CENTER - box1W / 2);
        (doc as any).roundedRect(box1X, bottomY, box1W, box1H, 5, 5, 'S');

        const label1W = 45;
        const label1H = 7;
        const label1X = box1X + (box1W / 2) - (label1W / 2);
        const label1Y = bottomY - (label1H / 2);
        doc.setFillColor(255, 255, 255);
        (doc as any).roundedRect(label1X, label1Y, label1W, label1H, 3.5, 3.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('OFERTA DIA', box1X + (box1W / 2), bottomY + 1.5, { align: 'center' });

        const boxOfferStr = formatArAmount(item.boxOfferPrice ?? item.precioFinal);
        let offerPriceSize = 52;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(offerPriceSize);
        let offerNumW = doc.getTextWidth(boxOfferStr);
        doc.setFontSize(22);
        const symW1 = doc.getTextWidth('$');
        doc.setFontSize(11);
        const tagW1 = doc.getTextWidth(bultoLabel);
        while (symW1 + 2 + offerNumW + 2 + tagW1 > box1W - 8 && offerPriceSize > 22) {
          offerPriceSize -= 2;
          doc.setFontSize(offerPriceSize);
          offerNumW = doc.getTextWidth(boxOfferStr);
        }
        const totalW1 = symW1 + 2 + offerNumW + 2 + tagW1;
        const startX1 = box1X + (box1W / 2) - (totalW1 / 2);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(22);
        doc.text('$', startX1, bottomY + 22);
        doc.setFontSize(offerPriceSize);
        doc.text(boxOfferStr, startX1 + symW1 + 2, bottomY + 25);
        doc.setFontSize(11);
        doc.text(bultoLabel, startX1 + symW1 + 2 + offerNumW + 2, bottomY + 25);

        let sub1Text = `precio sin reintegro de ${item.cashbackLabel}`;
        let sub1Size = 10;
        doc.setFontSize(sub1Size);
        while (doc.getTextWidth(sub1Text) > box1W - 6 && sub1Size > 7) {
          sub1Size -= 0.5;
          doc.setFontSize(sub1Size);
        }
        doc.text(sub1Text, box1X + (box1W / 2), bottomY + 34, { align: 'center' });

        if (hasAntes) {
          // BOX 2: ANTES (Closed box normal price without promo, crossed out)
          const box2W = 80;
          const box2H = 27;
          const box2X = 115;
          const box2Y = bottomY + 13;
          (doc as any).roundedRect(box2X, box2Y, box2W, box2H, 3.5, 3.5, 'S');

          const label2W = 24;
          const label2H = 5;
          const label2X = box2X + (box2W / 2) - (label2W / 2);
          const label2Y = box2Y - (label2H / 2);
          doc.setFillColor(255, 255, 255);
          (doc as any).roundedRect(label2X, label2Y, label2W, label2H, 2.5, 2.5, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.text('ANTES', box2X + (box2W / 2), box2Y + 1, { align: 'center' });

          let antesPriceSize = 30;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(antesPriceSize);
          let opWidth = doc.getTextWidth(boxNormalFormatted);
          doc.setFontSize(15);
          const symW = doc.getTextWidth('$');
          doc.setFontSize(10);
          const cajaW = doc.getTextWidth(bultoLabel);
          while (symW + 2 + opWidth + 2 + cajaW > box2W - 8 && antesPriceSize > 14) {
            antesPriceSize -= 1;
            doc.setFontSize(antesPriceSize);
            opWidth = doc.getTextWidth(boxNormalFormatted);
          }
          const totalContentW = symW + 2 + opWidth + 2 + cajaW;
          const groupStartX2 = box2X + (box2W / 2) - (totalContentW / 2);
          doc.setFontSize(15);
          doc.text('$', groupStartX2, box2Y + 18);
          doc.setFontSize(antesPriceSize);
          doc.text(boxNormalFormatted, groupStartX2 + symW + 2, box2Y + 19);
          doc.setFontSize(10);
          doc.text(bultoLabel, groupStartX2 + symW + 2 + opWidth + 2, box2Y + 19);

          doc.setLineWidth(0.7);
          doc.line(box2X + 4, box2Y + 23, box2X + box2W - 4, box2Y + 8);
        }
      } else if (hasAntes) {
        // BOX MODE WITHOUT WALLET: single classic ANTES box on left with closed box normal price crossed out
        const antesX = 15;
        const antesW = 95;
        const antesH = 40;
        (doc as any).roundedRect(antesX, bottomY, antesW, antesH, 5, 5, 'S');

        const labelW = 45;
        const labelH = 7;
        const labelX = antesX + (antesW / 2) - (labelW / 2);
        const labelY = bottomY - (labelH / 2);
        doc.setFillColor(255, 255, 255);
        (doc as any).roundedRect(labelX, labelY, labelW, labelH, 3.5, 3.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.text('ANTES', antesX + (antesW / 2), bottomY + 1.5, { align: 'center' });

        let antesSize = 56;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(antesSize);
        let opW = doc.getTextWidth(boxNormalFormatted);
        doc.setFontSize(22);
        const sW = doc.getTextWidth('$');
        doc.setFontSize(13);
        const cW = doc.getTextWidth(bultoLabel);
        while (sW + 2 + opW + 2 + cW > antesW - 8 && antesSize > 22) {
          antesSize -= 2;
          doc.setFontSize(antesSize);
          opW = doc.getTextWidth(boxNormalFormatted);
        }
        const totalW = sW + 2 + opW + 2 + cW;
        const startX = antesX + (antesW / 2) - (totalW / 2);
        doc.setFontSize(22);
        doc.text('$', startX, bottomY + 23);
        doc.setFontSize(antesSize);
        doc.text(boxNormalFormatted, startX + sW + 2, bottomY + 26);
        doc.setFontSize(13);
        doc.text(bultoLabel, startX + sW + 2 + opW + 2, bottomY + 26);

        doc.setLineWidth(0.8);
        doc.line(antesX + 5, bottomY + 30, antesX + antesW - 5, bottomY + 12);
      }

      // --- METADATA ---
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(14);
      const validityText = `VIGENCIA: ${item.desde} AL ${item.hasta}`;
      doc.text(validityText, 15, 280);
      doc.text(`cod.${item.codigo}`, 190, 280, { align: 'right' });
      return;
    }

    // --- MAIN GIGANTIC PRICE ---
    const displayPrice = hasCashback ? (item.cashbackPrice || 0) : item.precioFinal;
    const priceFull = Math.floor(displayPrice).toString();
    const maxFontSize = priceFull.length >= 3 ? 230 : 280;
    doc.setFontSize(maxFontSize);
    let fontSize = maxFontSize; 
    let priceWidth = doc.getTextWidth(priceFull);
    while (priceWidth > 175 && fontSize > 100) {
      fontSize -= 5;
      doc.setFontSize(fontSize);
      priceWidth = doc.getTextWidth(priceFull);
    }
    const priceBaselineY = 185; 
    const priceStartX = PAGE_CENTER - (priceWidth / 2);
    doc.setFontSize(70);
    doc.text('$', priceStartX - 14, priceBaselineY); 
    doc.setFontSize(fontSize);
    doc.text(priceFull, PAGE_CENTER, priceBaselineY, { align: 'center' });

    // --- PRODUCT DESCRIPTION ---
    doc.setFont('helvetica', 'normal');
    let descSize = 54;
    doc.setFontSize(descSize);
    let splitTitle = doc.splitTextToSize(item.articulo.toUpperCase(), 185);
    while (splitTitle.length > 2 && descSize > 30) {
      descSize -= 2;
      doc.setFontSize(descSize);
      splitTitle = doc.splitTextToSize(item.articulo.toUpperCase(), 185);
    }
    if (splitTitle.length > 2) splitTitle = splitTitle.slice(0, 2);
    doc.text(splitTitle, PAGE_CENTER, 205, { align: 'center' });

    // --- BOTTOM SECTION ---
    const bottomY = 235;
    doc.setDrawColor(0);
    doc.setLineWidth(0.4);



    if (hasCashback) {
      // MODE PRO
      const hasAntes = item.precioOriginal && item.precioOriginal !== '0' && item.precioOriginal !== '0,00' && item.precioOriginal !== '';
      
      const box1W = 85;
      const box1H = 40;
      const box1X = hasAntes ? 15 : (PAGE_CENTER - box1W / 2);
      
      (doc as any).roundedRect(box1X, bottomY, box1W, box1H, 5, 5, 'S');
      
      const label1W = 45;
      const label1H = 7;
      const label1X = box1X + (box1W / 2) - (label1W / 2);
      const label1Y = bottomY - (label1H / 2);
      doc.setFillColor(255, 255, 255);
      (doc as any).roundedRect(label1X, label1Y, label1W, label1H, 3.5, 3.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text('OFERTA DIA', box1X + (box1W / 2), bottomY + 1.5, { align: 'center' });
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(26);
      doc.text('$', box1X + 4, bottomY + 22);
      
      doc.setFontSize(62); 
      const diaPriceText = Math.floor(item.precioFinal).toString();
      const dpWidth = doc.getTextWidth(diaPriceText);
      const dpXStart = box1X + (box1W / 2) - (dpWidth / 2);
      doc.text(diaPriceText, dpXStart, bottomY + 25);
      doc.setFontSize(14);
      doc.text('C /U', dpXStart + dpWidth + 3, bottomY + 25);
      
      doc.setFontSize(10);
      doc.text(`precio sin reintegro de ${item.cashbackLabel}`, box1X + (box1W / 2), bottomY + 34, { align: 'center' });
      
      if (hasAntes) {
        // BOX 2: ANTES
        doc.setFontSize(28);
        const opWidth = doc.getTextWidth(item.precioOriginal);
        doc.setFontSize(16);
        const symW = doc.getTextWidth('$');
        doc.setFontSize(12);
        const cuW = doc.getTextWidth('C /U');
        
        const totalContentW = symW + 3 + opWidth + 3 + cuW;
        const box2W = Math.max(45, totalContentW + 10);
        const box2H = 25;
        const box2X = box1X + box1W + 10;
        const box2Y = bottomY + 15;
        
        (doc as any).roundedRect(box2X, box2Y, box2W, box2H, 3, 3, 'S');
        
        const label2W = 20;
        const label2H = 5;
        const label2X = box2X + (box2W / 2) - (label2W / 2);
        const label2Y = box2Y - (label2H / 2);
      doc.setFillColor(255, 255, 255);
        (doc as any).roundedRect(label2X, label2Y, label2W, label2H, 2.5, 2.5, 'FD');
        doc.setFontSize(9);
        doc.text('ANTES', box2X + (box2W / 2), box2Y + 1, { align: 'center' });
        
        const groupStartX = box2X + (box2W / 2) - (totalContentW / 2);
        doc.setFontSize(16);
        doc.text('$', groupStartX, box2Y + 18);
        doc.setFontSize(28);
        doc.text(item.precioOriginal, groupStartX + symW + 3, box2Y + 18);
        doc.setFontSize(12);
        doc.text('C /U', groupStartX + symW + 3 + opWidth + 3, box2Y + 18);
        
        doc.setLineWidth(0.6);
        doc.line(box2X + 3, box2Y + 21, box2X + box2W - 3, box2Y + 8);
      }
    } else {
      // MODE BASIC
      const hasAntes = item.precioOriginal && item.precioOriginal !== '0' && item.precioOriginal !== '0,00' && item.precioOriginal !== '';
      
      if (hasAntes) {
        const antesX = 15;
        const antesW = 85;
        const antesH = 40;
        (doc as any).roundedRect(antesX, bottomY, antesW, antesH, 5, 5, 'S');
        
        const labelW = 45;
        const labelH = 7;
        const labelX = antesX + (antesW / 2) - (labelW / 2);
        const labelY = bottomY - (labelH / 2);
      doc.setFillColor(255, 255, 255);
        (doc as any).roundedRect(labelX, labelY, labelW, labelH, 3.5, 3.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.text('ANTES', antesX + (antesW / 2), bottomY + 1.5, { align: 'center' });
        
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(62);
        const opW = doc.getTextWidth(item.precioOriginal);
        doc.setFontSize(26);
        const sW = doc.getTextWidth('$');
        doc.setFontSize(18);
        const cW = doc.getTextWidth('C /U');
        
        const totalW = sW + 3 + opW + 3 + cW;
        const startX = antesX + (antesW / 2) - (totalW / 2);
        
        doc.setFontSize(26);
        doc.text('$', startX, bottomY + 22);
        doc.setFontSize(62); 
        doc.text(item.precioOriginal, startX + sW + 3, bottomY + 25);
        doc.setFontSize(18);
        doc.text('C /U', startX + sW + 3 + opW + 3, bottomY + 25);
        
        doc.setLineWidth(0.8);
        doc.line(antesX + 5, bottomY + 30, antesX + antesW - 5, bottomY + 12);
      }
    }

    // --- METADATA ---
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(14);
    let validityText = `VIGENCIA: ${item.desde} AL ${item.hasta}`;
    doc.text(validityText, 15, 280);
    doc.text(`cod.${item.codigo}`, 190, 280, { align: 'right' });


  });

  if (previewOnly) {
    return doc.output('datauristring');
  } else {
    const timestamp = new Date().getTime();
    doc.save(`carteles_dia_final_${timestamp}.pdf`);
  }
};
