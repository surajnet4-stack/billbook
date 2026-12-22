// BillBook — shared helpers: money, dates, bill math, and number words.

export const UNITS = ['pcs', 'kg', 'g', 'l', 'ml', 'm', 'box', 'pack', 'dozen', 'pair', 'bottle', 'bag', 'hr', 'set'];

export function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round3(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

export function num(value, fallback = 0) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format an amount as Indian rupees, e.g. ₹12,450.00 */
export function money(value) {
  const n = round2(num(value));
  const sign = n < 0 ? '-' : '';
  return `${sign}₹${inrFormatter.format(Math.abs(n))}`;
}

/** Format an amount without the rupee symbol, using Indian grouping. */
export function moneyPlain(value) {
  const n = round2(num(value));
  const sign = n < 0 ? '-' : '';
  return `${sign}${inrFormatter.format(Math.abs(n))}`;
}

export function signedMoney(value) {
  const n = round2(num(value));
  if (n === 0) return money(0);
  return `${n > 0 ? '+' : '-'}${money(Math.abs(n))}`;
}

export function formatNumber(value, maxFractionDigits = 2) {
  const n = num(value);
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: maxFractionDigits }).format(n);
}

export function formatQty(value) {
  return formatNumber(num(value), 3);
}

export function formatBillNumber(prefix, nextNumber) {
  const n = Math.max(1, Math.trunc(num(nextNumber, 1)));
  return `${prefix || ''}${String(n).padStart(4, '0')}`;
}

/** Compact rupee label for chart axes and labels. */
export function compactMoney(value) {
  const n = Math.abs(num(value));
  const sign = num(value) < 0 ? '-' : '';
  const trim = (v, digits = 1) => String(Number(v.toFixed(digits)));
  if (n >= 10000000) return `${sign}₹${trim(n / 10000000)}Cr`;
  if (n >= 100000) return `${sign}₹${trim(n / 100000)}L`;
  if (n >= 1000) return `${sign}₹${trim(n / 1000)}k`;
  return `${sign}₹${Math.round(n)}`;
}

export function niceMax(value) {
  const n = Math.max(0, num(value));
  if (n <= 0) return 100;
  const exponent = Math.pow(10, Math.floor(Math.log10(n)));
  const fraction = n / exponent;
  let niceFraction;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;
  return niceFraction * exponent;
}

export function todayISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export function isValidISODate(iso) {
  return parseISODate(iso) !== null;
}

export function addDaysISO(iso, delta) {
  const date = parseISODate(iso) || new Date();
  date.setDate(date.getDate() + delta);
  return todayISO(date);
}

function localeFor(lang) {
  return lang === 'hi' ? 'hi-IN' : 'en-IN';
}

/** 19 Dec 2026 (or Hindi equivalent). */
export function formatDate(iso, lang = 'en', options = {}) {
  const date = parseISODate(iso);
  if (!date) return '';
  try {
    return new Intl.DateTimeFormat(localeFor(lang), {
      day: 'numeric', month: 'short', year: 'numeric', ...options,
    }).format(date);
  } catch (err) {
    return iso;
  }
}

export function formatWeekday(iso, lang = 'en') {
  const date = parseISODate(iso);
  if (!date) return '';
  try {
    return new Intl.DateTimeFormat(localeFor(lang), { weekday: 'short' }).format(date);
  } catch (err) {
    return '';
  }
}

export function formatLongDate(date = new Date(), lang = 'en') {
  try {
    return new Intl.DateTimeFormat(localeFor(lang), {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    }).format(date);
  } catch (err) {
    return todayISO(date);
  }
}

export function uid(prefix = 'id') {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return `${prefix}_${globalThis.crypto.randomUUID()}`;
    }
  } catch (err) { /* ignore */ }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function initials(name = '', fallback = 'BB') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback;
  return parts.slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}

/**
 * Calculate every amount on a bill from its items, discount, tax and round-off.
 * All returned amounts are rounded to paise.
 */
