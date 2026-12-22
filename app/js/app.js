// BillBook — offline bill maker. Vanilla JS, no build step, no server.

import { setLanguage, getLanguage, t } from './i18n.js';
import {
  UNITS, addDaysISO, amountInWords, billUpiLink, calculateBill, clamp, compactMoney, formatBillNumber,
  formatDate, formatLongDate, formatNumber, formatQty, formatWeekday, initials, isValidISODate, isValidUpiId,
  money, moneyPlain, niceMax, num, round2, round3, safeFileName, signedMoney, todayISO, uid,
} from './utils.js';
import {
  buildBillsCsv, buildDemoData, emptyData, getMode, getPrefs, loadData, makeBackup, parseBackup,
  sanitizeData, saveData, savePrefs, setMode,
} from './store.js';
import { billNeedsPdfWarning, buildBillPdf } from './pdf.js';
import { encodeQr, qrSvgMarkup } from './qr.js';

/* --------------------------------- State --------------------------------- */

let data = emptyData();
let mode = 'real';
let route = { name: 'dashboard' };
let deferredPrompt = null;
let formDraft = null;
let shopLogoDraft = null;
let shopFormDraft = null;
let billFilter = { query: '', preset: 'all', from: '', to: '' };
let reportPeriod = '7';
let savingBill = false;
let lastBillsView = false;

const viewEl = document.getElementById('view');

/* -------------------------------- Helpers -------------------------------- */

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

const isHi = () => getLanguage() === 'hi';

function pageHead(title, subtitle = '', actions = '') {
  return `<div class="page-head">
    <div><h1>${esc(title)}</h1>${subtitle ? `<p class="page-sub">${esc(subtitle)}</p>` : ''}</div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ''}
  </div>`;
}

function unitLabel(unit) {
  const key = `unit.${UNITS.includes(unit) ? unit : 'pcs'}`;
  return t(key);
}

function qtyWithUnit(qty, unit) {
  return `${formatQty(qty)} ${unitLabel(unit)}`;
}

function sortBills(bills) {
  return [...bills].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

function getBill(id) {
  return data.bills.find((b) => b.id === id) || null;
}

function monthLabel(lang = getLanguage()) {
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'long', year: 'numeric' }).format(new Date());
  } catch (err) {
    return '';
  }
}

function greetingKey() {
  const hour = new Date().getHours();
  if (hour < 12) return 'greet.morning';
  if (hour < 17) return 'greet.afternoon';
  return 'greet.evening';
}

function persistData() {
  const ok = saveData(data, mode);
  if (!ok) toast(t('form.storageFull'), 'error');
  return ok;
}

/* --------------------------------- Toast --------------------------------- */

function toast(message, type = 'success') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span class="toast-icon">${icon(type === 'error' ? 'alert-triangle' : type === 'info' ? 'info' : 'check')}</span><span>${esc(message)}</span>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  window.setTimeout(() => {
    el.classList.remove('show');
    window.setTimeout(() => el.remove(), 260);
  }, 3600);
}

/* --------------------------------- Dialog -------------------------------- */

/**
 * Show a modal dialog. Resolves with the chosen button's value (or null).
 * buttons: [{ label, value, variant, autofocus }]
 */
