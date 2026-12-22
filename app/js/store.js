// BillBook — local storage, data sanitising, backups and demo data.

import {
  UNITS, addDaysISO, calculateBill, clamp, isValidISODate, isValidUpiId, round2, round3, todayISO, uid,
} from './utils.js';

const REAL_KEY = 'billbook:data:v1';
const DEMO_KEY = 'billbook:demo:v1';
const MODE_KEY = 'billbook:mode';
const PREFS_KEY = 'billbook:prefs:v1';

export const DEFAULT_SHOP = {
  name: '',
  ownerName: '',
  phone: '',
  address: '',
  gstin: '',
  upi: '',
  logo: '',
  billPrefix: 'INV-',
  nextBillNumber: 1,
  taxRate: 0,
  currency: 'INR',
};

export function defaultShop() {
  return { ...DEFAULT_SHOP };
}

export function emptyData() {
  return { version: 1, shop: defaultShop(), bills: [] };
}

function readJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    return false;
  }
}

function keyFor(mode) {
  return mode === 'demo' ? DEMO_KEY : REAL_KEY;
}

export function getMode() {
  try {
    return localStorage.getItem(MODE_KEY) === 'demo' ? 'demo' : 'real';
  } catch (err) {
    return 'real';
  }
}

export function setMode(mode) {
  try {
    localStorage.setItem(MODE_KEY, mode === 'demo' ? 'demo' : 'real');
    return true;
  } catch (err) {
    return false;
  }
}

export function getPrefs() {
  const prefs = readJSON(PREFS_KEY);
  return { lang: prefs && prefs.lang === 'hi' ? 'hi' : 'en' };
}

export function savePrefs(prefs) {
  return writeJSON(PREFS_KEY, { lang: prefs && prefs.lang === 'hi' ? 'hi' : 'en' });
}

/** Load and sanitise saved data. Never throws on bad data. */
export function loadData(mode = 'real') {
  const raw = readJSON(keyFor(mode));
  if (mode === 'demo' && !raw) return buildDemoData();
  const clean = sanitizeData(raw);
  return clean || emptyData();
}

export function saveData(data, mode = 'real') {
  return writeJSON(keyFor(mode), data);
}

function cleanString(value, max = 200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function sanitizeShop(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const prefix = cleanString(s.billPrefix, 16);
  const next = Math.trunc(Number(s.nextBillNumber));
  const tax = Number(s.taxRate);
  const logo = typeof s.logo === 'string' && s.logo.startsWith('data:image/') && s.logo.length < 600000 ? s.logo : '';
  const upi = cleanString(s.upi, 60);
  return {
    name: cleanString(s.name, 80),
    ownerName: cleanString(s.ownerName, 80),
    phone: cleanString(s.phone, 30),
    address: cleanString(s.address, 300),
    gstin: cleanString(s.gstin, 20).toUpperCase(),
    upi: isValidUpiId(upi) ? upi : '',
    logo,
    billPrefix: prefix.slice(0, 16),
    nextBillNumber: Number.isFinite(next) && next >= 1 ? next : 1,
    taxRate: Number.isFinite(tax) ? clamp(round2(tax), 0, 100) : 0,
    currency: 'INR',
  };
}

function sanitizeBill(raw, index, usedIds, usedNumbers) {
  if (!raw || typeof raw !== 'object') return null;
  const number = cleanString(raw.number, 40);
  if (!number) return null;

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = [];
  for (const it of rawItems) {
    if (!it || typeof it !== 'object') continue;
    const name = cleanString(it.name, 120);
    if (!name) continue;
    const qty = round3(Number(it.qty));
    const price = round2(Number(it.price));
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) continue;
    const unit = UNITS.includes(it.unit) ? it.unit : 'pcs';
    items.push({ id: cleanString(it.id, 60) || uid('item'), name, qty, unit, price });
  }
  if (!items.length) return null;

  let id = cleanString(raw.id, 80) || uid('bill');
  if (usedIds.has(id)) id = uid('bill');
  usedIds.add(id);

  let billNumber = number;
  if (usedNumbers.has(billNumber)) billNumber = `${number}-${index + 1}`;
  usedNumbers.add(billNumber);

  const date = isValidISODate(raw.date) ? raw.date : todayISO();
  const created = new Date(raw.createdAt);
  const createdAt = Number.isNaN(created.getTime()) ? new Date(`${date}T12:00:00`).toISOString() : created.toISOString();
  const updated = new Date(raw.updatedAt);
  const discountType = raw.discountType === 'amount' ? 'amount' : 'percent';
  const discountValue = Math.max(0, Number(raw.discountValue) || 0);
  const taxRate = clamp(Number(raw.taxRate) || 0, 0, 100);
  const customer = raw.customer && typeof raw.customer === 'object' ? raw.customer : {};

  const base = {
    id,
    number: billNumber,
    date,
    createdAt,
    ...(Number.isNaN(updated.getTime()) ? {} : { updatedAt: updated.toISOString() }),
    customer: {
      name: cleanString(customer.name, 100),
      phone: cleanString(customer.phone, 30),
    },
    items,
    discountType,
    discountValue: round2(discountValue),
    taxEnabled: Boolean(raw.taxEnabled),
    taxRate,
    roundOff: raw.roundOff !== false,
  };
  return calculateBill(base);
}

