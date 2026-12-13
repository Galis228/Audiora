'use strict';
/* Settings window (generated from SETTINGS in settings-schema.js), appearance, update banner, tray strings. */

Object.assign(ICON, {
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  palette: '<svg viewBox="0 0 24 24"><path d="M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1.5 3.3A1.6 1.6 0 0 1 12 22z"/><circle cx="7.5" cy="10.5" r="1.2"/><circle cx="12" cy="7" r="1.2"/><circle cx="16.5" cy="10.5" r="1.2"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  pauseO: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M10 9v6M14 9v6"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5a14.5 14.5 0 0 1 0 19M12 2.5a14.5 14.5 0 0 0 0 19"/></svg>',
  keyboard: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  reset: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
});
const SECTION_ICON = { gear: 'gear', palette: 'palette', play: 'play', sound: 'sound', moon: 'moon', pause: 'pauseO', book: 'book', chart: 'chart', text: 'text', globe: 'globe', keyboard: 'keyboard' };

let setSection = 'general';
let setQuery = '';
let capturingKey = null;   // action id while waiting for a new shortcut
let outputDevices = [];

/* ================= appearance ================= */

const systemDark = matchMedia('(prefers-color-scheme: dark)');
systemDark.addEventListener('change', () => { if (S('theme') === 'system') applyAppearance(); });

function resolvedTheme() {
  const th = S('theme');
  return th === 'system' ? (systemDark.matches ? 'dark' : 'light') : th;
}
function accentColor() {
  return S('accent') === 'custom' ? (S('accentCustom') || ACCENTS.amber) : (ACCENTS[S('accent')] || ACCENTS.amber);
}
function applyAppearance() {
  const body = document.body;
  const st = document.body.style;
  body.dataset.theme = resolvedTheme();
  body.dataset.density = S('density');
  body.dataset.cover = S('coverShape');
  body.classList.toggle('no-anim', !S('animations'));
  body.classList.toggle('no-badges', !S('showBadges'));
  body.classList.toggle('no-card-progress', !S('showCardProgress'));
  body.classList.toggle('no-author', !S('showAuthor'));
  st.setProperty('--accent', accentColor());
  const font = S('font') === 'custom' ? `"${String(S('fontCustom') || '').replace(/["\\;{}]/g, '')}", ${FONTS.system}` : (FONTS[S('font')] || FONTS.system);
  st.setProperty('--font', font);
  st.setProperty('--fs', S('fontSize') + 'px');
  st.setProperty('--radius', S('radius') + 'px');
  st.setProperty('--card', S('cardSize') + 'px');
  st.setProperty('--player-bg', S('playerBg') / 100);
  for (const [k, v] of [['customBg', '--bg'], ['customSurface', '--surface'], ['customText', '--text']]) {
    if (S(k)) st.setProperty(v, S(k)); else st.removeProperty(v);
  }
  api.setZoom(clamp(S('zoom'), 70, 160) / 100);
  const tabs = S('navTabs');
  $$('#nav [data-view]').forEach((b) => { if (b.dataset.view !== 'library') b.hidden = tabs[b.dataset.view] === false; });
  if (typeof view !== 'undefined' && view !== 'library' && tabs[view] === false && $('#nav')) setView('library');
  sendState?.(true);
  paintTitleBar();
}

// The window's own buttons (minimize / maximize / close) sit over the top bar:
// give them the theme's background, its muted text colour and the bar's height.
function paintTitleBar() {
  const cs = getComputedStyle(document.body);
  const ctx = document.createElement('canvas').getContext('2d');
  const hex = (v) => { ctx.fillStyle = '#000'; ctx.fillStyle = v.trim() || '#000'; return ctx.fillStyle; };
  const zoom = clamp(S('zoom'), 70, 160) / 100;
  api.setTitleBar({ color: hex(cs.getPropertyValue('--bg')), symbol: hex(cs.getPropertyValue('--muted')), height: (parseFloat(cs.getPropertyValue('--top-h')) || 56) * zoom });
}

/* ================= side effects of changes ================= */