function showDialog({ title, message, iconName = 'info', tone = 'info', buttons = [] }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const previousFocus = document.activeElement;
    const buttonsHtml = buttons.map((b, i) => (
      `<button type="button" class="btn ${b.variant || 'btn-secondary'}" data-modal-value="${i}"${b.autofocus ? ' data-autofocus' : ''}>${esc(b.label)}</button>`
    )).join('');
    root.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-message">
        <div class="modal-icon tone-${tone}">${icon(iconName)}</div>
        <h2 id="modal-title">${esc(title)}</h2>
        <p id="modal-message">${esc(message)}</p>
        <div class="modal-actions">${buttonsHtml}</div>
      </div>
    </div>`;
    root.hidden = false;
    document.body.classList.add('modal-open');

    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey);
      root.onclick = null;
      root.innerHTML = '';
      root.hidden = true;
      document.body.classList.remove('modal-open');
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
      resolve(value);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      }
      if (e.key === 'Tab') {
        const focusables = Array.from(root.querySelectorAll('button'));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    root.onclick = (e) => {
      const btn = e.target.closest('[data-modal-value]');
      if (btn) {
        finish(buttons[Number(btn.dataset.modalValue)].value);
        return;
      }
      if (e.target === root.querySelector('[data-modal-backdrop]')) finish(null);
    };
    document.addEventListener('keydown', onKey);
    const preferred = root.querySelector('[data-autofocus]')
      || root.querySelectorAll('[data-modal-value]')[buttons.length - 1];
    if (preferred) window.setTimeout(() => preferred.focus(), 20);
  });
}

/* ------------------------------ Install (PWA) ----------------------------- */

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function updateInstallButtons() {
  const available = !isStandalone() && (Boolean(deferredPrompt) || isIOS());
  document.querySelectorAll('[data-install-btn]').forEach((btn) => {
    btn.hidden = !available;
  });
}

async function handleInstall() {
  if (deferredPrompt) {
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    try {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice && choice.outcome === 'accepted') toast(t('install.done'), 'success');
    } catch (err) { /* user dismissed or prompt failed */ }
    updateInstallButtons();
    return;
  }
  if (isIOS()) {
    await showDialog({
      title: t('install.iosTitle'),
      message: t('install.iosText'),
      iconName: 'install',
      tone: 'info',
      buttons: [{ label: t('common.close'), value: true, variant: 'btn-primary' }],
    });
    return;
  }
  toast(t('install.unavailable'), 'info');
}

/* --------------------------- Shell & static labels ------------------------ */

function applyStaticI18n() {
  const lang = getLanguage();
  document.documentElement.lang = lang === 'hi' ? 'hi' : 'en';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  });
  const langLabel = lang === 'en' ? 'हिंदी' : 'English';
  ['lang-toggle-desktop', 'lang-toggle-mobile'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const label = el.querySelector('[data-lang-label]');
    if (label) label.textContent = langLabel;
    el.setAttribute('aria-label', lang === 'en' ? 'Switch language to Hindi' : 'भाषा बदलकर English करें');
    el.setAttribute('title', lang === 'en' ? 'हिंदी में देखें' : 'View in English');
  });
}

function renderDemoBanner() {
  const banner = document.getElementById('demo-banner');
  if (mode !== 'demo') {
    banner.hidden = true;
    banner.innerHTML = '';
    return;
  }
  banner.hidden = false;
  banner.innerHTML = `<div class="demo-banner-inner">
    <span class="demo-pill">${icon('sparkles')} ${esc(t('demo.prefix'))}</span>
    <p>${esc(t('demo.banner'))}</p>
    <button type="button" class="btn btn-sm btn-banner" data-action="exit-demo">${esc(t('common.exitDemo'))}</button>
  </div>`;
}

function updateActiveNav() {
  const navKey = route.name === 'billForm'
    ? (route.id ? 'bills' : 'new')
    : route.name === 'bill' ? 'bills' : route.name;
  document.querySelectorAll('[data-nav]').forEach((el) => {
    const active = el.dataset.nav === navKey;
    el.classList.toggle('active', active);
    if (active) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
}

function parseRoute(hash = window.location.hash) {
  const raw = String(hash || '').replace(/^#\/?/, '').split('?')[0];
  if (!raw || raw === 'dashboard') return { name: 'dashboard' };
  if (raw === 'bills') return { name: 'bills' };
  if (raw === 'reports') return { name: 'reports' };
  if (raw === 'shop') return { name: 'shop' };
  if (raw === 'settings') return { name: 'settings' };
  if (raw === 'bill/new') return { name: 'billForm', id: null };
  let match = /^bill\/([^/]+)\/edit$/.exec(raw);
  if (match) return { name: 'billForm', id: decodeURIComponent(match[1]) };
  match = /^bill\/([^/]+)$/.exec(raw);
  if (match) return { name: 'bill', id: decodeURIComponent(match[1]) };
  return { name: 'dashboard' };
}

function navigate(hash) {
  if (window.location.hash === hash) {
    onRouteChange();
  } else {
    window.location.hash = hash;
  }
}

function onRouteChange() {
  route = parseRoute();
  formDraft = null;
  shopFormDraft = null;
  savingBill = false;
  lastBillsView = false;
  renderApp();
  window.scrollTo(0, 0);
}

function renderApp() {
  applyStaticI18n();
  renderDemoBanner();
  updateActiveNav();
  updateInstallButtons();
  document.body.dataset.route = route.name;
  document.body.classList.toggle('hide-bottom-nav', route.name === 'billForm');

  let title = 'BillBook';
  if (route.name === 'dashboard') {
    title = `Dashboard · BillBook`;
    viewEl.innerHTML = dashboardHtml();
  } else if (route.name === 'bills') {
    title = `Bills · BillBook`;
    viewEl.innerHTML = billsViewHtml();
    bindBillsView();
  } else if (route.name === 'billForm') {
    title = `${route.id ? t('form.editTitle') : t('form.newTitle')} · BillBook`;
    const html = billFormHtml(route.id);
    viewEl.innerHTML = html;
    if (html) bindBillForm(route.id);
  } else if (route.name === 'bill') {
    title = `Bill · BillBook`;
    viewEl.innerHTML = billViewHtml(route.id);
    bindBillView();
  } else if (route.name === 'reports') {
    title = `Reports · BillBook`;
    viewEl.innerHTML = reportsViewHtml();
    bindReportsView();
  } else if (route.name === 'shop') {
    title = `Shop setup · BillBook`;
    if (!shopFormDraft) {
      shopFormDraft = shopToForm(data.shop);
      shopLogoDraft = data.shop.logo || '';
    }
    viewEl.innerHTML = shopViewHtml(shopFormDraft);
    bindShopView();
  } else if (route.name === 'settings') {
    title = `Settings · BillBook`;
    viewEl.innerHTML = settingsViewHtml();
    bindSettingsView();
  }
  document.title = title;
}

function handleLanguageChange(lang) {
  const next = lang === 'hi' ? 'hi' : 'en';
  if (next === getLanguage()) return;
  if (route.name === 'billForm' && formDraft) captureBillDraft();
  if (route.name === 'shop') captureShopDraft();
  setLanguage(next);
  savePrefs({ lang: next });
  applyStaticI18n();
  renderApp();
}

function toggleLanguage() {
  handleLanguageChange(getLanguage() === 'en' ? 'hi' : 'en');
}

/* ------------------------------- Dashboard ------------------------------- */

function statCard(tone, iconName, label, value, sub, textValue = false) {
  return `<article class="stat-card tone-${tone}">
    <div class="stat-top"><span class="stat-icon">${icon(iconName)}</span><span class="stat-label">${esc(label)}</span></div>
    <strong class="stat-value${textValue ? ' is-text' : ''}">${esc(value)}</strong>
    <span class="stat-sub">${esc(sub)}</span>
  </article>`;
}

function renderSalesChart(days, total7) {
  const W = 420;
  const H = 242;
  const left = 38;
  const right = 10;
  const top = 26;
  const bottom = 44;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const maxSales = Math.max(...days.map((d) => d.total), 0);
  const maxVal = niceMax(maxSales);
  const fmt = (n) => Number(n).toFixed(2);

  let grid = '';
  for (let i = 0; i <= 4; i += 1) {
    const value = (maxVal * i) / 4;
    const y = top + plotH * (1 - i / 4);
    grid += `<line x1="${left}" y1="${fmt(y)}" x2="${W - right}" y2="${fmt(y)}" class="chart-grid${i === 0 ? ' chart-base' : ''}"/>`;
    grid += `<text x="${left - 7}" y="${fmt(y + 3.4)}" text-anchor="end" class="chart-axis-label">${esc(compactMoney(value))}</text>`;
  }

  const band = plotW / days.length;
  const barW = Math.min(30, band * 0.54);
  const bars = days.map((d, i) => {
    const cx = left + band * i + band / 2;
    const x = cx - barW / 2;
    const h = d.total > 0 ? Math.max(4, (d.total / maxVal) * plotH) : 0;
    const y = top + plotH - h;
    const tip = `${d.label} ${formatDate(d.iso)}: ${money(d.total)}`;
    return `<g>
      ${h > 0 ? `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(barW)}" height="${fmt(h)}" rx="5" class="chart-bar${d.isToday ? ' is-today' : ''}"><title>${esc(tip)}</title></rect>` : ''}
      ${d.total > 0 ? `<text x="${fmt(cx)}" y="${fmt(y - 6)}" text-anchor="middle" class="chart-value${d.isToday ? ' is-today' : ''}">${esc(compactMoney(d.total))}</text>` : ''}
      <text x="${fmt(cx)}" y="${fmt(top + plotH + 17)}" text-anchor="middle" class="chart-day${d.isToday ? ' is-today' : ''}">${esc(d.isToday ? t('bills.today') : d.label)}</text>
      <text x="${fmt(cx)}" y="${fmt(top + plotH + 31)}" text-anchor="middle" class="chart-date">${esc(d.dateNum)}</text>
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="${esc(t('dash.chartAria', { total: money(total7) }))}">${grid}${bars}</svg>`;
}

function billRowHtml(bill) {
  const count = bill.items.length;
  const countLabel = count === 1 ? t('bills.itemOne') : t('bills.itemCount', { count });
  const customer = bill.customer.name || t('common.walkIn');
  return `<a class="bill-row" href="#/bill/${encodeURIComponent(bill.id)}">
    <span class="bill-row-icon">${icon('receipt')}</span>
    <span class="bill-row-main">
      <span class="bill-row-title">#${esc(bill.number)}</span>
      <span class="bill-row-sub">${esc(customer)} · ${esc(formatDate(bill.date))}</span>
    </span>
    <span class="bill-row-side">
      <strong class="bill-row-amount">${money(bill.total)}</strong>
      <span class="bill-row-items">${esc(countLabel)}</span>
    </span>
    ${icon('chevron-right', 'bill-row-arrow')}
  </a>`;
}

function dashboardHtml() {
  const today = todayISO();
  const monthPrefix = today.slice(0, 7);
  const sorted = sortBills(data.bills);
  const todayBills = data.bills.filter((b) => b.date === today);
  const monthBills = data.bills.filter((b) => b.date.slice(0, 7) === monthPrefix);
  const todaySales = round2(todayBills.reduce((sum, b) => sum + b.total, 0));
  const monthSales = round2(monthBills.reduce((sum, b) => sum + b.total, 0));

  const itemMap = new Map();
  monthBills.forEach((bill) => bill.items.forEach((item) => {
    const key = item.name.trim().toLowerCase();
    if (!key) return;
    const entry = itemMap.get(key) || { name: item.name.trim(), qty: 0, unit: item.unit, amount: 0 };
    entry.qty = round3(entry.qty + item.qty);
    entry.unit = item.unit;
    entry.amount = round2(entry.amount + item.lineTotal);
    itemMap.set(key, entry);
  }));
  let topItem = null;
  itemMap.forEach((entry) => {
    if (!topItem || entry.qty > topItem.qty || (entry.qty === topItem.qty && entry.amount > topItem.amount)) topItem = entry;
  });

  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const iso = addDaysISO(today, -i);
    const total = round2(data.bills.filter((b) => b.date === iso).reduce((sum, b) => sum + b.total, 0));
    days.push({
      iso, total, isToday: i === 0, dateNum: iso.slice(8, 10), label: formatWeekday(iso),
    });
  }
  const total7 = round2(days.reduce((sum, d) => sum + d.total, 0));
  let bestDay = null;
  days.forEach((d) => { if (d.total > 0 && (!bestDay || d.total > bestDay.total)) bestDay = d; });

  const hasShop = Boolean(data.shop.name);
  const ownerFirst = (data.shop.ownerName || '').trim().split(/\s+/)[0] || '';
  const greeting = `${t(greetingKey())}${ownerFirst ? `, ${ownerFirst}` : ''}`;
  const heroEyebrow = `${greeting} · ${formatLongDate(new Date())}`;

  let heroTitle;
  let heroText;
  let heroActions;
  if (!hasShop) {
    heroTitle = t('dash.heroTitleSetup');
    heroText = t('dash.heroTextSetup');
    heroActions = `<a class="btn btn-light" href="#/shop">${icon('store')} ${esc(t('dash.setupBtn'))}</a>
      ${sorted.length ? '' : `<button type="button" class="btn btn-hero-ghost" data-action="load-demo">${icon('sparkles')} ${esc(t('dash.demoBtn'))}</button>`}`;
  } else if (!sorted.length) {
    heroTitle = t('dash.heroTitleFirst');
    heroText = t('dash.heroTextFirst');
    heroActions = `<a class="btn btn-light" href="#/bill/new">${icon('plus')} ${esc(t('dash.newBill'))}</a>
      <button type="button" class="btn btn-hero-ghost" data-action="load-demo">${icon('sparkles')} ${esc(t('dash.demoBtn'))}</button>`;
  } else {
    heroTitle = t('dash.heroTitle');
    heroText = t('dash.heroText');
    heroActions = `<a class="btn btn-light" href="#/bill/new">${icon('plus')} ${esc(t('dash.newBill'))}</a>
      <a class="btn btn-hero-ghost" href="#/bills">${icon('receipt')} ${esc(t('nav.bills'))}</a>`;
  }

  const heroArt = `<div class="hero-art" aria-hidden="true">
    <span class="hero-coin">₹</span>
    <div class="hero-paper">
      <div class="paper-head"><span class="paper-dot"></span><span class="paper-shop">${esc(data.shop.name || 'BillBook')}</span></div>
      <div class="paper-rule"></div>
      <div class="paper-row"><span>${esc(t('dash.todaySales'))}</span><strong>${money(todaySales)}</strong></div>
      <div class="paper-row"><span>${esc(t('dash.billsMonth'))}</span><strong>${monthBills.length}</strong></div>
      ${topItem ? `<div class="paper-row"><span>${esc(t('dash.topItem'))}</span><strong>${esc(topItem.name)}</strong></div>` : ''}
      <div class="paper-barcode"></div>
    </div>
  </div>`;

  const chartSub = bestDay
    ? t('dash.chartBest', { day: formatWeekday(bestDay.iso), amount: money(bestDay.total) })
    : t('dash.chartNoSales');

  const recentHtml = sorted.length
    ? `<div class="bill-list">${sorted.slice(0, 5).map(billRowHtml).join('')}</div>`
    : `<div class="empty-state compact">
        <span class="empty-icon">${icon('receipt')}</span>
        <h3>${esc(t('dash.recentEmpty'))}</h3>
        <p>${esc(t('dash.recentEmptyText'))}</p>
        <div class="empty-actions">
          <a class="btn btn-primary btn-sm" href="#/bill/new">${icon('plus')} ${esc(t('dash.newBill'))}</a>
          <button type="button" class="btn btn-secondary btn-sm" data-action="load-demo">${icon('sparkles')} ${esc(t('common.loadDemo'))}</button>
        </div>
      </div>`;

  return `<div class="dashboard-page">
    <section class="hero">
      <div class="hero-content">
        <p class="hero-eyebrow">${icon('sparkles')} ${esc(heroEyebrow)}</p>
        <h1>${esc(heroTitle)}</h1>
        <p class="hero-text">${esc(heroText)}</p>
        <div class="hero-actions">${heroActions}</div>
      </div>
      ${heroArt}
    </section>

    <section class="stat-grid" aria-label="${esc(t('nav.dashboard'))}">
      ${statCard('green', 'wallet', t('dash.todaySales'), money(todaySales), t(todayBills.length === 1 ? 'dash.todaySalesSubOne' : 'dash.todaySalesSub', { count: todayBills.length }))}
      ${statCard('amber', 'chart', t('dash.monthSales'), money(monthSales), monthLabel())}
      ${statCard('clay', 'receipt', t('dash.billsMonth'), String(monthBills.length), t(data.bills.length === 1 ? 'dash.billsAllOne' : 'dash.billsAll', { count: data.bills.length }))}
      ${topItem
        ? statCard('blue', 'package', t('dash.topItem'), topItem.name, t('dash.topItemSub', { qty: formatQty(topItem.qty), unit: unitLabel(topItem.unit) }), true)
        : statCard('blue', 'package', t('dash.topItem'), t('dash.noTopItem'), t('dash.noTopItemSub'), true)}
    </section>

    <div class="dash-grid">
      <section class="panel chart-panel">
        <div class="panel-head">
          <div class="panel-title-wrap">
            <span class="panel-icon">${icon('chart')}</span>
            <div><h2>${esc(t('dash.chartTitle'))}</h2><p>${esc(chartSub)}</p></div>
          </div>
          <div class="chart-total"><span>${esc(t('dash.chartTotal'))}</span><strong>${money(total7)}</strong></div>
        </div>
        <div class="chart-wrap">${renderSalesChart(days, total7)}</div>
      </section>

      <section class="panel recent-panel">
        <div class="panel-head">
          <div class="panel-title-wrap">
            <span class="panel-icon">${icon('clock')}</span>
            <div><h2>${esc(t('dash.recentTitle'))}</h2></div>
          </div>
          ${sorted.length ? `<a class="text-link" href="#/bills">${esc(t('dash.viewAll'))} ${icon('chevron-right')}</a>` : ''}
        </div>
        ${recentHtml}
      </section>
    </div>
  </div>`;
}

/* ------------------------------- Bills list ------------------------------ */

function filteredBills() {
  const q = billFilter.query.trim().toLowerCase();
  const today = todayISO();
  const monthPrefix = today.slice(0, 7);
  return sortBills(data.bills).filter((bill) => {
    if (billFilter.preset === 'today' && bill.date !== today) return false;
    if (billFilter.preset === 'month' && bill.date.slice(0, 7) !== monthPrefix) return false;
    if (billFilter.preset === 'custom') {
      if (billFilter.from && bill.date < billFilter.from) return false;
      if (billFilter.to && bill.date > billFilter.to) return false;
    }
    if (!q) return true;
    const haystack = [bill.number, bill.customer.name, bill.customer.phone, ...bill.items.map((it) => it.name)]
      .join(' ').toLowerCase();
    return haystack.includes(q);
  });
}

function billsViewHtml() {
  const hasFilters = Boolean(billFilter.query || billFilter.from || billFilter.to || billFilter.preset !== 'all');
  const presetButton = (preset, key) => {
    const active = billFilter.preset === preset;
    return `<button type="button" class="chip-btn${active ? ' active' : ''}" data-filter-preset="${preset}" aria-pressed="${active}">${esc(t(key))}</button>`;
  };
  return `<div class="bills-page">
        ${pageHead(t('bills.title'), t(data.bills.length === 1 ? 'bills.subtitleOne' : 'bills.subtitle', { count: data.bills.length }),
        `<button type="button" class="btn btn-secondary" data-action="export-csv"${data.bills.length ? '' : ' disabled'}>${icon('download')} ${esc(t('bills.exportCsv'))}</button>
        <a class="btn btn-primary" href="#/bill/new">${icon('plus')} ${esc(t('bills.newBill'))}</a>`)}
    <section class="panel filter-panel" aria-label="${esc(t('bills.title'))}">
      <div class="filter-top">
        <label class="search-box">
          <span class="sr-only">${esc(t('bills.searchAria'))}</span>
          ${icon('search')}
          <input id="bill-search" type="search" placeholder="${esc(t('bills.searchPh'))}" value="${esc(billFilter.query)}" autocomplete="off" enterkeyhint="search">
        </label>
        <div class="filter-dates">
          <label class="date-field"><span>${esc(t('bills.from'))}</span><input id="bill-from" type="date" value="${esc(billFilter.from)}"></label>
          <label class="date-field"><span>${esc(t('bills.to'))}</span><input id="bill-to" type="date" value="${esc(billFilter.to)}"></label>
          <button type="button" class="btn btn-ghost btn-sm clear-filter-btn" data-action="clear-filters" ${hasFilters ? '' : 'hidden'}>${icon('x')} ${esc(t('common.clear'))}</button>
        </div>
      </div>
      <div class="chip-row" role="group" aria-label="${esc(t('bills.title'))}">
        ${presetButton('all', 'bills.all')}
        ${presetButton('today', 'bills.today')}
        ${presetButton('month', 'bills.month')}
      </div>
    </section>
    <div id="bills-results" aria-live="polite"></div>
  </div>`;
}

function updateBillsResults() {
  const resultsEl = document.getElementById('bills-results');
  if (!resultsEl) return;
  const filtered = filteredBills();
  const total = round2(filtered.reduce((sum, b) => sum + b.total, 0));
  const hasAny = data.bills.length > 0;
  let body;
  if (!hasAny) {
    body = `<div class="panel empty-state">
      <span class="empty-icon">${icon('receipt')}</span>
      <h3>${esc(t('bills.emptyTitle'))}</h3>
      <p>${esc(t('bills.emptyText'))}</p>
      <div class="empty-actions">
        <a class="btn btn-primary" href="#/bill/new">${icon('plus')} ${esc(t('bills.newBill'))}</a>
        <button type="button" class="btn btn-secondary" data-action="load-demo">${icon('sparkles')} ${esc(t('common.loadDemo'))}</button>
      </div>
    </div>`;
  } else if (!filtered.length) {
    body = `<div class="panel empty-state">
      <span class="empty-icon">${icon('search')}</span>
      <h3>${esc(t('bills.noMatchTitle'))}</h3>
      <p>${esc(t('bills.noMatchText'))}</p>
      <div class="empty-actions"><button type="button" class="btn btn-secondary" data-action="clear-filters">${icon('x')} ${esc(t('bills.clearFilters'))}</button></div>
    </div>`;
  } else {
    body = `<div class="results-head">
        <span class="results-count">${esc(t(filtered.length === 1 ? 'bills.resultOne' : 'bills.results', { count: filtered.length }))}</span>
        <span class="results-total">${esc(t('bills.totalLabel', { total: money(total) }))}</span>
      </div>
      <div class="bill-list">${filtered.map(billRowHtml).join('')}</div>`;
  }
  resultsEl.innerHTML = body;
  const clearBtn = viewEl.querySelector('.clear-filter-btn');
  if (clearBtn) {
    clearBtn.hidden = !(billFilter.query || billFilter.from || billFilter.to || billFilter.preset !== 'all');
  }
}

function updatePresetButtons() {
  viewEl.querySelectorAll('[data-filter-preset]').forEach((btn) => {
    const active = btn.dataset.filterPreset === billFilter.preset;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function bindBillsView() {
  lastBillsView = true;
  const search = document.getElementById('bill-search');
  const from = document.getElementById('bill-from');
  const to = document.getElementById('bill-to');
  if (search) {
    search.addEventListener('input', () => {
      billFilter.query = search.value;
      updateBillsResults();
    });
  }
  [from, to].forEach((input) => {
    if (!input) return;
    input.addEventListener('change', () => {
      billFilter.from = from ? from.value : '';
      billFilter.to = to ? to.value : '';
      billFilter.preset = 'custom';
      updatePresetButtons();
      updateBillsResults();
    });
  });
  viewEl.querySelectorAll('[data-filter-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      billFilter.preset = btn.dataset.filterPreset;
      if (btn.dataset.filterPreset !== 'custom') {
        billFilter.from = '';
        billFilter.to = '';
        if (from) from.value = '';
        if (to) to.value = '';
      }
      updatePresetButtons();
      updateBillsResults();
    });
  });
  updateBillsResults();
}

  function clearBillFilters() {
    billFilter = { query: '', preset: 'all', from: '', to: '' };
    if (route.name === 'bills') {
      renderApp();
    }
  }

  function exportBillsCsv() {
    if (!data.bills.length) {
      toast(t('bills.exportEmpty'), 'info');
      return;
    }
    try {
      const csv = buildBillsCsv(data.bills);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const filename = `billbook-${mode === 'demo' ? 'demo-' : ''}bills-${todayISO()}.csv`;
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast(t('bills.exportDone', { count: data.bills.length }));
    } catch (err) {
      console.error('BillBook CSV export failed', err);
      toast(t('bills.exportError'), 'error');
    }
  }

  /* -------------------------------- Reports -------------------------------- */

  const REPORT_PERIODS = ['today', '7', '30', 'month'];

  function reportPeriodLabel(period) {
    if (period === 'today') return t('reports.periodToday');
    if (period === '30') return t('reports.period30');
    if (period === 'month') return t('reports.periodMonth');
    return t('reports.period7');
  }

  function billsForReportPeriod(period) {
    const today = todayISO();
    if (period === 'today') return data.bills.filter((b) => b.date === today);
    if (period === 'month') {
      const monthPrefix = today.slice(0, 7);
      return data.bills.filter((b) => b.date.slice(0, 7) === monthPrefix);
    }
    const daysBack = period === '30' ? 29 : 6;
    const from = addDaysISO(today, -daysBack);
    return data.bills.filter((b) => b.date >= from && b.date <= today);
  }

  /** Top items by quantity sold, then by amount. */
  function topReportItems(bills, limit = 5) {
    const map = new Map();
    bills.forEach((bill) => bill.items.forEach((item) => {
      const name = item.name.trim();
      if (!name) return;
      const key = name.toLowerCase();
      const entry = map.get(key) || { name, qty: 0, unit: item.unit, amount: 0 };
      entry.qty = round3(entry.qty + item.qty);
      entry.unit = item.unit;
      entry.amount = round2(entry.amount + item.lineTotal);
      map.set(key, entry);
    }));
    return [...map.values()]
      .sort((a, b) => b.qty - a.qty || b.amount - a.amount || a.name.localeCompare(b.name))
      .slice(0, limit);
  }

  function reportsViewHtml() {
    const today = todayISO();
    const monthPrefix = today.slice(0, 7);
    const todayBills = data.bills.filter((b) => b.date === today);
    const todayTotal = round2(todayBills.reduce((sum, b) => sum + b.total, 0));
    const weekStart = addDaysISO(today, -6);
    const weekBills = data.bills.filter((b) => b.date >= weekStart && b.date <= today);
    const weekTotal = round2(weekBills.reduce((sum, b) => sum + b.total, 0));
    const monthBills = data.bills.filter((b) => b.date.slice(0, 7) === monthPrefix);
    const monthTotal = round2(monthBills.reduce((sum, b) => sum + b.total, 0));

    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const iso = addDaysISO(today, -i);
      const total = round2(data.bills.filter((b) => b.date === iso).reduce((sum, b) => sum + b.total, 0));
      days.push({
        iso, total, isToday: i === 0, dateNum: iso.slice(8, 10), label: formatWeekday(iso),
      });
    }
    const total7 = round2(days.reduce((sum, d) => sum + d.total, 0));

    const period = REPORT_PERIODS.includes(reportPeriod) ? reportPeriod : '7';
    const periodBills = billsForReportPeriod(period);
    const periodTotal = round2(periodBills.reduce((sum, b) => sum + b.total, 0));
    const topItems = topReportItems(periodBills, 5);

    if (!data.bills.length) {
      return `<div class="reports-page">
        ${pageHead(t('reports.title'), t('reports.subtitle'))}
        <div class="panel empty-state">
          <span class="empty-icon">${icon('chart')}</span>
          <h3>${esc(t('reports.emptyTitle'))}</h3>
          <p>${esc(t('reports.emptyText'))}</p>
          <div class="empty-actions">
            <a class="btn btn-primary" href="#/bill/new">${icon('plus')} ${esc(t('bills.newBill'))}</a>
            <button type="button" class="btn btn-secondary" data-action="load-demo">${icon('sparkles')} ${esc(t('common.loadDemo'))}</button>
          </div>
        </div>
      </div>`;
    }

    const periodButton = (p) => {
      const active = p === period;
      return `<button type="button" class="chip-btn${active ? ' active' : ''}" data-report-period="${p}" aria-pressed="${active}">${esc(reportPeriodLabel(p))}</button>`;
    };

    const topHtml = topItems.length
      ? `<ol class="report-top-list">${topItems.map((item, i) => `<li class="report-top-row">
          <span class="report-rank">${i + 1}</span>
          <span class="report-item-main"><strong>${esc(item.name)}</strong><span class="report-item-qty">${esc(qtyWithUnit(item.qty, item.unit))}</span></span>
          <strong class="report-item-total">${money(item.amount)}</strong>
        </li>`).join('')}</ol>`
      : `<p class="report-top-empty">${esc(t('reports.topEmpty'))}</p>`;

    return `<div class="reports-page">
      ${pageHead(t('reports.title'), t('reports.subtitle'))}
      <section class="stat-grid report-stats" aria-label="${esc(t('reports.title'))}">
        ${statCard('green', 'wallet', t('reports.todaySales'), money(todayTotal), t(todayBills.length === 1 ? 'reports.todaySubOne' : 'reports.todaySub', { count: todayBills.length }))}
        ${statCard('amber', 'calendar', t('reports.weekSales'), money(weekTotal), t('reports.weekSub'))}
        ${statCard('clay', 'chart', t('reports.monthSales'), money(monthTotal), t('reports.monthSub', { month: monthLabel() }))}
      </section>
      <div class="dash-grid reports-grid">
        <section class="panel chart-panel">
          <div class="panel-head">
            <div class="panel-title-wrap">
              <span class="panel-icon">${icon('chart')}</span>
              <div><h2>${esc(t('reports.last7Title'))}</h2><p>${esc(t('reports.last7Sub'))}</p></div>
            </div>
            <div class="chart-total"><span>${esc(t('reports.total7'))}</span><strong>${money(total7)}</strong></div>
          </div>
          <div class="chart-wrap">${renderSalesChart(days, total7)}</div>
        </section>
        <section class="panel recent-panel top-items-panel">
          <div class="panel-head">
            <div class="panel-title-wrap">
              <span class="panel-icon">${icon('package')}</span>
              <div><h2>${esc(t('reports.topTitle'))}</h2><p>${esc(t('reports.topSub'))}</p></div>
            </div>
            <div class="chart-total"><span>${esc(t('reports.periodTotal'))}</span><strong>${money(periodTotal)}</strong></div>
          </div>
          <div class="chip-row report-periods" role="group" aria-label="${esc(t('reports.periodAria'))}">
            ${REPORT_PERIODS.map(periodButton).join('')}
          </div>
          ${topHtml}
        </section>
      </div>
    </div>`;
  }

  function bindReportsView() {
    viewEl.querySelectorAll('[data-report-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        reportPeriod = btn.dataset.reportPeriod;
        renderApp();
      });
    });
  }

  /* ------------------------------- Bill form ------------------------------- */

function blankItem() {
  return { id: uid('item'), name: '', qty: '1', unit: 'pcs', price: '' };
}

function makeFormDraft(bill) {
  if (bill) {
    return {
      billId: bill.id,
      isEdit: true,
      number: bill.number,
      date: bill.date,
      customer: { name: bill.customer.name || '', phone: bill.customer.phone || '' },
      items: bill.items.map((it) => ({
        id: it.id, name: it.name, qty: String(it.qty), unit: it.unit, price: String(it.price),
      })),
      discountType: bill.discountType,
      discountValue: bill.discountValue ? String(bill.discountValue) : '',
      taxEnabled: Boolean(bill.taxEnabled),
      taxRate: bill.taxRate ? String(bill.taxRate) : '0',
      roundOff: bill.roundOff !== false,
    };
  }
  const defaultRate = Number(data.shop.taxRate) || 0;
  return {
    billId: null,
    isEdit: false,
    number: formatBillNumber(data.shop.billPrefix, data.shop.nextBillNumber),
    date: todayISO(),
    customer: { name: '', phone: '' },
    items: [blankItem()],
    discountType: 'percent',
    discountValue: '',
    taxEnabled: defaultRate > 0,
    taxRate: String(defaultRate),
    roundOff: true,
  };
}

function itemRowHtml(item, index) {
  const lineTotal = money(round2(num(item.qty) * num(item.price)));
  const unitOptions = UNITS.map((u) => `<option value="${u}"${u === item.unit ? ' selected' : ''}>${esc(unitLabel(u))}</option>`).join('');
  return `<div class="item-row" data-index="${index}">
    <span class="item-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
    <label class="field item-name"><span>${esc(t('form.itemName'))}</span><input type="text" data-field="name" value="${esc(item.name)}" placeholder="${esc(t('form.itemNamePh'))}" autocomplete="off" maxlength="120"></label>
    <label class="field item-qty"><span>${esc(t('form.qty'))}</span><input type="number" data-field="qty" value="${esc(item.qty)}" inputmode="decimal" min="0" step="0.001" placeholder="1"></label>
    <label class="field item-unit"><span>${esc(t('form.unit'))}</span><select data-field="unit">${unitOptions}</select></label>
    <label class="field item-rate"><span>${esc(t('form.rate'))}</span><input type="number" data-field="price" value="${esc(item.price)}" inputmode="decimal" min="0" step="0.01" placeholder="0.00"></label>
    <div class="item-total"><span>${esc(t('form.lineTotal'))}</span><strong data-line-total>${lineTotal}</strong></div>
    <button type="button" class="icon-btn item-remove" data-action="remove-item" data-index="${index}" aria-label="${esc(t('form.removeItem', { n: index + 1 }))}" title="${esc(t('form.removeItem', { n: index + 1 }))}">${icon('x')}</button>
  </div>`;
}

function billFormHtml(billId) {
  const existing = billId ? getBill(billId) : null;
  if (billId && !existing) return billNotFoundHtml();
  if (!formDraft || formDraft.billId !== billId || formDraft.isEdit !== Boolean(billId)) {
    formDraft = makeFormDraft(existing);
  }
  const d = formDraft;
  const isEdit = Boolean(d.isEdit);
  const title = isEdit ? t('form.editTitle') : t('form.newTitle');
  const saveLabel = isEdit ? t('form.updateBill') : t('form.saveBill');
  const cancelHref = isEdit ? `#/bill/${encodeURIComponent(billId)}` : '#/bills';
  const backHref = isEdit ? `#/bill/${encodeURIComponent(billId)}` : '#/bills';
  const preview = calculateBill(d);
  const isBlank = !(d.customer.name || d.items.some((it) => it.name || it.price));

  return `<div class="form-page">
    <div class="form-top">
      <a class="back-link" href="${backHref}">${icon('arrow-left')} ${esc(t('form.back'))}</a>
      <span class="bill-no-chip">${esc(t('form.billNo'))}: <strong>${esc(d.number)}</strong></span>
    </div>
    <div class="page-head">
      <div><h1>${esc(title)}</h1><p class="page-sub">${esc(t('form.billNoHint'))}</p></div>
    </div>
    <form id="bill-form" novalidate autocomplete="off">
      <div class="form-layout">
        <div class="form-main">
          <section class="panel form-section">
            <div class="section-head"><div><h2>${esc(t('form.details'))}</h2><p>${esc(t('form.detailsSub'))}</p></div></div>
            <div class="field-grid three">
              <label class="field"><span>${esc(t('form.date'))}</span><input id="bill-date" type="date" value="${esc(d.date)}" required></label>
              <label class="field"><span>${esc(t('form.customerName'))} <em>${esc(t('common.optional'))}</em></span><input id="customer-name" type="text" value="${esc(d.customer.name)}" placeholder="${esc(t('form.customerNamePh'))}" maxlength="100"></label>
              <label class="field"><span>${esc(t('form.customerPhone'))} <em>${esc(t('common.optional'))}</em></span><input id="customer-phone" type="tel" inputmode="tel" value="${esc(d.customer.phone)}" placeholder="${esc(t('form.customerPhonePh'))}" maxlength="20"></label>
            </div>
          </section>

          <section class="panel form-section">
            <div class="section-head">
              <div><h2>${esc(t('form.items'))}</h2><p>${esc(t('form.itemsSub'))}</p></div>
              <button type="button" class="btn btn-secondary btn-sm" data-action="add-item">${icon('plus')} ${esc(t('form.addItem'))}</button>
            </div>
            <div id="item-rows" class="item-rows">${d.items.map(itemRowHtml).join('')}</div>
          </section>

          <section class="panel form-section">
            <div class="section-head"><div><h2>${esc(t('form.discountTax'))}</h2><p>${esc(t('form.discountTaxSub'))}</p></div></div>
            <div class="field-grid two">
              <div class="field">
                <span>${esc(t('form.discount'))}</span>
                <div class="input-group">
                  <select id="discount-type" aria-label="${esc(t('form.discountType'))}">
                    <option value="percent"${d.discountType === 'percent' ? ' selected' : ''}>${esc(t('form.percent'))}</option>
                    <option value="amount"${d.discountType === 'amount' ? ' selected' : ''}>${esc(t('form.amount'))}</option>
                  </select>
                  <input id="discount-value" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0" value="${esc(d.discountValue)}" aria-label="${esc(t('form.discount'))}">
                </div>
              </div>
              <div class="field">
                <span>${esc(t('form.taxRate'))}</span>
                <div class="tax-inline">
                  <label class="switch"><input id="tax-enabled" type="checkbox"${d.taxEnabled ? ' checked' : ''}><span class="switch-track"></span><span class="switch-text">${esc(t('form.tax'))}</span></label>
                  <input id="tax-rate" type="number" inputmode="decimal" min="0" max="100" step="0.01" value="${esc(d.taxRate)}" aria-label="${esc(t('form.taxRate'))}"${d.taxEnabled ? '' : ' disabled'}>
                </div>
              </div>
            </div>
            <label class="check-row">
              <input id="round-off" type="checkbox"${d.roundOff ? ' checked' : ''}>
              <span><strong>${esc(t('form.roundOff'))}</strong><small>${esc(t('form.roundOffHint'))}</small></span>
            </label>
          </section>
        </div>

        <aside class="panel summary-card" aria-label="${esc(t('form.summary'))}">
          <div class="summary-head"><span class="summary-icon">${icon('receipt')}</span><h2>${esc(t('form.summary'))}</h2></div>
          <div class="summary-rows">
            <div class="sum-row"><span>${esc(t('form.subtotal'))}</span><strong id="sum-subtotal">${money(preview.subtotal)}</strong></div>
            <div class="sum-row" id="sum-discount-row"><span id="sum-discount-label">${esc(t('form.discountRow'))}</span><strong id="sum-discount">${money(0)}</strong></div>
            <div class="sum-row" id="sum-tax-row"><span id="sum-tax-label">${esc(t('form.taxRow'))}</span><strong id="sum-tax">${money(0)}</strong></div>
            <div class="sum-row" id="sum-round-row"><span>${esc(t('form.roundOffRow'))}</span><strong id="sum-round">${money(0)}</strong></div>
          </div>
          <div class="sum-grand"><span>${esc(t('form.grandTotal'))}</span><strong id="sum-total">${money(preview.total)}</strong></div>
          <div class="summary-words"><span>${esc(t('form.words'))}</span><p id="sum-words">${esc(amountInWords(preview.total, getLanguage()))}</p></div>
          <div class="summary-actions">
            <button type="submit" class="btn btn-primary btn-block" id="save-bill-btn">${icon('save')} ${esc(saveLabel)}</button>
            <a class="btn btn-ghost btn-block" href="${cancelHref}">${esc(t('form.cancel'))}</a>
          </div>
          <p class="summary-foot">${icon('shield')} ${esc(t('privacy.text'))}</p>
        </aside>
      </div>

      <div class="form-save-bar">
        <div class="save-bar-total"><span>${esc(t('form.grandTotal'))}</span><strong id="sum-total-mobile">${money(preview.total)}</strong></div>
        <button type="submit" class="btn btn-primary" id="save-bill-btn-mobile">${icon('save')} ${esc(saveLabel)}</button>
      </div>
    </form>
  </div>`;
}

