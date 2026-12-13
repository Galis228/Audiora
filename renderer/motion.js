'use strict';
/* Motion: a handful of small, purposeful animations. Everything here is skipped when
   the user turns animations off or Windows asks for reduced motion. */

const reduceMotionMq = matchMedia('(prefers-reduced-motion: reduce)');
const motionOK = () => S('animations') !== false && !reduceMotionMq.matches;

/* ---------- sliding underline under the main navigation ---------- */
function moveNavInk(instant) {
  const nav = $('#nav');
  let ink = $('#navInk');
  if (!ink) { ink = document.createElement('span'); ink.id = 'navInk'; nav.appendChild(ink); nav.classList.add('has-ink'); }
  const a = nav.querySelector('button.active:not([hidden])');
  if (!a) { ink.style.opacity = '0'; return; }
  if (instant || !motionOK()) ink.style.transition = 'none';
  ink.style.opacity = '1';
  ink.style.width = a.offsetWidth - 24 + 'px';
  ink.style.transform = `translateX(${a.offsetLeft + 12}px)`;
  if (instant || !motionOK()) { void ink.offsetWidth; ink.style.transition = ''; }
}

/* ---------- section entrance: cards rise in a short wave ---------- */
let enterTimer = 0;
function playViewEnter(v) {
  if (!motionOK()) return;
  const el = $(`.view[data-view="${v}"]`);
  if (!el) return;
  $$('.view.enter').forEach((x) => x.classList.remove('enter'));
  void el.offsetWidth;
  el.querySelectorAll(':is(.card, .row, .mood, .stat, .panel, .ach, .cont-card, .wish-item, #wishList > li)').forEach((c, i) => c.style.setProperty('--i', Math.min(i, 18)));
  el.classList.add('enter');
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => el.classList.remove('enter'), 1100);
}

/* ---------- a tiny burst of sparks for rare happy moments ---------- */
function burst(anchor, n = 16) {
  if (!motionOK()) return;
  const r = anchor?.getBoundingClientRect?.() || { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#f0a63c';
  const colors = [accent, accent, '#fff3d6', '#ffd27a'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.className = 'spark';
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    s.style.background = colors[i % colors.length];
    document.body.appendChild(s);
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 40 + Math.random() * 50;
    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 20;
    s.animate([
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.9)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${dx * 1.15}px), calc(-50% + ${dy + 34}px)) scale(0.2)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => s.remove();
  }
}
function celebrate(msg, anchor) {
  toast(msg);
  const el = $('#toast');
  el.classList.add('celebrate');
  burst(anchor || el);
}

/* ---------- small acknowledgements ---------- */
function tapAnim(el, cls = 'tap') {
  if (!el || !motionOK()) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

function initMotion() {
  // wrap view switching and book opening without touching their logic
  const origSetView = setView;
  setView = function (v) {
    const before = view;
    origSetView.apply(this, arguments);
    moveNavInk();
    if (view !== before || !$(`.view[data-view="${view}"]`).dataset.seen) { $(`.view[data-view="${view}"]`).dataset.seen = '1'; playViewEnter(view); }
  };
  const origOpenBook = openBook;
  openBook = function (b) {
    const changed = b !== book;
    const r = origOpenBook.apply(this, arguments);
    if (changed) tapAnim($('#pCover'), 'swap');
    return r;
  };
  let bmCount = -1, bmBook = null;
  const origRenderBookmarks = renderBookmarks;
  renderBookmarks = function () {
    origRenderBookmarks.apply(this, arguments);
    const n = book?.bookmarks.length ?? 0;
    if (book === bmBook && n > bmCount) {
      tapAnim($('#player [data-tool="bookmark"] svg'), 'drop');
      const newest = book.bookmarks.reduce((m, x, i) => ((x.created || 0) > (book.bookmarks[m].created || 0) ? i : m), 0);
      tapAnim($$('#bookmarkList > li')[newest], 'flash');
    }
    bmBook = book; bmCount = n;
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.play-btn, .tools button, .icon-btn, .btn.primary');
    if (b) tapAnim(b);
  });
  addEventListener('resize', () => moveNavInk(true));
  new MutationObserver(() => moveNavInk(true)).observe($('#nav'), { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  document.fonts?.ready.then(() => moveNavInk(true));
  moveNavInk(true);
}