const SOUND_KEYS = new Set(['spatial', 'spatialAmount', 'eqPreset', 'eqBands', 'voiceBoost', 'voiceBoostAmount', 'normalize', 'mono', 'balance']);
const LOOK_KEYS = new Set(['theme', 'accent', 'accentCustom', 'customBg', 'customSurface', 'customText', 'font', 'fontCustom', 'fontSize', 'zoom', 'radius', 'density', 'cardSize', 'coverShape', 'showBadges', 'showCardProgress', 'showAuthor', 'animations', 'navTabs', 'playerBg']);
const SHELL_KEYS = new Set(['closeToTray', 'pauseOnLock', 'pauseOnCall', 'startMini']);
const LIB_KEYS = new Set(['sort', 'hideFinished', 'defaultView', 'showHero', 'showBadges', 'showCardProgress', 'showAuthor', 'coverShape', 'finishedAt']);
const UI_KEYS = new Set(['seekMode', 'timeRight', 'leftWithSpeed', 'endClock', 'forecast', 'chapterMarks']);

function shellSettings() {
  return { closeToTray: S('closeToTray'), pauseOnLock: S('pauseOnLock'), pauseOnCall: S('pauseOnCall'), startMini: S('startMini') };
}

function onSettingChanged(k, v) {
  if (k === 'lang') {
    persist(true);
    api.reload();
    return;
  }
  if (LOOK_KEYS.has(k)) applyAppearance();
  if (SHELL_KEYS.has(k)) api.shellSettings(shellSettings());
  if (SOUND_KEYS.has(k)) FX.apply();
  if (k === 'maxVolume') applyVolume();
  if (k === 'device') { FX.setSink(v); if (Ambient.ctx?.setSinkId) Ambient.ctx.setSinkId(v || '').catch(() => {}); }
  if (k === 'ambient' || k === 'ambientVolume' || k === 'ambientWithBook') { Ambient.sync(); renderAmbient(); }
  if (['playerTools', 'sideTabs', 'barTime', 'barSpeed'].includes(k)) applyToolVisibility();
  if (k === 'back' || k === 'fwd') renderSkipLabels();
  if (k === 'watch' || k === 'watchFolders') syncWatchers();
  if (LIB_KEYS.has(k)) {
    if (k === 'sort' && $('#sort')) $('#sort').value = v;
    if (k === 'hideFinished' && $('#hideDone')) $('#hideDone').checked = v;
    if (view === 'library') renderLibrary();
  }
  if (UI_KEYS.has(k) && book) updateUI(true);
  if (k === 'visualizer') { stopVisualizer(); startVisualizer(); }
  if (k === 'accentFromCover' && book) applyCoverColor(book);
  if (k === 'pauseOnVoice' || k === 'voiceSensitivity') updateVoiceWatch();
  if (k === 'ytVideo' && book?.kind === 'yt') api.yt.cmd('video', v);
  if (k === 'ytLowData') api.yt.cmd('lowData', v);
  if ((k === 'goal' || k === 'weekMonday') && view === 'stats') renderStats();
  if (k === 'bedDim') $('#bedOverlay')?.style.setProperty('--dim', v / 100);
  if (k === 'ttsPitch' || k.startsWith('ttsVoice_') || k === 'ttsParaPause' || k === 'ttsTitles') { if (book?.kind === 'text' && !engine.paused) engine.restartSpeech?.(); }
}

/* ================= tray / taskbar strings ================= */

function shellStrings() {
  return {
    pause: t('Пауза'), play: t('Воспроизвести'), back: t('Назад'), fwd: t('Вперёд'),
    prevChapter: t('Предыдущая глава'), nextChapter: t('Следующая глава'), recent: t('Недавние книги'),
    miniPlayer: t('Мини-плеер'), show: t('Показать Audiora'), quit: t('Выход'),
  };
}

/* ================= updates ================= */

let updState = { status: 'idle' };
function updateText(s) {
  switch (s.status) {
    case 'checking': return t('Проверяю обновления…');
    case 'downloading': return t('Скачиваю версию {v}… {p}%', { v: s.version || '', p: s.percent || 0 });
    case 'ready': return t('Версия {v} готова к установке', { v: s.version });
    case 'latest': return t('У вас последняя версия');
    case 'error': return t('Не удалось проверить обновления');
    case 'dev': return t('Обновления работают только в установленной версии');
    default: return '';
  }
}
function renderUpdate(s) {
  updState = s || { status: 'idle' };
  const banner = $('#updateBanner');
  if (banner) {
    banner.hidden = updState.status !== 'ready';
    if (updState.status === 'ready') $('#updateText').textContent = t('Доступна новая версия {v}', { v: updState.version });
  }
  const el = $('#updStatus');
  if (el) el.textContent = updateText(updState);
}
api.update.onState(renderUpdate);
$('#updateInstall')?.addEventListener('click', () => { persist(true); api.update.install(); });
$('#updateLater')?.addEventListener('click', () => ($('#updateBanner').hidden = true));