function renderItemRows(focusLast = false) {
  if (!formDraft) return;
  const rowsEl = document.getElementById('item-rows');
  if (!rowsEl) return;
  rowsEl.innerHTML = formDraft.items.map(itemRowHtml).join('');
  updateFormSummary();
  if (focusLast) {
    const rows = rowsEl.querySelectorAll('.item-row');
    const last = rows[rows.length - 1];
    const input = last ? last.querySelector('[data-field="name"]') : null;
    if (input) input.focus();
  }
}

function addFormItem() {
  if (!formDraft) return;
  formDraft.items.push(blankItem());
  renderItemRows(true);
}

function removeFormItem(index) {
  if (!formDraft) return;
  if (formDraft.items.length <= 1) formDraft.items = [blankItem()];
  else formDraft.items.splice(index, 1);
  renderItemRows(false);
}

function updateFormSummary() {
  if (!formDraft) return;
  const calc = calculateBill(formDraft);
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  set('sum-subtotal', money(calc.subtotal));

  const discountRow = document.getElementById('sum-discount-row');
  if (discountRow) discountRow.hidden = !(calc.discountAmount > 0);
  set('sum-discount-label', calc.discountType === 'percent'
    ? `${t('form.discountRow')} (${formatNumber(calc.discountValue, 2)}%)`
    : t('form.discountRow'));
  set('sum-discount', `- ${money(calc.discountAmount)}`);

  const taxRow = document.getElementById('sum-tax-row');
  if (taxRow) taxRow.hidden = !calc.taxEnabled;
  set('sum-tax-label', `${t('form.taxRow')} (${formatNumber(calc.taxRate, 2)}%)`);
  set('sum-tax', money(calc.taxAmount));

  const roundRow = document.getElementById('sum-round-row');
  if (roundRow) roundRow.hidden = !calc.roundOff;
  set('sum-round', signedMoney(calc.roundOffAmount));

  set('sum-total', money(calc.total));
  set('sum-total-mobile', money(calc.total));
  set('sum-words', amountInWords(calc.total, getLanguage()));
}