/** Accept any object and return a safe BillBook data shape, or null. */
export function sanitizeData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const shop = sanitizeShop(raw.shop);
  const rawBills = Array.isArray(raw.bills) ? raw.bills : [];
  const usedIds = new Set();
  const usedNumbers = new Set();
  const bills = [];
  rawBills.forEach((bill, index) => {
    const clean = sanitizeBill(bill, index, usedIds, usedNumbers);
    if (clean) bills.push(clean);
  });
  return { version: 1, shop, bills };
}

/** Make the JSON file downloaded by the Backup button. */
export function makeBackup(data, lang = 'en') {
  return {
    app: 'BillBook',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      shop: data.shop,
      bills: data.bills,
      settings: { lang: lang === 'hi' ? 'hi' : 'en' },
    },
  };
}

/** Parse a backup text. Returns { data, lang } or null if it is not a BillBook backup. */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (err) {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  if (obj.app !== 'BillBook' || obj.version !== 1) return null;
  if (!obj.data || typeof obj.data !== 'object') return null;
  const data = sanitizeData(obj.data);
  if (!data) return null;
  const lang = obj.data.settings && obj.data.settings.lang === 'hi' ? 'hi' : 'en';
  return { data, lang };
}

/* -------------------------------- CSV export ------------------------------- */