/* ================= settings window ================= */

const isShown = (item) => !item.when || (typeof item.when === 'function' ? item.when({ ...DEFAULTS, ...lib.settings }) : S(item.when));
const sectionItems = (sec) => sec.items.filter((i) => isShown(i));

function initSettingsUI() {
  $('#settingsBtn')?.addEventListener('click', openSettings);
  $('#setClose').addEventListener('click', () => closeModal('settings'));
  $('#settings').addEventListener('mousedown', (e) => { if (e.target.id === 'settings') closeModal('settings'); });
  $('#setSearch').addEventListener('input', debounce(() => { setQuery = $('#setSearch').value.trim().toLowerCase(); renderSettingsNav(); renderSettingsBody(); }, 100));
  $('#setNav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sec]');
    if (!b) return;
    setSection = b.dataset.sec;
    setQuery = '';
    $('#setSearch').value = '';
    renderSettingsNav();
    renderSettingsBody();
  });
  $('#setResetSection').addEventListener('click', resetSection);
  $('#setResetAll').addEventListener('click', resetAll);
  $('#setBody').addEventListener('input', onBodyInput);
  $('#setBody').addEventListener('change', onBodyChange);
  $('#setBody').addEventListener('click', onBodyClick);
  $('#setBody').addEventListener('toggle', (e) => { const id = e.target.dataset?.adv; if (id) { if (e.target.open) advOpen.add(id); else advOpen.delete(id); } }, true);
  if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', () => { if (!$('#settings').hidden) renderSettingsBody(true); });
}

function openSettings(section) {
  if (typeof section === 'string' && SETTINGS.some((s) => s.id === section)) setSection = section;
  setQuery = '';
  $('#setSearch').value = '';
  renderSettingsNav();
  renderSettingsBody();
  openModal('settings');
  $('#setSearch').focus();
}

function renderSettingsNav() {
  $('#setNav').innerHTML = SETTINGS.map((s) => `<button data-sec="${s.id}" class="${!setQuery && s.id === setSection ? 'active' : ''}">${ICON[SECTION_ICON[s.icon]] || ''}<span>${esc(t(s.title))}</span></button>`).join('');
}

function matchesQuery(item) {
  if (!setQuery) return true;
  const hay = [item.label, item.desc, ...(Array.isArray(item.options) ? item.options.map((o) => String(o[1])) : [])].filter(Boolean).map((x) => t(String(x)).toLowerCase()).join(' ');
  return hay.includes(setQuery);
}

function renderSettingsBody(keepScroll) {
  const body = $('#setBody');
  const scroll = body.scrollTop;
  let html = '';
  if (setQuery) {
    for (const sec of SETTINGS) {
      const items = sectionItems(sec).filter(matchesQuery);
      if (items.length) html += `<section class="set-card"><h3 class="set-card-h">${esc(t(sec.title))}</h3>${items.map(rowHtml).join('')}</section>`;
    }
    if (html) html = '<div style="height:14px"></div>' + html;
    if (!html) html = `<div class="set-empty">${esc(t('Ничего не найдено'))}</div>`;
    $('#setTitle').textContent = t('Поиск');
    $('#setResetSection').hidden = true;
  } else {
    const sec = SETTINGS.find((s) => s.id === setSection) || SETTINGS[0];
    html = sectionHtml(sec);
    $('#setTitle').textContent = t(sec.title);
    $('#setResetSection').hidden = false;
  }
  body.innerHTML = html;
  body.querySelectorAll('input[type=range]').forEach(setRangeFill);
  if (keepScroll) body.scrollTop = scroll; else body.scrollTop = 0;
  if (body.querySelector('[data-device]')) refreshDeviceSelect();
}

