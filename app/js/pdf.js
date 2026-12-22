// BillBook — a small, dependency-free PDF invoice builder.
// Uses the built-in PDF fonts (Helvetica) and writes an A4 invoice directly.

import {
  amountInWords, billUpiLink, formatDate, formatNumber, formatQty, moneyPlain,
} from './utils.js';
import { encodeQr } from './qr.js';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 42;
const RIGHT = PAGE_W - MARGIN;
const CONTENT_W = RIGHT - MARGIN;
const TOTAL_X = 326;

const COLORS = {
  ink: [0.11, 0.16, 0.14],
  muted: [0.42, 0.47, 0.44],
  primary: [0.059, 0.42, 0.322],
  surface: [0.973, 0.957, 0.925],
  line: [0.87, 0.84, 0.78],
  white: [1, 1, 1],
  accent: [0.91, 0.59, 0.17],
};

const W_REG = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const W_BOLD = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);

const UNIT_EN = {
  pcs: 'pcs', kg: 'kg', g: 'g', l: 'L', ml: 'ml', m: 'm', box: 'box', pack: 'pack',
  dozen: 'dozen', pair: 'pair', bottle: 'bottle', bag: 'bag', hr: 'hr', set: 'set',
};

function f(n) {
  return Number(n).toFixed(2);
}

function fillCmd(c) {
  return `${c[0]} ${c[1]} ${c[2]} rg`;
}

function strokeCmd(c) {
  return `${c[0]} ${c[1]} ${c[2]} RG`;
}

/** True when every character can be shown by the built-in PDF fonts. */
export function pdfTextSupported(text) {
  return /^[\x20-\x7E\u00A0-\u00FF\u2018\u2019\u201C\u201D\u2013\u2014\u2022\u2026\u20B9]*$/.test(String(text ?? ''));
}

/** Check if a bill would lose information in the direct PDF download. */
export function billNeedsPdfWarning(shop, bill) {
  const pieces = [
    shop.name, shop.ownerName, shop.phone, shop.address, shop.gstin, shop.upi,
    bill.number, bill.customer && bill.customer.name, bill.customer && bill.customer.phone,
    ...(bill.items || []).map((it) => it.name),
  ];
  return pieces.some((piece) => !pdfTextSupported(piece));
}

function toWinAnsi(value) {
  return String(value ?? '')
    .replace(/\u20B9/g, 'Rs.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
}

function pdfLiteral(value) {
  const s = toWinAnsi(value);
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code === 0x5c) out += '\\\\';
    else if (code === 0x28) out += '\\(';
    else if (code === 0x29) out += '\\)';
    else if (code < 32 || code > 126) out += `\\${code.toString(8).padStart(3, '0')}`;
    else out += s[i];
  }
  return out;
}

function measure(text, size, font = 'F1') {
  const table = font === 'F2' ? W_BOLD : W_REG;
  const s = toWinAnsi(text);
  let units = 0;
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    units += code >= 32 && code <= 126 ? table[code - 32] : 556;
  }
  return (units / 1000) * size;
}

function fitText(text, maxWidth, size, font = 'F1') {
  const s = toWinAnsi(text);
  if (measure(s, size, font) <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && measure(`${out}...`, size, font) > maxWidth) out = out.slice(0, -1);
  return `${out.trimEnd()}...`;
}

function splitLongWord(word, maxWidth, size, font) {
  const chunks = [];
  let chunk = '';
  for (const ch of word) {
    if (chunk && measure(chunk + ch, size, font) > maxWidth) {
      chunks.push(chunk);
      chunk = ch;
    } else {
      chunk += ch;
    }
  }
  if (chunk) chunks.push(chunk);
  return chunks.length ? chunks : [''];
}

