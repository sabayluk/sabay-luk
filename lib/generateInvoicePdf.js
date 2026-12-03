import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

const KHMER_COMMON_MAP = {
  'ស្បែកជើង': 'Shoes',
  'អាវ': 'Shirt',
  'ខោ': 'Pants',
  'កាបូប': 'Bag',
  'ខ្មៅ': 'Black',
  'ស': 'White',
  'ក្រហម': 'Red',
  'ខៀវ': 'Blue',
  'លឿង': 'Yellow',
  'បៃតង': 'Green',
  'ប្រផេះ': 'Gray',
  'ត្នោត': 'Brown',
  'អតិថិជនទូទៅ': 'General Customer',
  'អតិថិជន': 'Customer',
  'ភ្នំពេញ': 'Phnom Penh',
  'កម្ពុជា': 'Cambodia',
  'មុខហាង': 'POS Storefront',
  'ផ្លូវ': 'Street',
  'សង្កាត់': 'Sangkat',
  'ខណ្ឌ': 'Khan',
  'បឹងទំពុន': 'Boeng Tumpun',
  'មានជ័យ': 'Meanchey',
  'រាជធានី': 'Capital'
};

function cleanTextForPdf(str, fallback = '') {
  if (!str) return fallback;
  let s = String(str).trim();
  for (const [km, en] of Object.entries(KHMER_COMMON_MAP)) {
    s = s.replaceAll(km, en);
  }
  // Remove non-ASCII printable chars to prevent WinAnsi font encode crash
  const sanitized = s.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  return sanitized || fallback;
}

/**
 * Creates an official, high-resolution PDF Invoice for SABAY LUK SHOES STORE.
 * Compatible with Telegram sendDocument & direct browser download.
 */