/* a section = an intro line, then cards of related settings; rarely used groups fold away */
const advOpen = new Set();
function sectionHtml(sec) {
  const items = sectionItems(sec);
  const groups = [];
  for (const it of items) {
    const g = it.group || '';
    let cur = groups.find((x) => x.name === g);
    if (!cur) groups.push((cur = { name: g, adv: !!it.adv, items: [] }));
    cur.items.push(it);
  }
  const card = (g) => `<section class="set-card">${g.name ? `<h3 class="set-card-h">${esc(t(g.name))}</h3>` : ''}${g.items.map(rowHtml).join('')}</section>`;
  const main = groups.filter((g) => !g.adv), adv = groups.filter((g) => g.adv);
  return (sec.desc ? `<p class="set-intro">${esc(t(sec.desc))}</p>` : '')
    + main.map(card).join('')
    + (adv.length ? `<details class="set-adv" data-adv="${sec.id}" ${advOpen.has(sec.id) ? 'open' : ''}><summary><span>${esc(t('Дополнительно'))}</span><small>${esc(adv.map((g) => t(g.name)).join(', '))}</small></summary>${adv.map(card).join('')}</details>` : '');
}

const THEME_SWATCH = {
  dark: ['#15141d', '#1e1d29', '#ece6da'], black: ['#000000', '#141414', '#eeeeee'],
  light: ['#f1f0f5', '#ffffff', '#1d1b26'], sepia: ['#ece0c8', '#f6ecd8', '#3b2f22'],
};
function themePicker(item, v) {
  const mini = (k) => {
    const [bg, sf, tx] = THEME_SWATCH[k];
    return `<span class="tp-mini" style="--tb:${bg};--ts:${sf};--tt:${tx}"><i></i><i></i><i></i><b></b></span>`;
  };
  return `<div class="theme-pick" role="radiogroup">${item.options.map(([k, l]) => `<button class="tp ${k === v ? 'on' : ''}" data-set="theme" data-val="${k}" role="radio" aria-checked="${k === v}">
    ${k === 'system' ? `<span class="tp-split">${mini('light')}${mini('dark')}</span>` : mini(k)}<span class="tp-l">${esc(t(l))}</span></button>`).join('')}</div>`;
}
function accentPicker(item, v) {
  return `<div class="swatches" role="radiogroup">${item.options.map(([k, l]) => k === 'custom'
    ? `<label class="sw custom ${v === 'custom' ? 'on' : ''}" title="${esc(t(l))}"><input type="color" data-accent-custom value="${esc(S('accentCustom') || '#f0a63c')}"></label>`
    : `<button class="sw ${k === v ? 'on' : ''}" style="--sw:${ACCENTS[k]}" data-set="accent" data-val="${k}" title="${esc(t(l))}" role="radio" aria-checked="${k === v}"></button>`).join('')}</div>`;
}

function fmtVal(item, v) {
  if (item.unit === '×') return (+v).toFixed(2).replace(/0$/, '').replace('.', decimalSep()) + '×';
  if (item.unit === '%') return Math.round(v) + '%';
  if (item.key === 'balance') return v === 0 ? t('Центр') : v < 0 ? t('Л {n}', { n: -v }) : t('П {n}', { n: v });
  const num = Number.isInteger(+v) ? String(v) : String(+(+v).toFixed(2)).replace('.', decimalSep());
  return item.unit ? `${num} ${t(item.unit)}` : num;
}