export function calculateBill(input) {
  const rawItems = Array.isArray(input.items) ? input.items : [];
  const items = rawItems.map((item) => {
    const qty = Math.max(0, round3(num(item.qty)));
    const price = Math.max(0, round2(num(item.price)));
    return {
      id: item.id || '',
      name: String(item.name ?? ''),
      qty,
      unit: item.unit || 'pcs',
      price,
      lineTotal: round2(qty * price),
    };
  });

  const subtotal = round2(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const discountType = input.discountType === 'amount' ? 'amount' : 'percent';
  const discountValue = Math.max(0, num(input.discountValue));
  let discountAmount = discountType === 'percent'
    ? (subtotal * discountValue) / 100
    : discountValue;
  discountAmount = round2(clamp(discountAmount, 0, subtotal));

  const taxable = round2(subtotal - discountAmount);
  const taxEnabled = Boolean(input.taxEnabled);
  const taxRate = clamp(num(input.taxRate), 0, 100);
  const taxAmount = taxEnabled ? round2((taxable * taxRate) / 100) : 0;
  const rawTotal = round2(taxable + taxAmount);
  const roundOff = input.roundOff !== false;
  const roundOffAmount = roundOff ? round2(Math.round(rawTotal) - rawTotal) : 0;
  const total = round2(rawTotal + roundOffAmount);

  return {
    ...input,
    items,
    discountType,
    discountValue,
    discountAmount,
    taxEnabled,
    taxRate,
    subtotal,
    taxable,
    taxAmount,
    rawTotal,
    roundOff,
    roundOffAmount,
    total,
  };
}

/* ----------------------------- Amount in words ---------------------------- */

const EN_ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const EN_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function enTwo(n) {
  if (n < 20) return EN_ONES[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${EN_TENS[tens]}${ones ? ` ${EN_ONES[ones]}` : ''}`;
}

function enThree(n) {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts = [];
  if (hundred) parts.push(`${EN_ONES[hundred]} Hundred`);
  if (rest) parts.push(enTwo(rest));
  return parts.join(' ');
}

export function integerToWordsEN(value) {
  let n = Math.floor(Math.abs(num(value)));
  if (n === 0) return 'Zero';
  if (n > 9999999999999) return String(n);
  const parts = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore > 0) parts.push(`${integerToWordsEN(crore)} Crore`);
  if (lakh > 0) parts.push(`${enTwo(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${enTwo(thousand)} Thousand`);
  if (n > 0) parts.push(enThree(n));
  return parts.join(' ');
}

const HI_ONES = [
  '', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस',
  'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
];
const HI_TENS = ['', '', 'बीस', 'तीस', 'चालीस', 'पचास', 'साठ', 'सत्तर', 'अस्सी', 'नब्बे'];
const HI_IRREGULAR = {
  21: 'इक्कीस', 22: 'बाईस', 23: 'तेईस', 24: 'चौबीस', 25: 'पच्चीस', 26: 'छब्बीस', 27: 'सत्ताईस', 28: 'अट्ठाईस', 29: 'उनतीस',
  31: 'इकतीस', 32: 'बत्तीस', 33: 'तैंतीस', 34: 'चौंतीस', 35: 'पैंतीस', 36: 'छत्तीस', 37: 'सैंतीस', 38: 'अड़तीस', 39: 'उनतालीस',
  41: 'इकतालीस', 42: 'बयालीस', 43: 'तैंतालीस', 44: 'चौवालीस', 45: 'पैंतालीस', 46: 'छियालीस', 47: 'सैंतालीस', 48: 'अड़तालीस', 49: 'उनचास',
  51: 'इक्यावन', 52: 'बावन', 53: 'तिरेपन', 54: 'चौवन', 55: 'पचपन', 56: 'छप्पन', 57: 'सत्तावन', 58: 'अट्ठावन', 59: 'उनसठ',
  61: 'इकसठ', 62: 'बासठ', 63: 'तिरेसठ', 64: 'चौंसठ', 65: 'पैंसठ', 66: 'छियासठ', 67: 'सड़सठ', 68: 'अड़सठ', 69: 'उनहत्तर',
  71: 'इकहत्तर', 72: 'बहत्तर', 73: 'तिहत्तर', 74: 'चौहत्तर', 75: 'पचहत्तर', 76: 'छिहत्तर', 77: 'सतहत्तर', 78: 'अठहत्तर', 79: 'उन्यासी',
  81: 'इक्यासी', 82: 'बयासी', 83: 'तिरासी', 84: 'चौरासी', 85: 'पचासी', 86: 'छियासी', 87: 'सत्तासी', 88: 'अट्ठासी', 89: 'नवासी',
  91: 'इक्यानवे', 92: 'बानवे', 93: 'तिरानवे', 94: 'चौरानवे', 95: 'पंचानवे', 96: 'छियानवे', 97: 'सत्तानवे', 98: 'अट्ठानवे', 99: 'निन्यानवे',
};

function hiTwo(n) {
  if (n < 20) return HI_ONES[n];
  if (n % 10 === 0) return HI_TENS[Math.floor(n / 10)];
  return HI_IRREGULAR[n] || `${HI_TENS[Math.floor(n / 10)]} ${HI_ONES[n % 10]}`;
}

function hiThree(n) {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts = [];
  if (hundred) parts.push(`${HI_ONES[hundred]} सौ`);
  if (rest) parts.push(hiTwo(rest));
  return parts.join(' ');
}

export function integerToWordsHI(value) {
  let n = Math.floor(Math.abs(num(value)));
  if (n === 0) return 'शून्य';
  if (n > 9999999999999) return String(n);
  const parts = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore > 0) parts.push(`${integerToWordsHI(crore)} करोड़`);
  if (lakh > 0) parts.push(`${hiTwo(lakh)} लाख`);
  if (thousand > 0) parts.push(`${hiTwo(thousand)} हज़ार`);
  if (n > 0) parts.push(hiThree(n));
  return parts.join(' ');
}

/** "One Thousand Two Hundred Rupees Only" / "एक हज़ार दो सौ रुपये मात्र" */
export function amountInWords(amount, lang = 'en') {
  const value = Math.max(0, round2(num(amount)));
  let rupees = Math.floor(value);
  let paise = Math.round((value - rupees) * 100);
  if (paise === 100) {
    rupees += 1;
    paise = 0;
  }
  if (lang === 'hi') {
    let words = `${integerToWordsHI(rupees)} रुपये`;
    if (paise > 0) words += ` और ${integerToWordsHI(paise)} पैसे`;
    return `${words} मात्र`;
  }
  let words = `${integerToWordsEN(rupees)} Rupees`;
  if (paise > 0) words += ` and ${integerToWordsEN(paise)} Paise`;
  return `${words} Only`;
}

export function safeFileName(text) {
  return String(text || 'bill').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'bill';
}

/** True for a simple UPI ID such as name@bank. */
export function isValidUpiId(value) {
  const s = String(value ?? '').trim();
  return /^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$/.test(s) && !s.includes('..') && !s.endsWith('.');
}

/** Build a standard upi://pay link that opens the phone's UPI app. */
export function buildUpiLink(upiId, shopName, amount, note = '') {
  const params = [
    `pa=${encodeURIComponent(upiId)}`,
    `pn=${encodeURIComponent(shopName || 'Shop')}`,
    `am=${Number(amount || 0).toFixed(2)}`,
    'cu=INR',
  ];
  if (note) params.push(`tn=${encodeURIComponent(String(note).slice(0, 50))}`);
  return `upi://pay?${params.join('&')}`;
}

/** The single UPI payment link for a bill. Used by the button, the QR code and the PDF. */
export function billUpiLink(shop, bill) {
  if (!shop || !shop.upi || !bill) return '';
  return buildUpiLink(shop.upi, shop.name || 'BillBook', bill.total, `Bill ${bill.number}`);
}