/** Copy the current form fields into formDraft (used before saving or switching language). */
function captureBillDraft() {
  if (!formDraft) return;
  const get = (id) => document.getElementById(id);
  const dateEl = get('bill-date');
  if (dateEl) {
    formDraft.date = dateEl.value;
    formDraft.customer.name = get('customer-name') ? get('customer-name').value : '';
    formDraft.customer.phone = get('customer-phone') ? get('customer-phone').value : '';
    formDraft.discountType = get('discount-type') && get('discount-type').value === 'amount' ? 'amount' : 'percent';
    formDraft.discountValue = get('discount-value') ? get('discount-value').value : '';
    formDraft.taxEnabled = get('tax-enabled') ? get('tax-enabled').checked : false;
    formDraft.taxRate = get('tax-rate') ? get('tax-rate').value : '0';
    formDraft.roundOff = get('round-off') ? get('round-off').checked : true;
  }
  document.querySelectorAll('#item-rows .item-row').forEach((row) => {
    const item = formDraft.items[Number(row.dataset.index)];
    if (!item) return;
    const name = row.querySelector('[data-field="name"]');
    const qty = row.querySelector('[data-field="qty"]');
    const unit = row.querySelector('[data-field="unit"]');
    const price = row.querySelector('[data-field="price"]');
    if (name) item.name = name.value;
    if (qty) item.qty = qty.value;
    if (unit) item.unit = unit.value;
    if (price) item.price = price.value;
  });
}