function rowHtml(item) {
  const k = item.key;
  const v = S(k);
  const label = `<div class="set-label"><div>${esc(t(item.label))}</div>${item.desc ? `<small>${esc(t(item.desc))}</small>` : ''}</div>`;
  const row = (ctrl, cls = '') => `<div class="set-row ${cls}" data-key="${k}">${label}<div class="set-ctrl">${ctrl}</div></div>`;
  switch (item.type) {
    case 'bool':
      return row(`<label class="switch"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}><span></span></label>`);
    case 'select':
      if (k === 'theme') return row(themePicker(item, v), 'block');
      if (k === 'accent') return row(accentPicker(item, v), 'wide');
      return row(`<select data-k="${k}">${item.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(t(String(ol)))}</option>`).join('')}</select>`);
    case 'range':
      return row(`<input type="range" data-k="${k}" min="${item.min}" max="${item.max}" step="${item.step}" value="${v}"><output data-out="${k}">${esc(fmtVal(item, v))}</output>`, 'range-row');
    case 'color':
      return row(`<input type="color" data-k="${k}" value="${esc(v || (k === 'customBg' ? '#16171b' : k === 'customText' ? '#e8e8ea' : k === 'customSurface' ? '#202227' : '#f0a63c'))}">${item.allowEmpty ? `<button class="btn sm ghost" data-clear="${k}" ${v ? '' : 'disabled'}>${esc(t('По теме'))}</button>` : ''}`);
    case 'text':
      return row(`<input type="text" data-k="${k}" value="${esc(v)}" placeholder="${esc(item.placeholder ? t(item.placeholder) : '')}" spellcheck="false">`);
    case 'time':
      return row(`<input type="time" data-k="${k}" value="${esc(v)}">`);
    case 'folder':
      return row(`<span class="path" title="${esc(v)}">&lrm;${esc(v || '—')}&lrm;</span><button class="btn sm" data-folder="${k}">${esc(t('Изменить…'))}</button>`, 'wide');
    case 'folders': {
      const list = v || [];
      return row(`<div class="set-list">${list.map((p, i) => `<div class="set-li"><span class="path" title="${esc(p)}">&lrm;${esc(p)}&lrm;</span><button class="icon-btn" data-del-folder="${i}" title="${esc(t('Убрать'))}">${ICON.x}</button></div>`).join('') || `<div class="muted">${esc(t('Папки ещё не добавлены'))}</div>`}<button class="btn sm" data-add-folder="${k}">${ICON.folder}${esc(t('Добавить папку…'))}</button></div>`, 'block');
    }
    case 'list': {
      const ents = Object.entries(v || {});
      return row(`<div class="set-list">${ents.map(([name, rate]) => `<div class="set-li"><span>${esc(name)}</span><b>${esc(fmtSpeed(rate))}</b><button class="icon-btn" data-del-narr="${esc(name)}" title="${esc(t('Убрать'))}">${ICON.x}</button></div>`).join('') || `<div class="muted">${esc(t('Пока пусто'))}</div>`}</div>`, 'block');
    }
    case 'toggles':
      return row(`<div class="chips">${item.options.map(([ok, ol]) => `<label class="chip-check"><input type="checkbox" data-tog="${k}" value="${ok}" ${v?.[ok] !== false ? 'checked' : ''}><span>${esc(t(ol))}</span></label>`).join('')}</div>`, 'block');
    case 'action':
      return actionRow(item, label);
    case 'voices':
      return row(`<select data-k="${k}">${voiceOptions(item.lang, v)}</select><button class="btn sm ghost" data-test-voice="${k}" title="${esc(t('Прослушать'))}">${ICON.play}</button>`);
    case 'device':
      return row(`<select data-k="${k}" data-device><option value="">${esc(t('Как в системе'))}</option></select>`);
    case 'eq': {
      const bands = v || [0, 0, 0, 0, 0];
      const names = ['80 Hz', '300 Hz', '1 kHz', '3 kHz', '9 kHz'];
      return row(`<div class="eq">${bands.map((g, i) => `<label><output data-eq-out="${i}">${g > 0 ? '+' : ''}${g}</output><input type="range" data-eq="${i}" min="-12" max="12" step="1" value="${g}" orient="vertical"><span>${names[i]}</span></label>`).join('')}</div>`, 'block');
    }
    case 'keys': {
      const map = v || {};
      return row(`<div class="keys">${KEY_ACTIONS.map(([a, l]) => `<div class="key-row"><span>${esc(t(l))}</span><button class="kbd ${capturingKey === a ? 'capturing' : ''}" data-key-act="${a}">${capturingKey === a ? esc(t('Нажмите клавиши…')) : esc(keyLabel(map[a]))}</button></div>`).join('')}</div><button class="btn sm ghost" data-keys-reset>${ICON.reset}${esc(t('Вернуть стандартные'))}</button>`, 'block');
    }
    default: return '';
  }
}

function actionRow(item, label) {
  let ctrl = '';
  if (item.action === 'checkUpdate') ctrl = `<span id="updStatus" class="muted">${esc(updateText(updState))}</span><button class="btn sm" data-act="checkUpdate">${esc(t('Проверить'))}</button>`;
  if (item.action === 'exportImport') ctrl = `<button class="btn sm" data-act="exportSettings">${esc(t('Экспорт…'))}</button><button class="btn sm" data-act="importSettings">${esc(t('Импорт…'))}</button>`;
  if (item.action === 'duplicates') ctrl = `<button class="btn sm" data-act="duplicates">${esc(t('Найти'))}</button>`;
  if (item.action === 'resetStats') ctrl = `<button class="btn sm danger" data-act="resetStats">${esc(t('Сбросить…'))}</button>`;
  if (item.action === 'ytAccount') { ctrl = `<span id="ytAccStatus" class="muted"></span><span id="ytAccBtn"></span>`; setTimeout(paintYtAccount); }
  if (item.action === 'ttsHelp') ctrl = `<button class="btn sm" data-act="ttsHelp">${esc(t('Открыть настройки речи Windows'))}</button>`;
  return `<div class="set-row" data-key="${item.key}">${label}<div class="set-ctrl">${ctrl}</div></div>`;
}

function keyLabel(k) {
  if (!k) return t('Нет');
  return k.split('+').map((p) => ({ ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: t('Пробел'), Ctrl: 'Ctrl', Shift: 'Shift', Alt: 'Alt' }[p] || p)).join(' + ');
}

function voiceOptions(lang, cur) {
  const all = 'speechSynthesis' in window ? speechSynthesis.getVoices() : [];
  const list = lang ? all.filter((v) => v.lang.toLowerCase().startsWith(lang)) : all;
  const opts = [`<option value="">${esc(t('Автоматически'))}</option>`];
  for (const v of list) opts.push(`<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${esc(v.name)}${v.localService ? '' : ' ☁'}</option>`);
  if (cur && !list.some((v) => v.voiceURI === cur)) opts.push(`<option value="${esc(cur)}" selected>${esc(cur)} (${esc(t('недоступен'))})</option>`);
  if (lang && !list.length) opts.push(`<option value="" disabled>${esc(t('Голосов для этого языка не установлено'))}</option>`);
  return opts.join('');
}

async function refreshDeviceSelect() {
  const sel = $('#setBody [data-device]');
  if (!sel) return;
  try { outputDevices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications'); } catch { outputDevices = []; }
  const cur = S('device');
  sel.innerHTML = `<option value="">${esc(t('Как в системе'))}</option>` + outputDevices.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === cur ? 'selected' : ''}>${esc(d.label || t('Устройство {n}', { n: i + 1 }))}</option>`).join('');
  if (cur && !outputDevices.some((d) => d.deviceId === cur)) sel.insertAdjacentHTML('beforeend', `<option value="${esc(cur)}" selected>${esc(t('Отключённое устройство'))}</option>`);
}