function wrapText(text, maxWidth, size, font = 'F1') {
  const clean = toWinAnsi(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const lines = [];
  let line = '';
  for (const word of clean.split(' ')) {
    if (measure(word, size, font) > maxWidth) {
      if (line) {
        lines.push(line);
        line = '';
      }
      const chunks = splitLongWord(word, maxWidth, size, font);
      for (let i = 0; i < chunks.length - 1; i += 1) lines.push(chunks[i]);
      line = chunks[chunks.length - 1];
      continue;
    }
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate, size, font) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function limitLines(lines, maxLines, maxWidth, size, font) {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = fitText(`${kept[maxLines - 1]}...`, maxWidth, size, font);
  return kept;
}

class PdfDoc {
  constructor(hasLogo) {
    this.pages = [];
    this.current = null;
    this.hasLogo = hasLogo;
  }

  addPage() {
    this.current = { ops: [] };
    this.pages.push(this.current);
    return this.current;
  }

  usePage(page) {
    this.current = page;
  }

  rect(x, top, w, h, color) {
    const y = PAGE_H - top - h;
    this.current.ops.push(`${fillCmd(color)} ${f(x)} ${f(y)} ${f(w)} ${f(h)} re f`);
  }

  line(x1, top1, x2, top2, color, width = 0.6, dash = null) {
    const dashCmd = dash ? `[${dash.join(' ')}] 0 d` : '[] 0 d';
    this.current.ops.push(`${dashCmd} ${strokeCmd(color)} ${f(width)} w ${f(x1)} ${f(PAGE_H - top1)} m ${f(x2)} ${f(PAGE_H - top2)} l S`);
  }

  /** y is the text baseline, measured from the top of the page. */
  text(value, x, y, opts = {}) {
    const {
      size = 9, font = 'F1', color = COLORS.ink, align = 'left', maxWidth = null,
    } = opts;
    let s = toWinAnsi(value);
    if (maxWidth) s = fitText(s, maxWidth, size, font);
    const width = measure(s, size, font);
    let tx = x;
    if (align === 'right') tx = x - width;
    else if (align === 'center') tx = x - width / 2;
    this.current.ops.push(
      `BT ${fillCmd(color)} /${font} ${size} Tf 1 0 0 1 ${f(tx)} ${f(PAGE_H - y)} Tm (${pdfLiteral(s)}) Tj ET`,
    );
    return width;
  }

  image(x, top, w, h) {
    if (!this.hasLogo) return;
    this.current.ops.push(`q ${f(w)} 0 0 ${f(h)} ${f(x)} ${f(PAGE_H - top - h)} cm /Im1 Do Q`);
  }
}

function readJpeg(dataUrl) {
  if (typeof dataUrl !== 'string' || !/^data:image\/jpeg;base64,/.test(dataUrl)) return null;
  let bytes;
  try {
    const binary = atob(dataUrl.split(',')[1]);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  } catch (err) {
    return null;
  }
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      const height = (bytes[i + 5] << 8) | bytes[i + 6];
      const width = (bytes[i + 7] << 8) | bytes[i + 8];
      if (width > 0 && height > 0) return { bytes, width, height };
      return null;
    }
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

/** Build an A4 PDF for one bill. Returns Uint8Array bytes. */
// Draw a QR code as vector squares. 30 mm on paper stays sharp at any print size.
function drawQrPdf(doc, qr, x, top, size, margin = 4) {
  const total = qr.size + margin * 2;
  const cell = size / total;
  doc.rect(x, top, size, size, [1, 1, 1]);
  for (let y = 0; y < qr.size; y += 1) {
    let start = -1;
    for (let col = 0; col <= qr.size; col += 1) {
      const dark = col < qr.size && qr.modules[y][col];
      if (dark && start < 0) start = col;
      if (!dark && start >= 0) {
        doc.rect(x + (start + margin) * cell, top + (y + margin) * cell, (col - start) * cell, cell, [0, 0, 0]);
        start = -1;
      }
    }
  }
}

export function buildBillPdf(shop, bill) {
  const logo = readJpeg(shop.logo);
  const doc = new PdfDoc(Boolean(logo));
  let page = doc.addPage();
  const upiLink = billUpiLink(shop, bill);
  const qr = upiLink ? encodeQr(upiLink) : null;

  // Decorative top bar.
  doc.rect(0, 0, PAGE_W - 110, 6, COLORS.primary);
  doc.rect(PAGE_W - 110, 0, 110, 6, COLORS.accent);

  // ---------------- Header ----------------
  const headerTop = 34;
  let textX = MARGIN;
  if (logo) {
    const box = 50;
    const scale = Math.min(box / logo.width, box / logo.height);
    const lw = logo.width * scale;
    const lh = logo.height * scale;
    doc.image(MARGIN, headerTop + (box - lh) / 2, lw, lh);
    textX = MARGIN + box + 14;
  }

  const metaW = 155;
  const leftMax = RIGHT - metaW - 16 - textX;

  // Right side: document title and number.
  const kind = shop.gstin ? 'TAX INVOICE' : 'INVOICE';
  doc.text(kind, RIGHT, headerTop + 17, { size: 15, font: 'F2', color: COLORS.primary, align: 'right', maxWidth: metaW });
  doc.text(`Bill No. ${bill.number}`, RIGHT, headerTop + 36, { size: 9.5, font: 'F2', color: COLORS.ink, align: 'right', maxWidth: metaW });
  doc.text(`Date: ${formatDate(bill.date, 'en')}`, RIGHT, headerTop + 50, { size: 9, color: COLORS.ink, align: 'right', maxWidth: metaW });

  // Left side: shop identity.
  let hy = headerTop + 16;
  const nameLines = limitLines(wrapText(shop.name || 'My Shop', leftMax, 19, 'F2'), 2, leftMax, 19, 'F2');
  nameLines.forEach((line) => {
    doc.text(line, textX, hy, { size: 19, font: 'F2', color: COLORS.primary });
    hy += 22;
  });
  if (shop.ownerName) {
    doc.text(`Proprietor: ${shop.ownerName}`, textX, hy - 3, { size: 9.2, color: COLORS.muted, maxWidth: leftMax });
    hy += 11;
  }
  if (shop.address) {
    wrapText(shop.address, leftMax, 8.8).slice(0, 3).forEach((line) => {
      doc.text(line, textX, hy, { size: 8.8, color: COLORS.muted });
      hy += 11.2;
    });
  }
  const contactBits = [];
  if (shop.phone) contactBits.push(`Phone: ${shop.phone}`);
  if (shop.gstin) contactBits.push(`GSTIN: ${shop.gstin}`);
  if (contactBits.length) {
    wrapText(contactBits.join('   '), leftMax, 8.8).slice(0, 2).forEach((line) => {
      doc.text(line, textX, hy, { size: 8.8, color: COLORS.ink, font: 'F2' });
      hy += 11.2;
    });
  }

  let y = Math.max(hy, headerTop + 58) + 10;
  doc.line(MARGIN, y, RIGHT, y, COLORS.line, 0.8);
  y += 16;

  // ---------------- Customer strip ----------------
  const stripH = 44;
  doc.rect(MARGIN, y, CONTENT_W, stripH, COLORS.surface);
  doc.text('BILL TO', MARGIN + 12, y + 13, { size: 7.2, font: 'F2', color: COLORS.muted });
  const customerName = (bill.customer && bill.customer.name) || 'Walk-in customer';
  doc.text(customerName, MARGIN + 12, y + 26, { size: 11, font: 'F2', color: COLORS.ink, maxWidth: CONTENT_W - 170 });
  const customerPhone = bill.customer && bill.customer.phone;
  if (customerPhone) {
    doc.text(`Phone: ${customerPhone}`, MARGIN + 12, y + 37, { size: 8.3, color: COLORS.muted, maxWidth: CONTENT_W - 170 });
  }
  doc.text('GRAND TOTAL', RIGHT - 12, y + 13, { size: 7.2, font: 'F2', color: COLORS.muted, align: 'right' });
  doc.text(`Rs. ${moneyPlain(bill.total)}`, RIGHT - 12, y + 32, { size: 15, font: 'F2', color: COLORS.primary, align: 'right', maxWidth: 160 });
  y += stripH + 18;

  // ---------------- Items table ----------------
  const colNo = 50;
  const colItem = 68;
  const itemMax = 224;
  const colQty = 356;
  const colRate = 462;
  const colAmount = RIGHT - 8;

  const drawTableHead = (top) => {
    doc.rect(MARGIN, top, CONTENT_W, 24, COLORS.primary);
    doc.text('#', colNo, top + 15.4, { size: 7.8, font: 'F2', color: COLORS.white });
    doc.text('ITEM', colItem, top + 15.4, { size: 7.8, font: 'F2', color: COLORS.white });
    doc.text('QTY', colQty, top + 15.4, { size: 7.8, font: 'F2', color: COLORS.white, align: 'right' });
    doc.text('RATE (Rs.)', colRate, top + 15.4, { size: 7.8, font: 'F2', color: COLORS.white, align: 'right' });
    doc.text('AMOUNT (Rs.)', colAmount, top + 15.4, { size: 7.8, font: 'F2', color: COLORS.white, align: 'right' });
  };

  const startContinuation = () => {
    page = doc.addPage();
    doc.text(shop.name || 'My Shop', MARGIN, 46, { size: 11, font: 'F2', color: COLORS.primary, maxWidth: 320 });
    doc.text(`Bill No. ${bill.number} (continued)`, RIGHT, 46, { size: 8.5, color: COLORS.muted, align: 'right', maxWidth: 220 });
    doc.line(MARGIN, 56, RIGHT, 56, COLORS.line, 0.8);
    drawTableHead(68);
    return 92;
  };

  drawTableHead(y);
  y += 24;
  const items = bill.items || [];
  items.forEach((item, index) => {
    const nameLines = limitLines(wrapText(item.name, itemMax, 9.1, 'F2'), 3, itemMax, 9.1, 'F2');
    const rowH = 23.5 + (nameLines.length - 1) * 11.5;
    if (y + rowH > PAGE_H - 70) y = startContinuation();
    if (index % 2 === 1) doc.rect(MARGIN, y, CONTENT_W, rowH, COLORS.surface);
    const base = y + 15.5;
    doc.text(String(index + 1), colNo, base, { size: 8.4, color: COLORS.muted });
    nameLines.forEach((line, lineIndex) => {
      doc.text(line, colItem, base + lineIndex * 11.5, { size: 9.1, font: 'F2', color: COLORS.ink });
    });
    const unit = UNIT_EN[item.unit] || item.unit || 'pcs';
    doc.text(`${formatQty(item.qty)} ${unit}`, colQty, base, { size: 9, color: COLORS.ink, align: 'right', maxWidth: 78 });
    doc.text(moneyPlain(item.price), colRate, base, { size: 9, color: COLORS.ink, align: 'right' });
    doc.text(moneyPlain(item.lineTotal), colAmount, base, { size: 9, font: 'F2', color: COLORS.ink, align: 'right' });
    doc.line(MARGIN, y + rowH, RIGHT, y + rowH, COLORS.line, 0.4);
    y += rowH;
  });

  y += 16;

  // ---------------- Totals and amount in words ----------------
  const rows = [['Subtotal', `Rs. ${moneyPlain(bill.subtotal)}`]];
  if (bill.discountAmount > 0) {
    const label = bill.discountType === 'percent'
      ? `Discount (${formatNumber(bill.discountValue, 2)}%)`
      : 'Discount';
    rows.push([label, `- Rs. ${moneyPlain(bill.discountAmount)}`]);
  }
  if (bill.taxEnabled) {
    rows.push([`Tax (${formatNumber(bill.taxRate, 2)}%)`, `Rs. ${moneyPlain(bill.taxAmount)}`]);
  }
  if (bill.roundOff && bill.roundOffAmount !== 0) {
    const sign = bill.roundOffAmount > 0 ? '+ ' : '- ';
    rows.push(['Round off', `${sign}Rs. ${moneyPlain(Math.abs(bill.roundOffAmount))}`]);
  }

  const words = wrapText(amountInWords(bill.total, 'en'), 268, 9.2, 'F2');
  const wordsTop = 9 + 14 + (words.length - 1) * 12.5 + 3;
  const totalsTop = rows.length * 15 + 34;
  const blockH = Math.max(wordsTop, totalsTop);
  const footerNeed = 20 + (qr ? 112 : shop.upi ? 58 : 44);
  if (y + blockH + footerNeed > PAGE_H - 34) {
    y = startContinuation() + 8;
  }

  const wordsX = MARGIN;
  doc.text('AMOUNT IN WORDS', wordsX, y + 8, { size: 7.2, font: 'F2', color: COLORS.muted });
  words.forEach((line, i) => {
    doc.text(line, wordsX, y + 22 + i * 12.5, { size: 9.2, font: 'F2', color: COLORS.ink });
  });

  let ty = y;
  rows.forEach(([label, value]) => {
    doc.text(label, TOTAL_X, ty + 10.3, { size: 9, color: COLORS.muted, maxWidth: 115 });
    doc.text(value, RIGHT - 10, ty + 10.3, { size: 9.2, color: COLORS.ink, align: 'right' });
    ty += 15;
  });
  ty += 4;
  doc.rect(TOTAL_X, ty, RIGHT - TOTAL_X, 30, COLORS.primary);
  doc.text('GRAND TOTAL', TOTAL_X + 10, ty + 19, { size: 8, font: 'F2', color: COLORS.white });
  doc.text(`Rs. ${moneyPlain(bill.total)}`, RIGHT - 10, ty + 19.8, { size: 12.5, font: 'F2', color: COLORS.white, align: 'right' });
  ty += 30;

  const contentBottom = Math.max(ty, y + wordsTop);

  // ---------------- Thank-you footer ----------------
  const fy = contentBottom + 22;
  doc.line(MARGIN, fy, RIGHT, fy, COLORS.line, 0.8, [2, 2]);
  doc.text('Thank you!', MARGIN, fy + 19, { size: 13, font: 'F2', color: COLORS.primary });
  doc.text('We look forward to serving you again.', MARGIN, fy + 31, { size: 8.3, color: COLORS.muted, maxWidth: 280 });
  if (shop.upi) {
    doc.text(`Pay by UPI: ${shop.upi}`, MARGIN, fy + 43, { size: 8.8, font: 'F2', color: COLORS.ink, maxWidth: qr ? 286 : 280 });
  }
  if (qr) {
    const qrSize = 85.04; // 30 mm
    const qrX = MARGIN + 292;
    const qrTop = fy + 2;
    drawQrPdf(doc, qr, qrX, qrTop, qrSize);
    doc.text('Scan to pay by UPI', qrX + qrSize / 2, qrTop + qrSize + 9.5, { size: 7.2, font: 'F2', color: COLORS.muted, align: 'center', maxWidth: qrSize + 28 });
  }
  const sigRight = RIGHT;
  const sigLeft = RIGHT - 118;
  if (shop.name) {
    doc.text(`For ${shop.name}`, sigRight, fy + 11, { size: 8, color: COLORS.muted, align: 'right', maxWidth: 190 });
  }
  doc.line(sigLeft, fy + 29, sigRight, fy + 29, COLORS.ink, 0.6);
  doc.text('Authorised Signatory', (sigLeft + sigRight) / 2, fy + 40, { size: 7.5, color: COLORS.muted, align: 'center', maxWidth: 130 });

  // ---------------- Page footers ----------------
  doc.pages.forEach((p, index) => {
    doc.usePage(p);
    doc.text('Made with BillBook', MARGIN, PAGE_H - 22, { size: 7, color: COLORS.muted });
    doc.text(`Page ${index + 1} of ${doc.pages.length}`, RIGHT, PAGE_H - 22, { size: 7, color: COLORS.muted, align: 'right' });
  });

  return serialize(doc, logo);
}

function serialize(doc, logo) {
  const objs = [];
  const kids = [];
  const pageStart = 5 + (logo ? 1 : 0);
  doc.pages.forEach((_, index) => kids.push(`${pageStart + index * 2} 0 R`));

  objs[1] = ['<< /Type /Catalog /Pages 2 0 R >>'];
  objs[2] = [`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${doc.pages.length} >>`];
  objs[3] = ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  objs[4] = ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];

  let next = 5;
  if (logo) {
    objs[next] = [
      `<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>\nstream\n`,
      logo.bytes,
      '\nendstream',
    ];
    next += 1;
  }

  const encoder = new TextEncoder();
  doc.pages.forEach((p) => {
    const pageNum = next;
    const contentNum = next + 1;
    next += 2;
    const contentBytes = encoder.encode(p.ops.join('\n')).length;
    const xobj = logo ? ' /XObject << /Im1 5 0 R >>' : '';
    objs[pageNum] = [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(PAGE_W)} ${f(PAGE_H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobj} >> /Contents ${contentNum} 0 R >>`,
    ];
    objs[contentNum] = [`<< /Length ${contentBytes} >>\nstream\n`, p.ops.join('\n'), '\nendstream'];
  });

  const count = next - 1;
  const chunks = [];
  let length = 0;
  const push = (part) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const offsets = [0];
  for (let objNum = 1; objNum <= count; objNum += 1) {
    offsets[objNum] = length;
    push(`${objNum} 0 obj\n`);
    for (const part of objs[objNum]) push(part);
    push('\nendobj\n');
  }
  const xrefAt = length;
  push(`xref\n0 ${count + 1}\n`);
  push('0000000000 65535 f \n');
  for (let objNum = 1; objNum <= count; objNum += 1) {
    push(`${String(offsets[objNum]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${count + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const output = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    output.set(chunk, at);
    at += chunk.length;
  }
  return output;
}