function validateBillDraft() {
  const d = formDraft;
  if (!isValidISODate(d.date)) return { key: 'form.errDate', focus: 'bill-date' };
  const validItems = [];
  for (let i = 0; i < d.items.length; i += 1) {
    const it = d.items[i];
    const name = String(it.name || '').trim();
    if (!name) continue;
    const qtyRaw = String(it.qty ?? '').trim();
    const qty = Number(qtyRaw);
    if (qtyRaw === '' || !Number.isFinite(qty) || qty <= 0) {
      return { key: 'form.errQty', vars: { name }, row: i, field: 'qty' };
    }
    const priceRaw = String(it.price ?? '').trim();
    const price = Number(priceRaw);
    if (priceRaw === '' || !Number.isFinite(price) || price < 0) {
      return { key: 'form.errRate', vars: { name }, row: i, field: 'price' };
    }
    validItems.push({
      id: it.id || uid('item'),
      name,
      qty: round3(qty),
      unit: UNITS.includes(it.unit) ? it.unit : 'pcs',
      price: round2(price),
    });
  }
  if (!validItems.length) return { key: 'form.errItems', focus: 'item-rows' };

  const subtotal = round2(validItems.reduce((sum, it) => sum + round2(it.qty * it.price), 0));
  const dvRaw = String(d.discountValue ?? '').trim();
  const dv = dvRaw === '' ? 0 : Number(dvRaw);
  if (!Number.isFinite(dv) || dv < 0) {
    return { key: d.discountType === 'percent' ? 'form.errDiscountPercent' : 'form.errDiscountAmount', focus: 'discount-value' };
  }
  if (d.discountType === 'percent' && dv > 100) return { key: 'form.errDiscountPercent', focus: 'discount-value' };
  if (d.discountType === 'amount' && dv > subtotal + 0.001) return { key: 'form.errDiscountAmount', focus: 'discount-value' };

  const trRaw = String(d.taxRate ?? '').trim();
  const tr = trRaw === '' ? 0 : Number(trRaw);
  if (!Number.isFinite(tr) || tr < 0 || tr > 100) return { key: 'form.errTax', focus: 'tax-rate' };

  return { ok: true, items: validItems, discountValue: round2(dv), taxRate: round2(tr) };
}

function focusInvalid(result) {
  if (!result) return;
  if (result.focus === 'item-rows') {
    const addBtn = viewEl.querySelector('[data-action="add-item"]');
    if (addBtn) addBtn.focus();
    return;
  }
  if (result.row !== undefined && result.row !== null) {
    const input = viewEl.querySelector(`.item-row[data-index="${result.row}"] [data-field="${result.field}"]`);
    if (input) {
      input.focus();
      if (typeof input.select === 'function') input.select();
    }
    return;
  }
  if (result.focus) {
    const el = document.getElementById(result.focus);
    if (el) el.focus();
  }
}

function setFormBusy(busy) {
  viewEl.querySelectorAll('#bill-form button[type="submit"]').forEach((btn) => { btn.disabled = busy; });
}

function submitBill() {
  if (!formDraft || savingBill) return;
  captureBillDraft();
  const check = validateBillDraft();
  if (!check.ok) {
    toast(t(check.key, check.vars || {}), 'error');
    focusInvalid(check);
    return;
  }
  savingBill = true;
  setFormBusy(true);

  const customer = {
    name: String(formDraft.customer.name || '').trim().slice(0, 100),
    phone: String(formDraft.customer.phone || '').trim().slice(0, 30),
  };

  if (formDraft.isEdit) {
    const idx = data.bills.findIndex((b) => b.id === formDraft.billId);
    if (idx < 0) {
      savingBill = false;
      setFormBusy(false);
      navigate('#/bills');
      return;
    }
    const old = data.bills[idx];
    const calc = calculateBill({
      ...old,
      id: old.id,
      number: old.number,
      date: formDraft.date,
      customer,
      items: check.items,
      discountType: formDraft.discountType,
      discountValue: check.discountValue,
      taxEnabled: Boolean(formDraft.taxEnabled),
      taxRate: check.taxRate,
      roundOff: Boolean(formDraft.roundOff),
      updatedAt: new Date().toISOString(),
    });
    const previous = data;
    data = { ...data, bills: data.bills.map((b, i) => (i === idx ? calc : b)) };
    if (!saveData(data, mode)) {
      data = previous;
      savingBill = false;
      setFormBusy(false);
      toast(t('form.errSave'), 'error');
      return;
    }
    toast(t('form.updated', { number: old.number }));
    formDraft = null;
    savingBill = false;
    navigate(`#/bill/${encodeURIComponent(old.id)}`);
    return;
  }

  const existing = new Set(data.bills.map((b) => b.number));
  let n = Math.max(1, Math.trunc(num(data.shop.nextBillNumber, 1)));
  let number;
  do {
    number = formatBillNumber(data.shop.billPrefix, n);
    n += 1;
  } while (existing.has(number));

  const bill = calculateBill({
    id: uid('bill'),
    number,
    date: formDraft.date,
    createdAt: new Date().toISOString(),
    customer,
    items: check.items,
    discountType: formDraft.discountType,
    discountValue: check.discountValue,
    taxEnabled: Boolean(formDraft.taxEnabled),
    taxRate: check.taxRate,
    roundOff: Boolean(formDraft.roundOff),
  });
  const previous = data;
  data = {
    ...data,
    shop: { ...data.shop, nextBillNumber: n },
    bills: [...data.bills, bill],
  };
  if (!saveData(data, mode)) {
    data = previous;
    savingBill = false;
    setFormBusy(false);
    toast(t('form.errSave'), 'error');
    return;
  }
  formDraft = null;
  savingBill = false;
  toast(t('form.saved', { number }));
  navigate(`#/bill/${encodeURIComponent(bill.id)}`);
}

function bindBillForm() {
  if (!formDraft) return;
  const form = document.getElementById('bill-form');
  const rowsEl = document.getElementById('item-rows');
  if (!form) return;

  const handleRow = (e) => {
    const target = e.target;
    const field = target.dataset ? target.dataset.field : null;
    if (!field) return;
    const row = target.closest('.item-row');
    if (!row) return;
    const item = formDraft.items[Number(row.dataset.index)];
    if (!item) return;
    item[field] = target.value;
    const lineEl = row.querySelector('[data-line-total]');
    if (lineEl) lineEl.textContent = money(round2(num(item.qty) * num(item.price)));
    updateFormSummary();
  };
  if (rowsEl) {
    rowsEl.addEventListener('input', handleRow);
    rowsEl.addEventListener('change', handleRow);
  }

  const on = (id, event, handler) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, () => { if (formDraft) handler(el); });
  };
  on('bill-date', 'input', (el) => { formDraft.date = el.value; });
  on('bill-date', 'change', (el) => { formDraft.date = el.value; });
  on('customer-name', 'input', (el) => { formDraft.customer.name = el.value; });
  on('customer-phone', 'input', (el) => { formDraft.customer.phone = el.value; });
  on('discount-type', 'change', (el) => { formDraft.discountType = el.value === 'amount' ? 'amount' : 'percent'; updateFormSummary(); });
  on('discount-value', 'input', (el) => { formDraft.discountValue = el.value; updateFormSummary(); });
  on('tax-enabled', 'change', (el) => {
    formDraft.taxEnabled = el.checked;
    const rate = document.getElementById('tax-rate');
    if (rate) rate.disabled = !el.checked;
    updateFormSummary();
  });
  on('tax-rate', 'input', (el) => { formDraft.taxRate = el.value; updateFormSummary(); });
  on('round-off', 'change', (el) => { formDraft.roundOff = el.checked; updateFormSummary(); });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitBill();
  });
  updateFormSummary();
}