function parseVal(item, raw) {
  if (item.type === 'range') return +raw;
  if (item.type === 'select' && item.num) return +raw;
  return raw;
}

function onBodyInput(e) {
  const el = e.target;
  if (el.dataset.k && el.type === 'range') {
    const item = SETTINGS_INDEX.get(el.dataset.k);
    setRangeFill(el);
    const out = $(`[data-out="${el.dataset.k}"]`, $('#setBody'));
    if (out) out.textContent = fmtVal(item, +el.value);
    setS(item.key, +el.value);
  }
  if (el.dataset.eq !== undefined) {
    const bands = [...S('eqBands')];
    bands[+el.dataset.eq] = +el.value;
    setRangeFill(el);
    $(`[data-eq-out="${el.dataset.eq}"]`, $('#setBody')).textContent = (el.value > 0 ? '+' : '') + el.value;
    setS('eqBands', bands);
  }
  if (el.dataset.k && el.type === 'color') setS(el.dataset.k, el.value);
  if (el.dataset.accentCustom !== undefined) {
    setS('accentCustom', el.value);
    if (S('accent') !== 'custom') setS('accent', 'custom');
    $$('#setBody .sw').forEach((x) => x.classList.toggle('on', x.classList.contains('custom')));
  }
}

function onBodyChange(e) {
  const el = e.target;
  if (el.dataset.tog) {
    const cur = { ...S(el.dataset.tog), [el.value]: el.checked };
    // at least one side tab has to remain
    if (el.dataset.tog === 'sideTabs' && !Object.values(cur).some(Boolean)) { el.checked = true; toast(t('Нужна хотя бы одна вкладка')); return; }
    setS(el.dataset.tog, cur);
    return;
  }
  const k = el.dataset.k;
  if (!k) return;
  const item = SETTINGS_INDEX.get(k);
  if (el.type === 'range' || el.type === 'color') return; // handled live in input
  if (el.type === 'checkbox') { setS(k, el.checked); refreshWhenRows(); return; }
  if (el.type === 'text') { setS(k, el.value.trim()); return; }
  setS(k, parseVal(item, el.value));
  refreshWhenRows();
}
function refreshWhenRows() { if (!$('#settings').hidden) renderSettingsBody(true); }

