import { jsPDF } from 'jspdf';
import { parsePriceNumber } from './bultoPricing';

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
      subCombo = isBoxPoster ? `CAJA X${item.boxUnits}` : `LLEVANDO ${nxmMatch[1]}`;
    } else if (is2do) {
      // 2. 2da / 2do Combos (e.g. 2DO AL 50%, 2DO AL 70%, 2DA UNIDAD): ALWAYS requiredUnits = 2
      requiredUnits = 2;
      const pctMatch = text.match(/(\d+)\s*(%)/);
      if (pctMatch) {
        comboNumber = pctMatch[1];
        comboSymbol = pctMatch[2];
        subCombo = isBoxPoster ? `CAJA X${item.boxUnits}` : '2da UNIDAD';
      } else {
        comboNumber = '2da';
        subCombo = isBoxPoster ? `CAJA X${item.boxUnits}` : 'UNIDAD';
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
        ? `CAJA X${item.boxUnits}`
        : `${requiredUnits} UNIDAD${requiredUnits === 1 ? '' : 'ES'}`;
    } else if (text.includes('%')) {
      // 4. Simple Percentage Combos (e.g. 25%, 40%, 15%, 50% without 2do): individual promo, requiredUnits = 0
      requiredUnits = 0;
      const pctMatch = text.match(/(\d+)\s*(%)/);
      if (pctMatch) {
        comboNumber = pctMatch[1];
        comboSymbol = pctMatch[2];
        subCombo = isBoxPoster ? `CAJA X${item.boxUnits}` : 'DESCUENTO';
      }
    } else {
      // 5. Fallback combo
      comboNumber = isBoxPoster && (!item.combo || mainCombo.toUpperCase() === 'N/A') ? 'CAJA' : mainCombo.toUpperCase();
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
      doc.text(comboNumber, comboStartX, 85); 
      if (comboSymbol) {
        doc.setFontSize(symSize);
        doc.text(comboSymbol, comboStartX + numWidth + 1, 85);
      }
      if (subCombo) {
        doc.setFontSize(16);
        doc.text(subCombo, smallBoxCenterX, 92, { align: 'center' });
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
      ? `CAJA CERRADA X${item.boxUnits}`
      : 'AHORRÁ CON TU COMPRA';
    doc.setFontSize(legend1Size);
    while (doc.getTextWidth(legend1Text) > (largeBoxWidth - 10) && legend1Size > 12) {
      legend1Size -= 1;
      doc.setFontSize(legend1Size);
    }
    doc.text(legend1Text, largeBoxCenterX, 78, { align: 'center' });
    
    let legend2Size = 20;
    const legend2Text = isBoxPoster
      ? (item.boxFreeUnits && item.boxFreeUnits > 0
          ? `PAGÁS ${item.boxPaidUnits} · LLEVÁS ${item.boxUnits}`
          : 'PRECIO POR BULTO CERRADO')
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
        ? `CAJA X${item.boxUnits} con ${item.cashbackLabel} (-${item.cashbackPercentage})`
        : `PRECIO CAJA CERRADA (${item.boxUnits} UNIDADES)`;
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
      // --- BOX MODE: CLEAR BOX LABEL + MAIN GIGANTIC BOX PRICE ---
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(`PRECIO CAJA CERRADA · ${item.boxUnits} UNIDADES`, PAGE_CENTER, 135, { align: 'center' });

      const boxDisplayPrice = hasCashback
        ? (item.boxFinalPrice ?? item.cashbackPrice ?? 0)
        : (item.boxOfferPrice ?? item.precioFinal);
      const priceFull = formatArAmount(boxDisplayPrice);
      let fontSize = priceFull.length >= 6 ? 135 : 150;
      doc.setFont('helvetica', 'bold');

      const measureGroup = (fs: number) => {
        const sSize = Math.max(34, Math.round(fs * 0.42));
        doc.setFontSize(sSize);
        const dW = doc.getTextWidth('$');
        doc.setFontSize(fs);
        const pW = doc.getTextWidth(priceFull);
        return { sSize, dW, pW, totalW: dW + 4 + pW };
      };

      let dims = measureGroup(fontSize);
      while (dims.totalW > 175 && fontSize > 65) {
        fontSize -= 5;
        dims = measureGroup(fontSize);
      }

      const priceBaselineY = 173;
      const groupStartX = PAGE_CENTER - (dims.totalW / 2);
      doc.setFontSize(dims.sSize);
      doc.text('$', groupStartX, priceBaselineY - 4);
      doc.setFontSize(fontSize);
      doc.text(priceFull, groupStartX + dims.dW + 4, priceBaselineY);

      // --- HIGHLIGHTED FINAL UNIT PRICE BAND ---
      const unitFinalVal = item.boxUnitFinalPrice ?? (boxDisplayPrice / item.boxUnits);
      const unitFinalText = hasCashback
        ? `TE QUEDA A $${formatArAmount(unitFinalVal)} C/U CON ${item.cashbackLabel?.toUpperCase()}`
        : `TE QUEDA A $${formatArAmount(unitFinalVal)} C/U LLEVANDO LA CAJA`;
      let bandFontSize = 15;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(bandFontSize);
      while (doc.getTextWidth(unitFinalText) > 176 && bandFontSize > 9) {
        bandFontSize -= 0.5;
        doc.setFontSize(bandFontSize);
      }
      const bandW = Math.min(186, doc.getTextWidth(unitFinalText) + 14);
      const bandH = 10;
      const bandY = 179;
      doc.setDrawColor(0);
      doc.setLineWidth(0.9);
      (doc as any).roundedRect(PAGE_CENTER - (bandW / 2), bandY, bandW, bandH, 3, 3, 'S');
      doc.text(unitFinalText, PAGE_CENTER, bandY + 6.8, { align: 'center' });

      // --- PRODUCT DESCRIPTION ---
      doc.setFont('helvetica', 'normal');
      let descSize = 42;
      doc.setFontSize(descSize);
      let splitTitle = doc.splitTextToSize(item.articulo.toUpperCase(), 185);
      while (splitTitle.length > 2 && descSize > 22) {
        descSize -= 2;
        doc.setFontSize(descSize);
        splitTitle = doc.splitTextToSize(item.articulo.toUpperCase(), 185);
      }
      if (splitTitle.length > 2) splitTitle = splitTitle.slice(0, 2);
      doc.text(splitTitle, PAGE_CENTER, 205, { align: 'center' });

      // --- BOX MODE BOTTOM SECTION ---
      const bottomY = 235;
      doc.setDrawColor(0);
      doc.setLineWidth(0.4);
      const unitNormalNum = parsePriceNumber(item.precioOriginal);
      const hasAntes = unitNormalNum > 0;
      const unitNormalFormatted = hasAntes ? formatArAmount(unitNormalNum) : (item.precioOriginal || '0');

      if (hasCashback) {
        // BOX 1: OFERTA DIA CAJA (without wallet cashback)
        const box1W = 94;
        const box1H = 40;
        const box1X = hasAntes ? 15 : (PAGE_CENTER - box1W / 2);
        (doc as any).roundedRect(box1X, bottomY, box1W, box1H, 5, 5, 'S');

        const label1W = 54;
        const label1H = 7;
        const label1X = box1X + (box1W / 2) - (label1W / 2);
        const label1Y = bottomY - (label1H / 2);
        doc.setFillColor(255, 255, 255);
        (doc as any).roundedRect(label1X, label1Y, label1W, label1H, 3.5, 3.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('OFERTA DIA CAJA', box1X + (box1W / 2), bottomY + 1.5, { align: 'center' });

        const boxOfferStr = formatArAmount(item.boxOfferPrice ?? item.precioFinal);
        let offerPriceSize = 44;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(offerPriceSize);
        let offerNumW = doc.getTextWidth(boxOfferStr);
        doc.setFontSize(18);
        const symW1 = doc.getTextWidth('$');
        doc.setFontSize(10);
        const tagW1 = doc.getTextWidth('CAJA');
        while (symW1 + 2 + offerNumW + 2 + tagW1 > box1W - 8 && offerPriceSize > 22) {
          offerPriceSize -= 2;
          doc.setFontSize(offerPriceSize);
          offerNumW = doc.getTextWidth(boxOfferStr);
        }
        const totalW1 = symW1 + 2 + offerNumW + 2 + tagW1;
        const startX1 = box1X + (box1W / 2) - (totalW1 / 2);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(18);
        doc.text('$', startX1, bottomY + 21);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(offerPriceSize);
        doc.text(boxOfferStr, startX1 + symW1 + 2, bottomY + 24);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.text('CAJA', startX1 + symW1 + 2 + offerNumW + 2, bottomY + 24);

        const unitOfferVal = item.boxUnitOfferPrice ?? ((item.boxOfferPrice ?? 0) / item.boxUnits);
        let sub1Text = `sin ${item.cashbackLabel} ($${formatArAmount(unitOfferVal)} c/u)`;
        let sub1Size = 9.5;
        doc.setFontSize(sub1Size);
        while (doc.getTextWidth(sub1Text) > box1W - 6 && sub1Size > 7) {
          sub1Size -= 0.5;
          doc.setFontSize(sub1Size);
        }
        doc.text(sub1Text, box1X + (box1W / 2), bottomY + 34, { align: 'center' });

        if (hasAntes) {
          // BOX 2: ANTES (1 UNID.) - Regular unit price crossed out
          const box2W = 78;
          const box2H = 30;
          const box2X = 117;
          const box2Y = bottomY + 10;
          (doc as any).roundedRect(box2X, box2Y, box2W, box2H, 3.5, 3.5, 'S');

          const label2W = 42;
          const label2H = 6;
          const label2X = box2X + (box2W / 2) - (label2W / 2);
          const label2Y = box2Y - (label2H / 2);
          doc.setFillColor(255, 255, 255);
          (doc as any).roundedRect(label2X, label2Y, label2W, label2H, 2.5, 2.5, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.text('ANTES (1 UNID.)', box2X + (box2W / 2), box2Y + 1.2, { align: 'center' });

          let antesPriceSize = 26;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(antesPriceSize);
          let opWidth = doc.getTextWidth(unitNormalFormatted);
          doc.setFontSize(14);
          const symW = doc.getTextWidth('$');
          doc.setFontSize(10);
          const cuW = doc.getTextWidth('C/U');
          while (symW + 2 + opWidth + 2 + cuW > box2W - 8 && antesPriceSize > 14) {
            antesPriceSize -= 1;
            doc.setFontSize(antesPriceSize);
            opWidth = doc.getTextWidth(unitNormalFormatted);
          }
          const totalContentW = symW + 2 + opWidth + 2 + cuW;
          const groupStartX2 = box2X + (box2W / 2) - (totalContentW / 2);
          doc.setFontSize(14);
          doc.text('$', groupStartX2, box2Y + 18);
          doc.setFontSize(antesPriceSize);
          doc.text(unitNormalFormatted, groupStartX2 + symW + 2, box2Y + 19);
          doc.setFontSize(10);
          doc.text('C/U', groupStartX2 + symW + 2 + opWidth + 2, box2Y + 19);

          doc.setLineWidth(0.7);
          doc.line(box2X + 4, box2Y + 22, box2X + box2W - 4, box2Y + 8);

          doc.setFontSize(8.5);
          doc.text('1 unidad sin promoción', box2X + (box2W / 2), box2Y + 27, { align: 'center' });
        }
      } else if (hasAntes) {
        // BOX MODE WITHOUT WALLET:
        // Left box: ANTES (1 UNID.) regular unit price crossed out
        const antesX = 15;
        const antesW = 90;
        const antesH = 40;
        (doc as any).roundedRect(antesX, bottomY, antesW, antesH, 5, 5, 'S');

        const labelW = 50;
        const labelH = 7;
        const labelX = antesX + (antesW / 2) - (labelW / 2);
        const labelY = bottomY - (labelH / 2);
        doc.setFillColor(255, 255, 255);
        (doc as any).roundedRect(labelX, labelY, labelW, labelH, 3.5, 3.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('ANTES (1 UNID.)', antesX + (antesW / 2), bottomY + 1.5, { align: 'center' });

        let antesSize = 44;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(antesSize);
        let opW = doc.getTextWidth(unitNormalFormatted);
        doc.setFontSize(18);
        const sW = doc.getTextWidth('$');
        doc.setFontSize(12);
        const cW = doc.getTextWidth('C/U');
        while (sW + 2 + opW + 2 + cW > antesW - 8 && antesSize > 18) {
          antesSize -= 2;
          doc.setFontSize(antesSize);
          opW = doc.getTextWidth(unitNormalFormatted);
        }
        const totalW = sW + 2 + opW + 2 + cW;
        const startX = antesX + (antesW / 2) - (totalW / 2);
        doc.setFontSize(18);
        doc.text('$', startX, bottomY + 21);
        doc.setFontSize(antesSize);
        doc.text(unitNormalFormatted, startX + sW + 2, bottomY + 24);
        doc.setFontSize(12);
        doc.text('C/U', startX + sW + 2 + opW + 2, bottomY + 24);

        doc.setLineWidth(0.8);
        doc.line(antesX + 5, bottomY + 28, antesX + antesW - 5, bottomY + 10);

        doc.setFontSize(9.5);
        doc.text('precio normal sin promoción', antesX + (antesW / 2), bottomY + 35, { align: 'center' });

        // Right box: Normal box price (crossed out reference)
        const boxNormW = 82;
        const boxNormH = 30;
        const boxNormX = 113;
        const boxNormY = bottomY + 10;
        (doc as any).roundedRect(boxNormX, boxNormY, boxNormW, boxNormH, 3.5, 3.5, 'S');

        const labelR = 54;
        const labelRX = boxNormX + (boxNormW / 2) - (labelR / 2);
        doc.setFillColor(255, 255, 255);
        (doc as any).roundedRect(labelRX, boxNormY - 3, labelR, 6, 2.5, 2.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.text(`CAJA X${item.boxUnits} SIN PROMO`, boxNormX + (boxNormW / 2), boxNormY + 1.2, { align: 'center' });

        const boxNormalStr = formatArAmount(unitNormalNum * item.boxUnits);
        let boxNormSize = 26;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(boxNormSize);
        let bnW = doc.getTextWidth(boxNormalStr);
        doc.setFontSize(14);
        const symBN = doc.getTextWidth('$');
        while (symBN + 2 + bnW > boxNormW - 10 && boxNormSize > 14) {
          boxNormSize -= 1;
          doc.setFontSize(boxNormSize);
          bnW = doc.getTextWidth(boxNormalStr);
        }
        const totalBN = symBN + 2 + bnW;
        const startBN = boxNormX + (boxNormW / 2) - (totalBN / 2);
        doc.setFontSize(14);
        doc.text('$', startBN, boxNormY + 18);
        doc.setFontSize(boxNormSize);
        doc.text(boxNormalStr, startBN + symBN + 2, boxNormY + 19);
        doc.setLineWidth(0.7);
        doc.line(boxNormX + 5, boxNormY + 23, boxNormX + boxNormW - 5, boxNormY + 8);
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