function csvCell(value, guardFormula = false) {
  let s = String(value ?? '');
  // Stop Excel from treating a text value like =, +, - or @ as a formula.
  if (guardFormula && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * All bills as one CSV text, ready for Excel or an accountant.
 * Columns: Date, Bill No, Customer, Items, Subtotal, Discount, Tax, Total.
 */
export function buildBillsCsv(bills) {
  const sorted = [...(Array.isArray(bills) ? bills : [])].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
  const header = ['Date', 'Bill No', 'Customer', 'Items', 'Subtotal', 'Discount', 'Tax', 'Total'];
  const amount = (value) => round2(Number(value) || 0).toFixed(2);
  const rows = sorted.map((bill) => [
    csvCell(bill.date),
    csvCell(bill.number, true),
    csvCell((bill.customer && bill.customer.name) || '', true),
    csvCell((bill.items || []).length),
    csvCell(amount(bill.subtotal)),
    csvCell(amount(bill.discountAmount)),
    csvCell(amount(bill.taxAmount)),
    csvCell(amount(bill.total)),
  ].join(','));
  // The byte-order mark helps Excel show Hindi names correctly.
  return `\uFEFF${[header.join(','), ...rows].join('\r\n')}\r\n`;
}

/* ------------------------------- Demo data -------------------------------- */

function demoBill(number, daysAgo, customer, items, opts = {}) {
  const date = addDaysISO(todayISO(), -daysAgo);
  const hour = 10 + (Number(number.slice(-2)) % 9);
  return calculateBill({
    id: `demo-${number}`,
    number,
    date,
    createdAt: new Date(`${date}T${String(hour).padStart(2, '0')}:15:00`).toISOString(),
    customer: { name: customer.name || '', phone: customer.phone || '' },
    items: items.map((it, i) => ({
      id: `demo-item-${number}-${i}`,
      name: it[0],
      qty: it[1],
      unit: it[2],
      price: it[3],
    })),
    discountType: opts.discountType || 'percent',
    discountValue: opts.discountValue || 0,
    taxEnabled: opts.taxEnabled !== undefined ? opts.taxEnabled : true,
    taxRate: opts.taxRate !== undefined ? opts.taxRate : 5,
    roundOff: true,
  });
}

/**
 * A separate sample shop with bills spread over the last 7 days.
 * It is stored under its own key and is never merged into real data.
 */
export function buildDemoData() {
  const bills = [
    demoTen(),
    demoBill('SGS-1008', 0, { name: 'Sunita Devi', phone: '98110 22334' }, [
      ['Basmati Rice', 5, 'kg', 110],
      ['Toor Dal', 2, 'kg', 145],
      ['Sunflower Oil', 1, 'l', 140],
    ]),
    demoBill('SGS-1007', 0, { name: 'Amit Kumar', phone: '99530 11223' }, [
      ['Parle-G Biscuits', 10, 'pack', 10],
      ['Tata Salt', 2, 'pack', 28],
      ['Amul Butter', 2, 'pcs', 62],
      ['Surf Excel', 1, 'kg', 135],
    ], { discountType: 'amount', discountValue: 10 }),
    demoBill('SGS-1006', 1, { name: 'Priya Singh', phone: '98765 44556' }, [
      ['Colgate Toothpaste', 2, 'pcs', 95],
      ['Dettol Soap', 4, 'pcs', 45],
      ['Clinic Plus Shampoo', 1, 'bottle', 185],
    ], { discountType: 'percent', discountValue: 5 }),
    demoBill('SGS-1005', 2, { name: 'Mohammed Irfan', phone: '98111 67890' }, [
      ['Aashirvaad Atta', 1, 'bag', 520],
      ['Fortune Sunflower Oil', 1, 'bottle', 690],
      ['Sugar', 2, 'kg', 48],
    ], { taxEnabled: false, taxRate: 0 }),
    demoBill('SGS-1004', 3, {}, [
      ['Eggs', 1, 'dozen', 84],
      ['Brown Bread', 1, 'pack', 45],
      ['Amul Taaza Milk', 4, 'pack', 28],
    ], { taxEnabled: false, taxRate: 0 }),
    demoBill('SGS-1003', 4, { name: 'Geeta Verma', phone: '98999 33445' }, [
      ['Lays Chips', 6, 'pack', 20],
      ['Coca Cola 2 L', 2, 'bottle', 95],
      ['Dairy Milk', 5, 'pcs', 45],
    ], { discountType: 'amount', discountValue: 20, taxRate: 12 }),
    demoBill('SGS-1002', 5, { name: 'Ramesh Yadav', phone: '97170 55667' }, [
      ['Tata Tea Gold', 1, 'pack', 610],
      ['Patanjali Honey', 1, 'bottle', 399],
      ['Bournvita', 1, 'pack', 245],
      ['Horlicks', 1, 'pack', 265],
    ], { discountType: 'percent', discountValue: 2 }),
    demoBill('SGS-1001', 6, { name: 'Anita Sharma', phone: '98180 77889' }, [
      ['Basmati Rice', 10, 'kg', 110],
      ['Chana Dal', 1, 'kg', 95],
      ['Mustard Oil', 1, 'l', 165],
      ['Haldi Powder', 1, 'pack', 38],
    ]),
  ];

  const shop = {
    ...defaultShop(),
    name: 'Sharma General Store',
    ownerName: 'Rakesh Sharma',
    phone: '+91 98765 43210',
    address: '12, Main Market, Lajpat Nagar, New Delhi 110024',
    gstin: '07ABCDE1234F1Z5',
    upi: 'sharmageneralstore@okhdfcbank',
    billPrefix: 'SGS-',
    nextBillNumber: 1009,
    taxRate: 5,
  };
  return { version: 1, shop, bills };
}

function demoTen() {
  return demoBill('SGS-1009', 0, { name: 'Deepak Saini', phone: '98100 12345' }, [
    ['Basmati Rice', 2, 'kg', 110],
    ['Amul Butter', 1, 'pcs', 62],
    ['Parle-G Biscuits', 5, 'pack', 10],
  ], { discountType: 'percent', discountValue: 0, taxEnabled: true, taxRate: 5 });
}