export async function generateInvoicePdf(order = {}, storeSettings = {}) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 (595.28 x 841.89 points)
  const { width, height } = page.getSize();

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  // Palettes
  const primaryColor = rgb(0.12, 0.15, 0.25); // Slate 900
  const accentColor = rgb(0.55, 0.23, 0.85); // Purple 600
  const grayLight = rgb(0.95, 0.95, 0.97);
  const grayText = rgb(0.45, 0.45, 0.50);
  const darkText = rgb(0.1, 0.1, 0.12);
  const borderGray = rgb(0.85, 0.85, 0.88);
  const greenPaid = rgb(0.08, 0.60, 0.35);

  // 1. Top Header Banner
  page.drawRectangle({
    x: 0,
    y: height - 110,
    width: width,
    height: 110,
    color: primaryColor,
  });

  // Store Brand in Header
  const rawStoreName = storeSettings.storeName || storeSettings.name || 'COMMERCIAL STORE';
  const storeName = cleanTextForPdf(rawStoreName, 'COMMERCIAL STORE').toUpperCase();
  page.drawText(storeName, {
    x: 40,
    y: height - 48,
    size: 20,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  const isCreditOrder = Boolean(
    order.is_credit_sale ||
    String(order.payment_method || '').includes('Credit') ||
    String(order.payment_method || '').includes('ជំពាក់')
  );

  page.drawText(isCreditOrder ? 'OFFICIAL CREDIT SALE INVOICE & TAX RECEIPT' : 'OFFICIAL SALES INVOICE & TAX RECEIPT', {
    x: 40,
    y: height - 68,
    size: 9,
    font: fontBold,
    color: isCreditOrder ? rgb(1, 0.8, 0.4) : rgb(0.75, 0.80, 0.90),
  });

  const rawSlogan = storeSettings.slogan || storeSettings.storeSlogan || 'GENUINE PRODUCTS - BEST QUALITY - FAST DELIVERY';
  page.drawText(cleanTextForPdf(rawSlogan, 'BEST QUALITY - FAST DELIVERY'), {
    x: 40,
    y: height - 82,
    size: 7.5,
    font: fontOblique,
    color: rgb(0.60, 0.65, 0.75),
  });

  // Invoice Number Badge in Header Right
  const orderId = cleanTextForPdf(order.order_id || order.id, 'INV-001');
  page.drawRectangle({
    x: width - 210,
    y: height - 85,
    width: 170,
    height: 52,
    color: rgb(0.18, 0.22, 0.35),
    borderColor: rgb(0.3, 0.35, 0.5),
    borderWidth: 1,
  });

  page.drawText('INVOICE NO:', {
    x: width - 200,
    y: height - 50,
    size: 8,
    font: fontBold,
    color: rgb(0.8, 0.85, 0.95),
  });

  page.drawText(orderId, {
    x: width - 200,
    y: height - 68,
    size: 13,
    font: fontBold,
    color: rgb(1, 0.8, 0.2), // Gold
  });

  // 2. Info Boxes: Store Info (Left) & Customer Info (Right)
  let curY = height - 130;

  // Left Column: Store Details
  page.drawText('ISSUED BY (STORE INFO):', {
    x: 40,
    y: curY,
    size: 8.5,
    font: fontBold,
    color: accentColor,
  });
  curY -= 14;
  page.drawText(storeName, { x: 40, y: curY, size: 9, font: fontBold, color: darkText });
  curY -= 13;
  const storeAddr = cleanTextForPdf(storeSettings.address, 'Phnom Penh, Cambodia');
  page.drawText(`Address: ${storeAddr}`, { x: 40, y: curY, size: 8, font: fontRegular, color: grayText });
  curY -= 12;
  const storePhone = cleanTextForPdf(storeSettings.phone, '');
  let storeTg = cleanTextForPdf(storeSettings.telegram, '').replace(/^@/, '');
  const contactParts = [];
  if (storePhone) contactParts.push(`Phone: ${storePhone}`);
  if (storeTg) contactParts.push(`Telegram: @${storeTg}`);
  const contactLine = contactParts.length > 0 ? contactParts.join(' | ') : 'Customer Care Service';
  page.drawText(contactLine, { x: 40, y: curY, size: 8, font: fontRegular, color: grayText });
  if (storeSettings.vatTin) {
    curY -= 12;
    page.drawText(`VAT TIN: ${cleanTextForPdf(storeSettings.vatTin, '')}`, { x: 40, y: curY, size: 8, font: fontBold, color: grayText });
  }

  // Right Column: Customer Details (Same vertical level)
  let custY = height - 130;
  const rightX = 320;
  page.drawText('BILLED TO (CUSTOMER):', {
    x: rightX,
    y: custY,
    size: 8.5,
    font: fontBold,
    color: accentColor,
  });
  custY -= 14;
  const custName = cleanTextForPdf(order.customer_name || order.customer, 'General Customer').toUpperCase();
  page.drawText(custName, { x: rightX, y: custY, size: 9, font: fontBold, color: darkText });
  custY -= 13;
  page.drawText(`Phone: ${cleanTextForPdf(order.phone || order.phone_number, 'N/A')}`, { x: rightX, y: custY, size: 8, font: fontRegular, color: grayText });
  custY -= 12;
  const deliveryAddr = cleanTextForPdf(order.delivery_address || order.address, 'Phnom Penh, Cambodia').slice(0, 42);
  page.drawText(`Address: ${deliveryAddr}`, { x: rightX, y: custY, size: 8, font: fontRegular, color: grayText });
  custY -= 12;
  const custTelegram = order.telegram ? `@${cleanTextForPdf(order.telegram).replace(/^@/, '')}` : (cleanTextForPdf(order.phone) || 'N/A');
  const paymentMethodStr = cleanTextForPdf(order.payment_method, 'KHQR / Cash');
  page.drawText(`Telegram: ${custTelegram} | Method: ${paymentMethodStr}`, { x: rightX, y: custY, size: 8, font: fontRegular, color: grayText });

  // Divider Line
  curY = Math.min(curY, custY) - 15;
  page.drawLine({
    start: { x: 40, y: curY },
    end: { x: width - 40, y: curY },
    thickness: 1,
    color: borderGray,
  });

  // Order Meta Bar (Date, Cashier, Status)
  curY -= 18;
  const orderDate = order.created_at ? new Date(order.created_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : new Date().toLocaleString('en-US');
  const cashierName = cleanTextForPdf(order.cashier_name, 'Admin / Online System');
  const statusLabelText = isCreditOrder ? 'UNPAID (CREDIT)' : 'PAID / COMPLETED';
  const statusPrefix = 'Payment Status: ';
  const statusColor = isCreditOrder ? rgb(0.85, 0.35, 0.15) : greenPaid;
  const rightMarginX = width - 40;
  const statusValW = fontBold.widthOfTextAtSize(statusLabelText, 8);
  const statusPrefixW = fontBold.widthOfTextAtSize(statusPrefix, 8);

  page.drawText(`Date: ${orderDate}`, { x: 40, y: curY, size: 8, font: fontBold, color: darkText });
  page.drawText(`Cashier: ${cashierName}`, { x: 215, y: curY, size: 8, font: fontBold, color: darkText });
  page.drawText(statusPrefix, { x: rightMarginX - statusValW - statusPrefixW, y: curY, size: 8, font: fontBold, color: darkText });
  page.drawText(statusLabelText, { x: rightMarginX - statusValW, y: curY, size: 8, font: fontBold, color: statusColor });

  // 3. Items Table
  curY -= 20;
  const tableHeaderY = curY;
  page.drawRectangle({
    x: 40,
    y: tableHeaderY - 5,
    width: width - 80,
    height: 22,
    color: grayLight,
  });

  const drawRightText = (text, rightX, y, size, font, color) => {
    const str = String(text || '');
    const w = font.widthOfTextAtSize(str, size);
    page.drawText(str, { x: rightX - w, y, size, font, color });
  };

  page.drawText('#', { x: 48, y: tableHeaderY + 2, size: 8, font: fontBold, color: darkText });
  page.drawText('ITEM DESCRIPTION', { x: 70, y: tableHeaderY + 2, size: 8, font: fontBold, color: darkText });
  page.drawText('VARIANT / SIZE', { x: 255, y: tableHeaderY + 2, size: 8, font: fontBold, color: darkText });
  drawRightText('PRICE', 430, tableHeaderY + 2, 8, fontBold, darkText);
  drawRightText('QTY', 475, tableHeaderY + 2, 8, fontBold, darkText);
  drawRightText('TOTAL', rightMarginX - 8, tableHeaderY + 2, 8, fontBold, darkText);

  curY -= 16;

  const items = Array.isArray(order.items) ? order.items.filter(it => it && !it.is_tax_meta && !it.is_delivery_meta && (it.name || it.title)) : [];
  items.slice(0, 15).forEach((item, index) => {
    curY -= 20;
    const isEven = index % 2 === 1;
    if (isEven) {
      page.drawRectangle({
        x: 40,
        y: curY - 5,
        width: width - 80,
        height: 20,
        color: rgb(0.98, 0.98, 0.99),
      });
    }

    const skuPrefix = item.sku ? `[${cleanTextForPdf(item.sku)}] ` : '';
    const itemName = `${skuPrefix}${cleanTextForPdf(item.name, 'Shoe Item')}`.slice(0, 34);
    const variantRaw = [item.size ? `Size ${item.size}` : '', item.color ? item.color : ''].filter(Boolean).join(' / ');
    const variantStr = cleanTextForPdf(variantRaw || (item.sku ? `Code: ${item.sku}` : ''), 'Standard').slice(0, 26).replace(/\s*\/\s*$/, '');
    const price = parseFloat(item.price || 0);
    const qty = parseInt(item.qty || 1, 10);
    const itemTotal = price * qty;

    page.drawText(String(index + 1), { x: 48, y: curY, size: 8, font: fontRegular, color: grayText });
    page.drawText(itemName, { x: 70, y: curY, size: 8, font: fontBold, color: darkText });
    page.drawText(variantStr, { x: 255, y: curY, size: 7.5, font: fontRegular, color: grayText });
    drawRightText(`$${price.toFixed(2)}`, 430, curY, 8, fontRegular, darkText);
    drawRightText(String(qty), 472, curY, 8, fontBold, darkText);
    drawRightText(`$${itemTotal.toFixed(2)}`, rightMarginX - 8, curY, 8, fontBold, darkText);
  });

  // Table bottom border with clean padding below last row
  curY -= 16;
  const tableBottomY = curY;
  page.drawLine({
    start: { x: 40, y: tableBottomY },
    end: { x: rightMarginX, y: tableBottomY },
    thickness: 1,
    color: borderGray,
  });

  // 4. Financial Summary Card (Right) & Official Receipt Stamp (Left)
  // Clean non-overlapping vertical layout below tableBottomY
  const summaryBoxX = 325;
  const summaryBoxW = rightMarginX - summaryBoxX;
  const summaryLabelX = summaryBoxX + 12;
  const summaryValueRightX = rightMarginX - 12;

  const subtotal = parseFloat(order.subtotal || order.total_amount || order.total || 0);
  const discount = parseFloat(order.discount || 0);
  const delivery = parseFloat(order.delivery_fee || order.shipping_fee || 0);
  const tax = parseFloat(order.tax_amount || 0);
  const total = parseFloat(order.total_amount || order.total || 0);
  const exchangeRate = order.exchange_rate || storeSettings.exchangeRate || 4100;
  const totalKHR = Math.round(total * exchangeRate);

  const summaryRows = [
    { label: 'Subtotal:', value: `$${subtotal.toFixed(2)}`, color: grayText, valColor: darkText }
  ];
  if (discount > 0) {
    summaryRows.push({
      label: `Discount (${cleanTextForPdf(order.coupon_code || 'Promo', 'Promo')}):`,
      value: `-$${discount.toFixed(2)}`,
      color: rgb(0.85, 0.2, 0.2),
      valColor: rgb(0.85, 0.2, 0.2)
    });
  }
  if (delivery > 0) {
    summaryRows.push({
      label: 'Delivery / Shipping:',
      value: `+$${delivery.toFixed(2)}`,
      color: grayText,
      valColor: darkText
    });
  }
  if (tax > 0) {
    summaryRows.push({
      label: 'VAT (10%):',
      value: `+$${tax.toFixed(2)}`,
      color: grayText,
      valColor: darkText
    });
  }

  const rowStep = 16;
  const breakdownPaddingTop = 14;
  const breakdownPaddingBottom = 10;
  const grandTotalBoxHeight = 42;
  const summaryCardTopY = tableBottomY - 16;
  const breakdownHeight = breakdownPaddingTop + summaryRows.length * rowStep + breakdownPaddingBottom;
  const grandTotalBoxY = summaryCardTopY - breakdownHeight - grandTotalBoxHeight;

  // Soft card container around breakdown lines
  page.drawRectangle({
    x: summaryBoxX,
    y: grandTotalBoxY + grandTotalBoxHeight,
    width: summaryBoxW,
    height: breakdownHeight,
    color: rgb(0.975, 0.978, 0.99),
    borderColor: borderGray,
    borderWidth: 0.75,
  });

  // Render breakdown rows cleanly inside card
  let rowY = summaryCardTopY - breakdownPaddingTop - 2;
  summaryRows.forEach((row) => {
    page.drawText(row.label, { x: summaryLabelX, y: rowY, size: 8.5, font: fontRegular, color: row.color });
    drawRightText(row.value, summaryValueRightX, rowY, 8.5, fontBold, row.valColor);
    rowY -= rowStep;
  });

  // Grand Total Navy Box directly anchored below breakdown card (zero overlap!)
  page.drawRectangle({
    x: summaryBoxX,
    y: grandTotalBoxY,
    width: summaryBoxW,
    height: grandTotalBoxHeight,
    color: primaryColor,
  });

  page.drawText('GRAND TOTAL:', {
    x: summaryLabelX,
    y: grandTotalBoxY + 23,
    size: 10,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  drawRightText(`$${total.toFixed(2)}`, summaryValueRightX, grandTotalBoxY + 20, 14, fontBold, rgb(1, 0.85, 0.25));

  page.drawText(`~ ${totalKHR.toLocaleString()} KHR`, {
    x: summaryLabelX,
    y: grandTotalBoxY + 9,
    size: 7.5,
    font: fontRegular,
    color: rgb(0.8, 0.85, 0.95),
  });

  // Left Note Box / Paid Stamp aligned cleanly with the summary block
  const stampBoxHeight = Math.min(Math.max(breakdownHeight + grandTotalBoxHeight, 58), 82);
  const stampBoxY = grandTotalBoxY; // Exactly aligns bottom line with Grand Total Box
  const amberCredit = rgb(0.85, 0.35, 0.15);

  page.drawRectangle({
    x: 40,
    y: stampBoxY,
    width: 230,
    height: stampBoxHeight,
    color: isCreditOrder ? rgb(0.99, 0.96, 0.92) : rgb(0.95, 0.985, 0.96),
    borderColor: isCreditOrder ? amberCredit : greenPaid,
    borderWidth: 1.5,
  });

  page.drawText(isCreditOrder ? 'OFFICIAL CREDIT SALE STATEMENT' : 'OFFICIAL DIGITAL RECEIPT', {
    x: 52,
    y: stampBoxY + stampBoxHeight - 22,
    size: 8.5,
    font: fontBold,
    color: isCreditOrder ? amberCredit : greenPaid,
  });

  page.drawText(isCreditOrder ? 'STATUS: UNPAID (CREDIT SALE)' : 'STATUS: PAID & CONFIRMED', {
    x: 52,
    y: stampBoxY + stampBoxHeight - 41,
    size: 10,
    font: fontBold,
    color: isCreditOrder ? amberCredit : greenPaid,
  });

  const authOrDue = isCreditOrder && order.credit_due_date
    ? `Payment Due Date: ${cleanTextForPdf(order.credit_due_date)}`
    : `Authenticity Code: SABAY-SEC-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

  page.drawText(authOrDue, {
    x: 52,
    y: stampBoxY + stampBoxHeight - 59,
    size: 7,
    font: fontRegular,
    color: isCreditOrder ? amberCredit : grayText,
  });

  // 5. Footer & Terms
  page.drawLine({
    start: { x: 40, y: 80 },
    end: { x: width - 40, y: 80 },
    thickness: 0.5,
    color: borderGray,
  });

  page.drawText(`THANK YOU FOR YOUR PURCHASE AT ${storeName}!`, {
    x: 40,
    y: 65,
    size: 8,
    font: fontBold,
    color: darkText,
  });

  page.drawText('Terms & Conditions: Goods sold are returnable or exchangeable within 3 days in original condition with invoice.', {
    x: 40,
    y: 52,
    size: 6.5,
    font: fontRegular,
    color: grayText,
  });

  const footerParts = [];
  if (storeSettings.phone) footerParts.push(`Customer Service: ${storeSettings.phone}`);
  if (storeSettings.telegram) footerParts.push(`Telegram: @${storeSettings.telegram.replace(/^@/, '')}`);
  const footerServiceStr = cleanTextForPdf(footerParts.length > 0 ? footerParts.join(' | ') : `Store Customer Care • ${storeName}`, 'Customer Service');
  page.drawText(footerServiceStr, {
    x: 40,
    y: 40,
    size: 6.5,
    font: fontOblique,
    color: grayText,
  });

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}