/* ------------------------------- Bill view ------------------------------- */

function billNotFoundHtml() {
  return `<div class="bill-view-page">
    <div class="panel empty-state not-found">
      <span class="empty-icon">${icon('file-text')}</span>
      <h2>${esc(t('bill.notFoundTitle'))}</h2>
      <p>${esc(t('bill.notFoundText'))}</p>
      <div class="empty-actions">
        <a class="btn btn-primary" href="#/dashboard">${icon('home')} ${esc(t('bill.goHome'))}</a>
        <a class="btn btn-secondary" href="#/bills">${icon('receipt')} ${esc(t('bill.back'))}</a>
      </div>
    </div>
  </div>`;
}

function receiptHtml(bill) {
  const shop = data.shop;
  const kind = shop.gstin ? t('bill.taxInvoice') : t('bill.invoice');
  const customerName = bill.customer.name || t('common.walkIn');
  const customerPhone = bill.customer.phone || '';
      const discountLabel = bill.discountType === 'percent'
      ? `${t('bill.discount')} (${formatNumber(bill.discountValue, 2)}%)`
      : t('bill.discount');
    const upiLink = billUpiLink(shop, bill);
    const qr = upiLink ? encodeQr(upiLink) : null;
    const qrMarkup = qr ? qrSvgMarkup(qr, { label: t('bill.scanToPay') }) : '';

  const itemRows = bill.items.map((item, index) => `<tr>
    <td class="col-no">${index + 1}</td>
    <td class="col-item"><strong>${esc(item.name)}</strong></td>
    <td class="col-num">${esc(qtyWithUnit(item.qty, item.unit))}</td>
    <td class="col-num">${money(item.price)}</td>
    <td class="col-num col-strong">${money(item.lineTotal)}</td>
  </tr>`).join('');

  return `<article class="receipt" id="print-area" aria-label="${esc(t('bill.invoice'))} ${esc(bill.number)}">
    <header class="receipt-head">
      <div class="receipt-shop">
        ${shop.logo ? `<img class="receipt-logo" src="${esc(shop.logo)}" alt="${esc(shop.name || t('shop.logo'))}">` : ''}
        <div class="receipt-shop-text">
          <h2 class="receipt-shop-name">${esc(shop.name || t('app.name'))}</h2>
          ${shop.ownerName ? `<p class="receipt-owner">${esc(shop.ownerName)}</p>` : ''}
          ${shop.address ? `<p class="receipt-address">${esc(shop.address)}</p>` : ''}
          ${(shop.phone || shop.gstin) ? `<p class="receipt-contact">${shop.phone ? `<span>${esc(t('bill.phone'))}: ${esc(shop.phone)}</span>` : ''}${shop.gstin ? `<span>${esc(t('bill.gstin'))}: ${esc(shop.gstin)}</span>` : ''}</p>` : ''}
        </div>
      </div>
      <div class="receipt-meta">
        <span class="receipt-kind">${esc(kind)}</span>
        <dl class="receipt-meta-list">
          <div><dt>${esc(t('bill.billNo'))}</dt><dd>${esc(bill.number)}</dd></div>
          <div><dt>${esc(t('bill.date'))}</dt><dd>${esc(formatDate(bill.date))}</dd></div>
        </dl>
      </div>
    </header>

    <div class="receipt-customer">
      <div class="receipt-customer-text">
        <span class="receipt-label">${esc(t('bill.billTo'))}</span>
        <strong>${esc(customerName)}</strong>
        ${customerPhone ? `<span class="receipt-phone">${esc(t('bill.phone'))}: ${esc(customerPhone)}</span>` : ''}
      </div>
      <div class="receipt-total-pill"><span>${esc(t('bill.grandTotal'))}</span><strong>${money(bill.total)}</strong></div>
    </div>

    <div class="receipt-table-wrap">
      <table class="receipt-table">
        <colgroup><col class="c-no"><col class="c-item"><col class="c-qty"><col class="c-rate"><col class="c-amt"></colgroup>
        <thead><tr>
          <th class="col-no">#</th>
          <th class="col-item">${esc(t('bill.item'))}</th>
          <th class="col-num">${esc(t('bill.qty'))}</th>
          <th class="col-num">${esc(t('bill.rate'))}</th>
          <th class="col-num">${esc(t('bill.amount'))}</th>
        </tr></thead>
        <tbody>${itemRows}</tbody>
      </table>
    </div>

    <div class="receipt-bottom">
      <div class="receipt-words">
        <span class="receipt-label">${esc(t('bill.words'))}</span>
        <p>${esc(amountInWords(bill.total, getLanguage()))}</p>
      </div>
      <div class="receipt-totals">
        <div class="r-row"><span>${esc(t('bill.subtotal'))}</span><span>${money(bill.subtotal)}</span></div>
        ${bill.discountAmount > 0 ? `<div class="r-row"><span>${esc(discountLabel)}</span><span>- ${money(bill.discountAmount)}</span></div>` : ''}
        ${bill.taxEnabled ? `<div class="r-row"><span>${esc(t('bill.tax'))} (${formatNumber(bill.taxRate, 2)}%)</span><span>${money(bill.taxAmount)}</span></div>` : ''}
        ${bill.roundOff ? `<div class="r-row"><span>${esc(t('bill.roundOff'))}</span><span>${signedMoney(bill.roundOffAmount)}</span></div>` : ''}
        <div class="r-grand"><span>${esc(t('bill.grandTotal'))}</span><strong>${money(bill.total)}</strong></div>
      </div>
    </div>

          <footer class="receipt-foot">
        <div class="receipt-foot-main">
          <p class="receipt-thanks">${esc(t('bill.thankYou'))}</p>
          <p class="receipt-thanks-sub">${esc(t('bill.thanksSub'))}</p>
          ${shop.upi ? `<div class="receipt-pay">
            ${qrMarkup ? `<div class="receipt-qr">${qrMarkup}</div>` : ''}
            <div class="receipt-pay-text">
              ${qrMarkup ? `<span class="receipt-pay-label">${esc(t('bill.scanToPay'))}</span>` : ''}
              <p class="receipt-upi"><span>${esc(t('bill.payByUpi'))}:</span> <strong>${esc(shop.upi)}</strong></p>
            </div>
          </div>` : ''}
        </div>
      <div class="receipt-sign">
        ${shop.name ? `<span class="receipt-sign-for">${esc(t('bill.forShop', { shop: shop.name }))}</span>` : ''}
        <span class="receipt-sign-line"></span>
        <small>${esc(t('bill.signature'))}</small>
      </div>
    </footer>
    <p class="receipt-made">${esc(t('bill.madeWith'))}</p>
  </article>`;
}

  function whatsappShareLink(bill) {
    const shop = data.shop;
    const lines = [
      shop.name || t('app.name'),
      `${t('bill.waBill')}: ${bill.number}`,
      `${t('bill.waDate')}: ${formatDate(bill.date, getLanguage())}`,
      `${t('bill.waTotal')}: ${money(bill.total)}`,
    ];
    if (shop.upi) lines.push(`${t('bill.waUpi')}: ${shop.upi}`);
    lines.push('', t('bill.waThanks'));
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  function billViewHtml(id) {
    const bill = getBill(id);
    if (!bill) return billNotFoundHtml();
    const shop = data.shop;
    const upiLink = billUpiLink(shop, bill);
    return `<div class="bill-view-page">
      <div class="bill-toolbar no-print">
        <a class="back-link" href="#/bills">${icon('arrow-left')} ${esc(t('bill.back'))}</a>
        <div class="toolbar-actions">
          <a class="btn btn-secondary btn-sm" href="#/bill/${encodeURIComponent(bill.id)}/edit">${icon('edit')} ${esc(t('bill.edit'))}</a>
          <a class="btn btn-whatsapp btn-sm" href="${esc(whatsappShareLink(bill))}" target="_blank" rel="noopener noreferrer">${icon('whatsapp')} ${esc(t('bill.shareWhatsApp'))}</a>
          <button type="button" class="btn btn-secondary btn-sm" data-action="download-pdf">${icon('download')} ${esc(t('bill.download'))}</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="print-bill">${icon('printer')} ${esc(t('bill.print'))}</button>
          <button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete-bill">${icon('trash')} ${esc(t('bill.delete'))}</button>
        </div>
      </div>
      ${upiLink ? `<section class="upi-panel no-print" aria-label="${esc(t('bill.payByUpi'))}">
        <div class="upi-panel-text">
          <span class="upi-panel-label">${esc(t('bill.upiId'))}</span>
          <strong class="upi-panel-id">${esc(shop.upi)}</strong>
          <span class="upi-panel-amount">${money(bill.total)}</span>
        </div>
        <a class="btn btn-primary btn-upi" href="${esc(upiLink)}">${icon('wallet')} ${esc(t('bill.payUpiBtn'))}</a>
      </section>` : ''}
      <div class="receipt-wrap">${receiptHtml(bill)}</div>
    </div>`;
  }

function bindBillView() {
  // Bill view actions are handled by the global click handler.
}

async function handleDownloadPdf() {
  const bill = getBill(route.id);
  if (!bill) return;
  if (billNeedsPdfWarning(data.shop, bill)) {
    const choice = await showDialog({
      title: t('bill.pdfWarnTitle'),
      message: t('bill.pdfWarnText'),
      iconName: 'printer',
      tone: 'warning',
      buttons: [
        { label: t('bill.pdfAnyway'), value: 'pdf', variant: 'btn-secondary' },
        { label: t('bill.pdfUsePrint'), value: 'print', variant: 'btn-primary', autofocus: true },
      ],
    });
    if (choice === 'print') {
      window.print();
      return;
    }
    if (choice !== 'pdf') return;
  }
  try {
    const bytes = buildBillPdf(data.shop, bill);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const filename = `${safeFileName(bill.number)}-bill.pdf`;
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(t('bill.pdfDone', { file: filename }), 'success');
  } catch (err) {
    console.error('BillBook PDF generation failed', err);
    toast(t('bill.pdfError'), 'error');
  }
}

async function handleDeleteBill() {
  const bill = getBill(route.id);
  if (!bill) return;
  const ok = await showDialog({
    title: t('bill.deleteTitle'),
    message: t('bill.deleteText', { number: bill.number }),
    iconName: 'trash',
    tone: 'danger',
    buttons: [
      { label: t('common.cancel'), value: false, variant: 'btn-secondary', autofocus: true },
      { label: t('bill.deleteConfirm'), value: true, variant: 'btn-danger' },
    ],
  });
  if (!ok) return;
  const previous = data;
  data = { ...data, bills: data.bills.filter((b) => b.id !== bill.id) };
  if (!saveData(data, mode)) {
    data = previous;
    toast(t('toast.deleteError'), 'error');
    return;
  }
  toast(t('bill.deleted', { number: bill.number }));
  navigate('#/bills');
}

/* ------------------------------ Shop setup ------------------------------- */

  function shopToForm(shop) {
    return {
      name: shop.name || '',
      ownerName: shop.ownerName || '',
      phone: shop.phone || '',
      address: shop.address || '',
      gstin: shop.gstin || '',
      upi: shop.upi || '',
    billPrefix: shop.billPrefix || '',
    nextBillNumber: String(shop.nextBillNumber ?? 1),
    taxRate: String(shop.taxRate ?? 0),
  };
}

/** Keep typed shop details when the user switches language before saving. */
function captureShopDraft() {
  if (!shopFormDraft) return;
  const value = (id) => {
    const el = document.getElementById(id);
    return el ? el.value : undefined;
  };
  const fields = {
    name: 'shop-name',
    ownerName: 'shop-owner',
    phone: 'shop-phone',
          address: 'shop-address',
      gstin: 'shop-gstin',
      upi: 'shop-upi',
      billPrefix: 'shop-prefix',
    nextBillNumber: 'shop-next',
    taxRate: 'shop-tax',
  };
  Object.entries(fields).forEach(([key, id]) => {
    const v = value(id);
    if (v !== undefined) shopFormDraft[key] = v;
  });
}

function shopViewHtml(s = data.shop) {
  const logo = shopLogoDraft || '';
  const nextPreview = formatBillNumber(s.billPrefix, s.nextBillNumber);
  return `<div class="shop-page">
    ${pageHead(t('shop.title'), t('shop.subtitle'))}
    <form id="shop-form" novalidate autocomplete="off">
      <div class="shop-layout">
        <section class="panel form-section">
          <div class="section-head">
            <div><h2>${esc(t('shop.details'))}</h2><p>${esc(t('shop.detailsSub'))}</p></div>
            <span class="panel-icon">${icon('store')}</span>
          </div>
          <div class="field-grid two">
            <label class="field span-2"><span>${esc(t('shop.name'))}</span><input id="shop-name" type="text" value="${esc(s.name)}" placeholder="${esc(t('shop.namePh'))}" maxlength="80" required></label>
            <label class="field"><span>${esc(t('shop.owner'))}</span><input id="shop-owner" type="text" value="${esc(s.ownerName)}" placeholder="${esc(t('shop.ownerPh'))}" maxlength="80"></label>
            <label class="field"><span>${esc(t('shop.phone'))}</span><input id="shop-phone" type="tel" inputmode="tel" value="${esc(s.phone)}" placeholder="${esc(t('shop.phonePh'))}" maxlength="30"></label>
            <label class="field span-2"><span>${esc(t('shop.address'))}</span><textarea id="shop-address" rows="2" placeholder="${esc(t('shop.addressPh'))}" maxlength="300">${esc(s.address)}</textarea></label>
                          <label class="field span-2"><span>${esc(t('shop.gstin'))} <em>${esc(t('common.optional'))}</em></span><input id="shop-gstin" type="text" value="${esc(s.gstin)}" placeholder="07ABCDE1234F1Z5" maxlength="15" autocapitalize="characters" spellcheck="false"><small class="field-hint">${esc(t('shop.gstinHint'))}</small></label>
              <label class="field span-2"><span>${esc(t('shop.upi'))} <em>${esc(t('common.optional'))}</em></span><input id="shop-upi" type="text" value="${esc(s.upi || '')}" placeholder="${esc(t('shop.upiPh'))}" maxlength="60" autocapitalize="off" autocorrect="off" spellcheck="false"><small class="field-hint">${esc(t('shop.upiHint'))}</small></label>
            </div>

          <div class="field logo-field">
            <span>${esc(t('shop.logo'))}</span>
            <div class="logo-uploader">
              <div class="logo-preview" id="logo-preview">${logo ? `<img src="${esc(logo)}" alt="${esc(t('shop.logo'))}">` : `<span class="logo-placeholder">${esc(initials(s.name || 'BB'))}</span>`}</div>
              <div class="logo-actions">
                <div class="logo-buttons">
                  <button type="button" class="btn btn-secondary btn-sm" id="upload-logo-btn">${icon('upload')} ${esc(t('shop.upload'))}</button>
                  <input id="logo-input" type="file" accept="image/png,image/jpeg,image/webp" hidden>
                  <button type="button" class="btn btn-ghost btn-sm" id="remove-logo-btn" data-action="remove-logo"${logo ? '' : ' hidden'}>${icon('trash')} ${esc(t('shop.removeLogo'))}</button>
                </div>
                <p class="field-hint">${esc(t('shop.logoHint'))}</p>
              </div>
            </div>
          </div>
        </section>

        <section class="panel form-section">
          <div class="section-head">
            <div><h2>${esc(t('shop.billing'))}</h2><p>${esc(t('shop.billingSub'))}</p></div>
            <span class="panel-icon">${icon('receipt')}</span>
          </div>
          <div class="field-grid two">
            <label class="field"><span>${esc(t('shop.prefix'))}</span><input id="shop-prefix" type="text" value="${esc(s.billPrefix)}" placeholder="INV-" maxlength="16" spellcheck="false"><small class="field-hint">${esc(t('shop.prefixHint'))}</small></label>
            <label class="field"><span>${esc(t('shop.nextNumber'))}</span><input id="shop-next" type="number" min="1" step="1" inputmode="numeric" value="${esc(s.nextBillNumber)}"><small class="field-hint">${esc(t('shop.nextHint'))}</small></label>
          </div>
          <p class="next-bill-preview" id="next-bill-preview">${icon('receipt')} <span>${esc(t('shop.nextPreview', { number: nextPreview }))}</span></p>
          <label class="field"><span>${esc(t('shop.taxRate'))}</span><input id="shop-tax" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${esc(s.taxRate)}"><small class="field-hint">${esc(t('shop.taxRateHint'))}</small></label>
          <label class="field"><span>${esc(t('shop.currency'))}</span><input type="text" value="${esc(t('shop.currencyValue'))}" readonly><small class="field-hint">${esc(t('shop.currencyFixed'))}</small></label>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary btn-block">${icon('save')} ${esc(t('shop.save'))}</button>
          </div>
        </section>
      </div>
    </form>
  </div>`;
}

function updateLogoPreview() {
  const preview = document.getElementById('logo-preview');
  const removeBtn = document.getElementById('remove-logo-btn');
  const logo = shopLogoDraft || '';
  if (preview) {
    preview.innerHTML = logo
      ? `<img src="${esc(logo)}" alt="${esc(t('shop.logo'))}">`
      : `<span class="logo-placeholder">${esc(initials((document.getElementById('shop-name') || {}).value || 'BB'))}</span>`;
  }
  if (removeBtn) removeBtn.hidden = !logo;
}

function resizeImageToJpeg(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('image'));
      img.onload = () => {
        try {
          const max = 360;
          const scale = Math.min(1, max / img.width, max / img.height);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

async function handleLogoFile(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    toast(t('shop.logoType'), 'error');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast(t('shop.logoSize'), 'error');
    return;
  }
  try {
    shopLogoDraft = await resizeImageToJpeg(file);
    updateLogoPreview();
  } catch (err) {
    toast(t('shop.logoError'), 'error');
  }
}

function updateNextBillPreview() {
  const prefixEl = document.getElementById('shop-prefix');
  const nextEl = document.getElementById('shop-next');
  const preview = document.getElementById('next-bill-preview');
  if (!preview) return;
  const prefix = prefixEl ? prefixEl.value : '';
  const next = nextEl && nextEl.value !== '' ? Number(nextEl.value) : 1;
  preview.innerHTML = `${icon('receipt')} <span>${esc(t('shop.nextPreview', { number: formatBillNumber(prefix, Number.isFinite(next) ? next : 1) }))}</span>`;
}

function bindShopView() {
  const form = document.getElementById('shop-form');
  if (!form) return;
  const uploadBtn = document.getElementById('upload-logo-btn');
  const logoInput = document.getElementById('logo-input');
  if (uploadBtn && logoInput) {
    uploadBtn.addEventListener('click', () => logoInput.click());
    logoInput.addEventListener('change', async () => {
      await handleLogoFile(logoInput.files && logoInput.files[0]);
      logoInput.value = '';
    });
  }
  const prefixEl = document.getElementById('shop-prefix');
  const nextEl = document.getElementById('shop-next');
  const nameEl = document.getElementById('shop-name');
  [prefixEl, nextEl].forEach((el) => { if (el) el.addEventListener('input', updateNextBillPreview); });
  if (nameEl) {
    nameEl.addEventListener('input', () => {
      if (!shopLogoDraft) updateLogoPreview();
    });
  }
  const gstinEl = document.getElementById('shop-gstin');
  if (gstinEl) gstinEl.addEventListener('input', () => { gstinEl.value = gstinEl.value.toUpperCase(); });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = (id) => {
      const el = document.getElementById(id);
      return el ? el.value : '';
    };
    const name = value('shop-name').trim();
    const nextRaw = value('shop-next').trim();
    const next = Number(nextRaw);
          const taxRaw = value('shop-tax').trim();
      const tax = taxRaw === '' ? 0 : Number(taxRaw);
      const upiRaw = value('shop-upi').trim();
      if (!name) {
      toast(t('shop.errName'), 'error');
      const el = document.getElementById('shop-name');
      if (el) el.focus();
      return;
    }
    if (!Number.isInteger(next) || next < 1) {
      toast(t('shop.errNext'), 'error');
      const el = document.getElementById('shop-next');
      if (el) el.focus();
      return;
    }
          if (!Number.isFinite(tax) || tax < 0 || tax > 100) {
        toast(t('shop.errTax'), 'error');
        const el = document.getElementById('shop-tax');
        if (el) el.focus();
        return;
      }
      if (upiRaw && !isValidUpiId(upiRaw)) {
        toast(t('shop.errUpi'), 'error');
        const el = document.getElementById('shop-upi');
        if (el) el.focus();
        return;
      }
      const prefix = value('shop-prefix').trim().slice(0, 16);
    const updated = {
      ...data.shop,
      name: name.slice(0, 80),
      ownerName: value('shop-owner').trim().slice(0, 80),
      phone: value('shop-phone').trim().slice(0, 30),
      address: value('shop-address').trim().slice(0, 300),
              gstin: value('shop-gstin').trim().toUpperCase().slice(0, 15),
        upi: upiRaw.slice(0, 60),
        logo: shopLogoDraft || '',
      billPrefix: prefix,
      nextBillNumber: next,
      taxRate: round2(clamp(tax, 0, 100)),
      currency: 'INR',
    };
    const previous = data;
    data = { ...data, shop: updated };
    if (!saveData(data, mode)) {
      data = previous;
      toast(t('shop.saveError'), 'error');
      return;
    }
    shopLogoDraft = updated.logo;
    shopFormDraft = null;
    toast(t('shop.saved'));
    renderApp();
    window.scrollTo(0, 0);
  });
}