async function onBodyClick(e) {
  const t0 = e.target.closest('button');
  if (!t0) return;
  const d = t0.dataset;
  if (d.set) { setS(d.set, d.val); renderSettingsBody(true); return; }
  if (d.clear) { setS(d.clear, ''); renderSettingsBody(true); }
  if (d.folder) {
    const p = await api.pickFolder(t('Выберите папку'), S(d.folder));
    if (p) { setS(d.folder, p); renderSettingsBody(true); }
  }
  if (d.addFolder) {
    const ps = await api.pickFolders(t('Выберите папку с аудиокнигами'));
    if (ps?.length) {
      const list = [...new Set([...(S('watchFolders') || []), ...ps])];
      setS('watchFolders', list);
      renderSettingsBody(true);
      addPaths(ps);
    }
  }
  if (d.delFolder !== undefined) {
    const list = [...S('watchFolders')];
    list.splice(+d.delFolder, 1);
    setS('watchFolders', list);
    renderSettingsBody(true);
  }
  if (d.delNarr !== undefined) {
    const m = { ...S('narratorSpeeds') };
    delete m[d.delNarr];
    setS('narratorSpeeds', m);
    renderSettingsBody(true);
  }
  if (d.testVoice) testVoice(d.testVoice);
  if (d.keyAct) startKeyCapture(d.keyAct);
  if (d.keysReset !== undefined) { setS('keymap', { ...DEFAULTS.keymap }); renderSettingsBody(true); }
  if (d.act) runAction(d.act);
}

