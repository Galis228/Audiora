'use strict';
/* Shared helpers (loaded first). */

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cssUrl = (u) => `url("${String(u).replace(/["\\\n]/g, (c) => encodeURIComponent(c))}")`;
const debounce = (fn, ms) => { let tm; return (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const ICON = {
  play: '<svg viewBox="0 0 24 24" class="fill"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" class="fill"><rect x="5.5" y="4" width="4.5" height="16" rx="1.2"/><rect x="14" y="4" width="4.5" height="16" rx="1.2"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
  headphones: '<svg viewBox="0 0 24 24"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="13" width="5" height="8" rx="2"/><rect x="16.5" y="13" width="5" height="8" rx="2"/></svg>',
  podcast: '<svg viewBox="0 0 24 24"><circle cx="12" cy="11" r="2"/><path d="M16.2 15.2a6 6 0 1 0-8.4 0"/><path d="M19.1 18.1a10 10 0 1 0-14.2 0"/><path d="M12 13v8"/></svg>',
  yt: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" class="fillp"/></svg>',
  text: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 10h16M4 14h10M4 18h12"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
};

/* ---------- time formatting ---------- */

function fmt(sec, forceHours = false) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const ss = String(s).padStart(2, '0');
  return h || forceHours ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
function fmtLong(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  if (h && m) return t('{h} ч {m} мин', { h, m });
  if (h) return t('{h} ч', { h });
  return t('{m} мин', { m: Math.max(m, sec > 0 ? 1 : 0) });
}
const fmtSpeed = (r) => (Number.isInteger(Math.round(r * 100) / 10) ? r.toFixed(1) : String(+r.toFixed(2))).replace('.', decimalSep()) + '×';
const decimalSep = () => (LANG === 'en' ? '.' : ',');
const clock = (d) => d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
const dateStr = (d, opts = { day: 'numeric', month: 'long' }) => d.toLocaleDateString(LOCALE, opts);
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ---------- covers ---------- */

function hue(str) {
  let h = 0;
  for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}
function paintCover(el, b) {
  if (!el) return;
  if (b && b.cover) {
    el.style.backgroundImage = cssUrl(b.cover);
    el.classList.remove('gen');
    el.textContent = '';
  } else {
    const title = (b && b.title) || '?';
    const h = hue(title);
    el.style.backgroundImage = `linear-gradient(140deg, hsl(${h} 45% 34%), hsl(${(h + 50) % 360} 50% 18%))`;
    el.classList.add('gen');
    el.textContent = title.split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  }
}
// 2×2 collage of covers (series and shelves)
function paintCollage(el, books) {
  el.innerHTML = '';
  el.classList.add('collage');
  const list = books.slice(0, 4);
  if (list.length === 1) list.push(list[0], list[0], list[0]);
  if (list.length === 2) list.push(list[1], list[0]);
  if (list.length === 3) list.push(list[0]);
  for (const b of list) {
    const c = document.createElement('div');
    c.className = 'cover';
    paintCover(c, b);
    el.appendChild(c);
  }
}

/* ---------- toast & notifications ---------- */

let toastTimer;
function toast(msg, action) {
  const el = $('#toast');
  el.classList.remove('celebrate');
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (!el.hidden) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
  if (action) {
    const b = document.createElement('button');
    b.className = 'btn sm primary';
    b.textContent = action.label;
    b.onclick = () => { el.hidden = true; action.run(); };
    el.appendChild(b);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), action ? 8000 : 2800);
}

function notify(title, body) {
  if (!lib?.settings?.notifications) return;
  try { new Notification(title, { body, silent: true }); } catch { /* not available */ }
}

function setRangeFill(r) {
  const p = ((r.value - r.min) / (r.max - r.min)) * 100;
  r.style.setProperty('--p', p + '%');
}

/* ---------- modal helpers ---------- */

function openModal(id) {
  const m = $('#' + id);
  m.hidden = false;
  const first = m.querySelector('[autofocus], input:not([type=checkbox]):not([type=range]), textarea');
  if (first) setTimeout(() => first.focus(), 30);
}
function closeModal(id) {
  const m = $('#' + id);
  if (m.hidden) return;
  m.hidden = true;
  m.dispatchEvent(new Event('modal-close'));
}
// In-app confirmation in the app's own look (instead of a system message box).
// Resolves true for the main button; Esc, the backdrop or "Cancel" give false.
function askConfirm(message, detail, yes, no, { danger = false } = {}) {
  const m = $('#confirmDialog');
  $('#cfTitle').textContent = message;
  $('#cfText').textContent = detail || '';
  $('#cfText').hidden = !detail;
  const y = $('#cfYes'), n = $('#cfNo');
  y.textContent = yes || 'OK';
  n.textContent = no || t('Отмена');
  y.classList.toggle('danger', danger);
  y.classList.toggle('primary', !danger);
  return new Promise((resolve) => {
    let answer = false;
    const done = (v) => { answer = v; closeModal('confirmDialog'); };
    y.onclick = () => done(true);
    n.onclick = () => done(false);
    m.onclick = (e) => { if (e.target === m) done(false); };
    m.addEventListener('modal-close', () => resolve(answer), { once: true });
    openModal('confirmDialog');
    setTimeout(() => y.focus(), 30);
  });
}
const anyModalOpen = () => $$('.modal').some((m) => !m.hidden);