/* -------------------------------- Settings ------------------------------- */

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function settingRow(iconName, tone, title, desc, actionHtml) {
  return `<div class="setting-row">
    <span class="setting-icon tone-${tone}">${icon(iconName)}</span>
    <div class="setting-text"><h3>${esc(title)}</h3><p>${esc(desc)}</p></div>
    <div class="setting-action">${actionHtml}</div>
  </div>`;
}

function settingsViewHtml() {
  const isDemo = mode === 'demo';
  const hi = isHi();
  const shopReady = Boolean(data.shop.name);
  const approxBytes = new Blob([JSON.stringify(data)]).size;
  const sizeLabel = formatBytes(approxBytes);

  const demoAction = isDemo
    ? `<div class="action-stack">
        <button type="button" class="btn btn-secondary btn-sm" data-action="load-demo">${icon('refresh')} ${esc(t('settings.reloadDemo'))}</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="exit-demo">${esc(t('settings.exitDemo'))}</button>
      </div>`
    : `<button type="button" class="btn btn-secondary btn-sm" data-action="load-demo">${icon('sparkles')} ${esc(t('settings.demoBtn'))}</button>`;

  return `<div class="settings-page">
    ${pageHead(t('settings.title'), t('settings.subtitle'))}
    <div class="settings-layout">
      <section class="panel form-section">
        <div class="section-head">
          <div><h2>${esc(t('settings.language'))}</h2><p>${esc(t('settings.languageHint'))}</p></div>
          <span class="panel-icon">${icon('globe')}</span>
        </div>
        <div class="segmented" role="group" aria-label="${esc(t('settings.language'))}">
          <button type="button" class="seg-btn${!hi ? ' active' : ''}" data-action="set-lang" data-lang="en" aria-pressed="${!hi}">English</button>
          <button type="button" class="seg-btn${hi ? ' active' : ''}" data-action="set-lang" data-lang="hi" aria-pressed="${hi}">हिंदी</button>
        </div>
      </section>

      <section class="panel form-section">
        <div class="section-head">
          <div><h2>${esc(t('settings.dataTitle'))}</h2><p>${esc(t('settings.dataText'))}</p></div>
          <span class="panel-icon">${icon('database')}</span>
        </div>
        ${isDemo ? `<div class="demo-note">${icon('sparkles')} <span>${esc(t('settings.demoNote'))}</span></div>` : ''}
        <div class="data-stats">
          <div class="data-stat"><span class="data-stat-icon tone-green">${icon('receipt')}</span><div><strong>${data.bills.length}</strong><span>${esc(t('settings.statBills'))}</span></div></div>
          <div class="data-stat"><span class="data-stat-icon tone-blue">${icon('store')}</span><div><strong>${esc(shopReady ? t('settings.statShopSet') : t('settings.statShopEmpty'))}</strong><span>${esc(t('settings.statShop'))}</span></div></div>
          <div class="data-stat"><span class="data-stat-icon tone-amber">${icon('database')}</span><div><strong>${esc(sizeLabel)}</strong><span>${esc(t('settings.statSize'))}</span></div></div>
        </div>
        <div class="setting-list">
          ${settingRow('download', 'green', t('settings.backup'), t('settings.backupDesc'), `<button type="button" class="btn btn-secondary btn-sm" data-action="backup-json">${icon('download')} ${esc(t('settings.backupBtn'))}</button>`)}
          ${settingRow('rotate-ccw', 'blue', t('settings.restore'), t('settings.restoreDesc'), `<button type="button" class="btn btn-secondary btn-sm" data-action="restore-json">${icon('rotate-ccw')} ${esc(t('settings.restoreBtn'))}</button>`)}
          ${settingRow('sparkles', 'amber', t('settings.demo'), t('settings.demoDesc'), demoAction)}
          ${settingRow('trash', 'red', t('settings.clear'), t('settings.clearDesc'), `<button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear-data">${icon('trash')} ${esc(t('settings.clearBtn'))}</button>`)}
        </div>
        <input id="restore-file" type="file" accept="application/json,.json" hidden>
      </section>

      <section class="panel about-card">
        <span class="about-icon">${icon('shield')}</span>
        <div><h2>${esc(t('settings.aboutTitle'))}</h2><p>${esc(t('settings.aboutText'))}</p></div>
        <span class="version-pill">${esc(t('settings.version'))}</span>
      </section>
    </div>
  </div>`;
}

function bindSettingsView() {
  const restoreInput = document.getElementById('restore-file');
  if (restoreInput) {
    restoreInput.addEventListener('change', async () => {
      const file = restoreInput.files && restoreInput.files[0];
      restoreInput.value = '';
      await handleRestoreFile(file);
    });
  }
}

function downloadBackup() {
  try {
    const backup = makeBackup(data, getLanguage());
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const filename = `billbook-${mode === 'demo' ? 'demo-' : ''}backup-${todayISO()}.json`;
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(t('settings.backupDone'));
  } catch (err) {
    console.error('BillBook backup failed', err);
    toast(t('toast.deleteError'), 'error');
  }
}

async function handleRestoreFile(file) {
  if (!file) return;
  let parsed = null;
  try {
    const text = await file.text();
    parsed = parseBackup(text);
  } catch (err) {
    parsed = null;
  }
  if (!parsed) {
    toast(t('settings.restoreInvalid'), 'error');
    return;
  }
  const modeText = t(mode === 'demo' ? 'settings.restoreModeDemo' : 'settings.restoreModeReal');
  const ok = await showDialog({
    title: t('settings.restoreTitle'),
    message: t('settings.restoreText', { mode: modeText }),
    iconName: 'rotate-ccw',
    tone: 'warning',
    buttons: [
      { label: t('common.cancel'), value: false, variant: 'btn-secondary', autofocus: true },
      { label: t('settings.restoreConfirm'), value: true, variant: 'btn-primary' },
    ],
  });
  if (!ok) return;
  const previous = data;
  data = parsed.data;
  if (!saveData(data, mode)) {
    data = previous;
    toast(t('settings.restoreError'), 'error');
    return;
  }
  setLanguage(parsed.lang);
  savePrefs({ lang: parsed.lang });
  formDraft = null;
  billFilter = { query: '', preset: 'all', from: '', to: '' };
  shopLogoDraft = '';
  toast(t('settings.restoreDone'));
  navigate('#/dashboard');
}

async function handleClearData() {
  const modeText = t(mode === 'demo' ? 'settings.restoreModeDemo' : 'settings.restoreModeReal');
  const ok = await showDialog({
    title: t('settings.clearTitle', { mode: modeText }),
    message: t('settings.clearText', { mode: modeText }),
    iconName: 'trash',
    tone: 'danger',
    buttons: [
      { label: t('common.cancel'), value: false, variant: 'btn-secondary', autofocus: true },
      { label: t('settings.clearConfirm'), value: true, variant: 'btn-danger' },
    ],
  });
  if (!ok) return;
  const previous = data;
  data = emptyData();
  if (!saveData(data, mode)) {
    data = previous;
    toast(t('toast.deleteError'), 'error');
    return;
  }
  formDraft = null;
  billFilter = { query: '', preset: 'all', from: '', to: '' };
  shopLogoDraft = '';
  toast(t('settings.cleared'));
  navigate('#/dashboard');
}

/* ----------------------------- Demo mode -------------------------------- */

function loadDemo() {
  const demo = buildDemoData();
  if (!saveData(demo, 'demo')) {
    toast(t('form.storageFull'), 'error');
    return;
  }
  mode = 'demo';
  setMode('demo');
  data = demo;
  formDraft = null;
  billFilter = { query: '', preset: 'all', from: '', to: '' };
  shopLogoDraft = '';
  navigate('#/dashboard');
  toast(t('demo.loaded'), 'success');
}

function exitDemo() {
  mode = 'real';
  setMode('real');
  data = loadData('real');
  formDraft = null;
  billFilter = { query: '', preset: 'all', from: '', to: '' };
  shopLogoDraft = '';
  navigate('#/dashboard');
  toast(t('demo.exited'), 'info');
}

/* --------------------------- Global interactions -------------------------- */

function onGlobalClick(e) {
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  switch (action) {
    case 'load-demo':
      loadDemo();
      break;
    case 'exit-demo':
      exitDemo();
      break;
    case 'clear-filters':
      clearBillFilters();
      break;
    case 'set-lang':
      handleLanguageChange(target.dataset.lang === 'hi' ? 'hi' : 'en');
      break;
    case 'add-item':
      addFormItem();
      break;
    case 'remove-item':
      removeFormItem(Number(target.dataset.index));
      break;
    case 'remove-logo':
      shopLogoDraft = '';
      updateLogoPreview();
      break;
    case 'print-bill':
      window.print();
      break;
    case 'download-pdf':
      handleDownloadPdf();
      break;
    case 'delete-bill':
      handleDeleteBill();
      break;
          case 'backup-json':
        downloadBackup();
        break;
      case 'export-csv':
        exportBillsCsv();
        break;
    case 'restore-json': {
      const input = document.getElementById('restore-file');
      if (input) input.click();
      break;
    }
    case 'clear-data':
      handleClearData();
      break;
    default:
      break;
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('BillBook: service worker did not start.', err);
    });
  });
}

function init() {
  mode = getMode();
  data = loadData(mode);
  setLanguage(getPrefs().lang);
  route = parseRoute();

  document.addEventListener('click', onGlobalClick);
  window.addEventListener('hashchange', onRouteChange);

  document.querySelectorAll('#lang-toggle-desktop, #lang-toggle-mobile').forEach((btn) => {
    btn.addEventListener('click', toggleLanguage);
  });
  document.querySelectorAll('[data-install-btn]').forEach((btn) => {
    btn.addEventListener('click', handleInstall);
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    updateInstallButtons();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    updateInstallButtons();
    toast(t('install.done'), 'success');
  });
  window.matchMedia('(display-mode: standalone)').addEventListener?.('change', updateInstallButtons);
  window.addEventListener('storage', (e) => {
    if (e.key && e.key.startsWith('billbook:') && route.name !== 'billForm') {
      mode = getMode();
      data = loadData(mode);
      renderApp();
    }
  });

  renderApp();
  registerServiceWorker();

  // Ask the browser to keep BillBook data even when storage gets low.
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }
}

init();