function testVoice(k) {
  if (!('speechSynthesis' in window)) return;
  const item = SETTINGS_INDEX.get(k);
  const sample = { uk: 'Добрий вечір! Це приклад голосу для аудіокниги.', ru: 'Добрый вечер! Это пример голоса для аудиокниги.', en: 'Good evening! This is a sample of the audiobook voice.' }[item.lang] || t('Это пример голоса.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(sample);
  const v = speechSynthesis.getVoices().find((x) => x.voiceURI === S(k));
  if (v) { u.voice = v; u.lang = v.lang; } else if (item.lang) u.lang = item.lang;
  u.pitch = S('ttsPitch');
  if (book && !engine.paused) pause();
  speechSynthesis.speak(u);
}

/* ---------- key capture ---------- */

function startKeyCapture(action) {
  capturingKey = action;
  renderSettingsBody(true);
}
document.addEventListener('keydown', (e) => {
  if (!capturingKey) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
  const action = capturingKey;
  capturingKey = null;
  if (e.key === 'Escape') { renderSettingsBody(true); return; }
  const map = { ...S('keymap') };
  if (e.key === 'Backspace' || e.key === 'Delete') {
    map[action] = '';
  } else {
    const name = keyName(e);
    const other = Object.keys(map).find((a) => a !== action && map[a] === name);
    if (other) {
      map[other] = '';
      const lbl = KEY_ACTIONS.find(([a]) => a === other)?.[1];
      toast(t('Сочетание {k} снято с действия «{a}»', { k: keyLabel(name), a: t(lbl || other) }));
    }
    map[action] = name;
  }
  setS('keymap', map);
  renderSettingsBody(true);
}, true);
// leaving the window or clicking elsewhere cancels capture
document.addEventListener('mousedown', (e) => {
  if (capturingKey && !e.target.closest('[data-key-act]')) { capturingKey = null; if (!$('#settings').hidden) renderSettingsBody(true); }
}, true);

/* ---------- actions ---------- */

/* YouTube account: who the player plays as (Premium = no ads) */
let ytAcc = null;        // { signedIn, premium } once known
let ytAccBusy = false;
function paintYtAccount() {
  const st = $('#ytAccStatus'), box = $('#ytAccBtn');
  if (!st || !box) return;
  if (!ytAcc && !ytAccBusy) { refreshYtAccount(); return; }
  st.textContent = ytAccBusy ? t('Проверяю…')
    : !ytAcc.signedIn ? t('Вход не выполнен')
    : ytAcc.premium ? t('Вход выполнен · YouTube Premium, без рекламы')
    : t('Вход выполнен · Premium не найден, реклама возможна');
  st.classList.toggle('ok', !!ytAcc?.premium && !ytAccBusy);
  box.innerHTML = ytAccBusy ? '' : ytAcc?.signedIn
    ? `<button class="btn sm ghost" data-act="ytSignOut">${esc(t('Выйти'))}</button>`
    : `<button class="btn sm" data-act="ytSignIn">${esc(t('Войти'))}</button>`;
}
async function refreshYtAccount(task) {
  ytAccBusy = true; paintYtAccount();
  const r = await (task || api.yt.account());
  ytAccBusy = false;
  ytAcc = r && !r.error ? r : { signedIn: false, premium: false };
  paintYtAccount();
}

async function runAction(a) {
  if (a === 'ytSignIn') await refreshYtAccount(api.yt.signIn());
  if (a === 'ytSignOut') {
    if (await askConfirm(t('Выйти из аккаунта YouTube?'), t('Плеер снова будет играть без аккаунта, реклама может появиться.'), t('Выйти'), t('Отмена'))) await refreshYtAccount(api.yt.signOut());
    else paintYtAccount();
  }
  if (a === 'checkUpdate') {
    renderUpdate({ status: 'checking' });
    api.update.check();
  }
  if (a === 'duplicates') { closeModal('settings'); openDuplicates(); }
  if (a === 'resetStats') {
    const ok = await askConfirm(t('Сбросить всю статистику?'), t('Время прослушивания, серии дней и итоги года будут удалены. Достижения останутся.'), t('Сбросить'), t('Отмена'), { danger: true });
    if (!ok) return;
    lib.stats = null;
    stats();
    persist();
    if (view === 'stats') renderStats();
    toast(t('Статистика сброшена'));
  }
  if (a === 'ttsHelp') {
    const ok = await askConfirm(t('Как добавить голоса'),
      t('Откройте «Параметры Windows» → «Время и язык» → «Речь» → «Добавить голоса» и установите украинский, русский или английский голос. После установки перезапустите Audiora.'),
      t('Открыть параметры'), t('Закрыть'));
    if (ok) api.openExternal('ms-settings:speech');
  }
  if (a === 'exportSettings') {
    const data = JSON.stringify({ app: 'audiora', kind: 'settings', version: 1, settings: lib.settings }, null, 2);
    const file = await api.saveText({ title: t('Экспорт настроек'), defaultName: 'audiora-settings.json', content: data, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (file) toast(t('Сохранено: {x}', { x: file }));
  }
  if (a === 'importSettings') {
    try {
      const txt = await api.openText({ title: t('Импорт настроек'), filters: [{ name: 'JSON', extensions: ['json'] }] });
      if (!txt) return;
      const data = JSON.parse(txt);
      const src = data?.settings && typeof data.settings === 'object' ? data.settings : null;
      if (!src || data.app !== 'audiora') throw new Error(t('Это не файл настроек Audiora'));
      let n = 0;
      for (const [k, v] of Object.entries(src)) {
        if (!(k in DEFAULTS) || k === 'libraryDir' || k === 'watchFolders' || k === 'device') continue;
        if (typeof v !== typeof DEFAULTS[k] && DEFAULTS[k] !== '' && DEFAULTS[k] !== null) continue;
        lib.settings[k] = v;
        n++;
      }
      persist(true);
      toast(t('Импортировано настроек: {n}', { n }));
      api.reload();
    } catch (e) { toast(t('Не удалось импортировать: {x}', { x: e.message })); }
  }
}

/* ---------- resets ---------- */

async function resetSection() {
  const sec = SETTINGS.find((s) => s.id === setSection);
  if (!sec) return;
  const ok = await askConfirm(t('Вернуть стандартные настройки раздела «{x}»?', { x: t(sec.title) }), '', t('Вернуть'), t('Отмена'));
  if (!ok) return;
  const keys = sec.items.filter((i) => i.type !== 'action' && !['libraryDir', 'watchFolders', 'narratorSpeeds'].includes(i.key)).map((i) => i.key);
  const langChanged = keys.includes('lang') && lib.settings.lang !== undefined && lib.settings.lang !== DEFAULTS.lang;
  for (const k of keys) delete lib.settings[k];
  if (langChanged) { persist(true); api.reload(); return; }
  persist();
  for (const k of keys) onSettingChanged(k, S(k));
  renderSettingsBody(true);
  toast(t('Готово'));
}
async function resetAll() {
  const ok = await askConfirm(t('Сбросить все настройки?'), t('Книги, прогресс, закладки и статистика останутся. Папки библиотеки тоже сохранятся.'), t('Сбросить'), t('Отмена'), { danger: true });
  if (!ok) return;
  const keep = { libraryDir: S('libraryDir'), watchFolders: S('watchFolders'), volume: lib.settings.volume };
  lib.settings = keep;
  persist(true);
  api.reload();
}
