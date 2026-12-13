'use strict';
/* Listening statistics, daily goal, achievements, year in review. */

function stats() {
  lib.stats ||= { days: {}, savedSec: 0, totalSec: 0, finished: [], flags: {} };
  lib.stats.days ||= {};
  lib.stats.finished ||= [];
  lib.stats.flags ||= {};
  return lib.stats;
}
function today() {
  const d = stats().days;
  const k = dayKey();
  const day = (d[k] ||= {});
  // fill in fields a partial or older record may lack
  day.sec ||= 0; day.content ||= 0; day.books ||= {}; day.hours ||= {};
  return day;
}

/* ================= tracking ================= */

const track = { playing: false, lastAt: 0, lastPos: 0 };
function statsPlayStarted() {
  track.playing = true;
  track.lastAt = performance.now();
  track.lastPos = curTime();
}
function statsSeeked() { track.lastPos = curTime(); }
function statsTick() {
  if (!track.playing || !book) return;
  const now = performance.now();
  const dt = (now - track.lastAt) / 1000;
  if (dt < 1) return;
  track.lastAt = now;
  if (dt > 5) { track.lastPos = curTime(); return; } // sleep/suspend or long stall
  const pos = curTime();
  const content = pos - track.lastPos;
  track.lastPos = pos;
  const d = today();
  const s = stats();
  d.sec += dt;
  s.totalSec += dt;
  d.books[book.id] = (d.books[book.id] || 0) + dt;
  const h = new Date().getHours();
  d.hours[h] = (d.hours[h] || 0) + dt;
  if (content > 0 && content < dt * 6 + 1) {
    d.content += content;
    if (content > dt) s.savedSec += content - dt;
  }
  if (h < 5) s.flags.night = true;
  if (h >= 5 && h < 7) s.flags.early = true;
  if (book.kind === 'text') s.flags.tts = true;
  if (book.kind === 'yt') s.flags.yt = true;
  if (book.kind === 'podcast') s.flags.podcast = true;
  const goal = d.goalDone ? 0 : effectiveGoal() * 60;
  if (goal && d.sec >= goal) {
    d.goalDone = true;
    celebrate(t('Цель дня выполнена! 🎯'));
    notify(t('Цель дня выполнена'), t('Вы послушали {x} сегодня', { x: fmtLong(d.sec) }));
  }
  if ((statsTick.n = (statsTick.n || 0) + 1) % 30 === 0) checkAchievements();
}
function statsPlayStopped() {
  if (track.playing) statsTick();
  track.playing = false;
}
function statsBookFinished(b) {
  const s = stats();
  if (!s.finished.some((f) => f.id === b.id && Date.now() - f.at < 864e5)) {
    s.finished.push({ id: b.id, title: b.title, author: b.author || '', at: Date.now(), duration: b.duration || 0, cover: b.cover || null });
  }
  checkAchievements();
}

/* ================= streak ================= */

function dayMet(d) {
  if (!d) return false;
  const goal = S('goal') * 60;
  return goal ? d.sec >= goal : d.sec >= 300;
}
function streak() {
  const days = stats().days;
  let n = 0;
  const d = new Date();
  if (!dayMet(days[dayKey(d)])) d.setDate(d.getDate() - 1); // today not finished yet doesn't break it
  while (dayMet(days[dayKey(d)])) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function bestStreak(year) {
  const keys = Object.keys(stats().days).filter((k) => !year || k.startsWith(year)).sort();
  let best = 0, cur = 0, prev = null;
  for (const k of keys) {
    if (!dayMet(stats().days[k])) { cur = 0; prev = k; continue; }
    const p = prev && new Date(prev);
    if (p) p.setDate(p.getDate() + 1);
    cur = p && dayKey(p) === k ? cur + 1 : 1;
    prev = k;
    best = Math.max(best, cur);
  }
  return best;
}

/* ================= achievements ================= */

const ACH = [
  ['first', '📖', 'Первая книга', 'Дослушать первую книгу', (c) => c.finished >= 1],
  ['b5', '📚', 'Книжная полка', 'Дослушать 5 книг', (c) => c.finished >= 5],
  ['b10', '🏛️', 'Библиотекарь', 'Дослушать 10 книг', (c) => c.finished >= 10],
  ['b25', '🎓', 'Эрудит', 'Дослушать 25 книг', (c) => c.finished >= 25],
  ['b50', '🦉', 'Книжный мудрец', 'Дослушать 50 книг', (c) => c.finished >= 50],
  ['b100', '👑', 'Легенда', 'Дослушать 100 книг', (c) => c.finished >= 100],
  ['h1', '🎧', 'Первый час', 'Слушать 1 час', (c) => c.hours >= 1],
  ['h10', '⏱️', '10 часов', 'Слушать 10 часов', (c) => c.hours >= 10],
  ['h100', '💯', '100 часов', 'Слушать 100 часов', (c) => c.hours >= 100],
  ['h500', '🌋', '500 часов', 'Слушать 500 часов', (c) => c.hours >= 500],
  ['h1000', '🌌', 'Тысяча часов', 'Слушать 1000 часов', (c) => c.hours >= 1000],
  ['s3', '🔥', 'Разогрев', '3 дня подряд', (c) => c.streak >= 3],
  ['s7', '🔥', 'Неделя подряд', '7 дней подряд', (c) => c.streak >= 7],
  ['s30', '☄️', 'Месяц подряд', '30 дней подряд', (c) => c.streak >= 30],
  ['s100', '🏆', 'Сто дней', '100 дней подряд', (c) => c.streak >= 100],
  ['marathon', '🏃', 'Марафон', '3 часа за один день', (c) => c.bestDay >= 3 * 3600],
  ['night', '🌙', 'Ночная сова', 'Слушать после полуночи', (c) => c.flags.night],
  ['early', '🌅', 'Жаворонок', 'Слушать до 7 утра', (c) => c.flags.early],
  ['saved1', '⚡', 'Экономия', 'Сэкономить 1 час ускорением и пропуском тишины', (c) => c.saved >= 3600],
  ['saved10', '🚀', 'Скорость света', 'Сэкономить 10 часов', (c) => c.saved >= 36000],
  ['author5', '❤️', 'Любимый автор', 'Дослушать 5 книг одного автора', (c) => c.maxAuthor >= 5],
  ['series', '🔗', 'Вся серия', 'Дослушать все книги серии', (c) => c.seriesDone],
  ['classic', '🌻', 'Классика', 'Дослушать книгу классика: Шевченко, Франко, Толстой, Чехов…', (c) => c.classic],
  ['bm10', '🔖', 'Внимательный слушатель', 'Поставить 10 закладок', (c) => c.bookmarks >= 10],
  ['quote5', '✍️', 'Цитатник', 'Сохранить 5 цитат', (c) => c.quotes >= 5],
  ['catalog', '🗺️', 'Исследователь', 'Скачать книгу из каталога', (c) => c.flags.catalog],
  ['podcast', '📻', 'Подкастер', 'Послушать подкаст', (c) => c.flags.podcast],
  ['yt', '▶️', 'Ютубер', 'Послушать книгу с YouTube', (c) => c.flags.yt],
  ['tts', '🗣️', 'Чтец', 'Послушать озвученную текстовую книгу', (c) => c.flags.tts],
  ['lib50', '🗄️', 'Коллекционер', '50 книг в библиотеке', (c) => c.libSize >= 50],
  ['wish', '📝', 'Планировщик', 'Добавить 5 книг в «Хочу послушать»', (c) => c.wish >= 5],
  ['goal7', '🎯', 'Точно в цель', 'Выполнить цель дня 7 раз', (c) => c.goalDays >= 7],
];
const CLASSIC_RE = /шевченк|shevchenko|франко|franko|українк|ukrainka|толст|tolstoy|чехов|chekhov|гогол|gogol|пушкин|pushkin|коцюбинськ|kotsiubynsky/i;

function achievementContext() {
  const s = stats();
  const days = Object.values(s.days);
  const finishedBooks = lib.books.filter((b) => b.finished);
  const byAuthor = {};
  finishedBooks.forEach((b) => { if (b.author) byAuthor[b.author] = (byAuthor[b.author] || 0) + 1; });
  const series = {};
  lib.books.forEach((b) => { if (b.series) (series[b.series] ||= []).push(b); });
  return {
    finished: Math.max(finishedBooks.length, new Set(s.finished.map((f) => f.id)).size),
    hours: s.totalSec / 3600,
    streak: Math.max(streak(), bestStreak()),
    bestDay: Math.max(0, ...days.map((d) => d.sec)),
    flags: s.flags,
    saved: s.savedSec,
    maxAuthor: Math.max(0, ...Object.values(byAuthor)),
    seriesDone: Object.values(series).some((l) => l.length > 1 && l.every((b) => b.finished)),
    classic: finishedBooks.some((b) => CLASSIC_RE.test(b.author || '')),
    bookmarks: lib.books.reduce((n, b) => n + b.bookmarks.filter((x) => !x.auto).length, 0),
    quotes: lib.books.reduce((n, b) => n + b.bookmarks.filter((x) => x.quote).length, 0),
    libSize: lib.books.length,
    wish: lib.wishlist.length,
    goalDays: days.filter((d) => d.goalDone).length,
  };
}
function checkAchievements(quiet) {
  let c = null;
  let changed = false;
  for (const def of ACH) {
    const [id, icon, title] = def;
    if (lib.achievements[id]) continue;
    c ||= achievementContext();
    if (def[4](c)) {
      lib.achievements[id] = Date.now();
      changed = true;
      if (quiet) continue;
      celebrate(`${icon} ${t('Достижение: {x}', { x: t(title) })}`);
      notify(t('Новое достижение'), `${icon} ${t(title)}`);
    }
  }
  if (changed) persistSoon();
}

/* ================= stats view ================= */

let statsYear = new Date().getFullYear();
function renderStats() {
  if (view !== 'stats') return;
  const s = stats();
  const d = s.days[dayKey()] || { sec: 0 };
  const goal = effectiveGoal() * 60;
  const pct = goal ? clamp(d.sec / goal, 0, 1) : 0;
  const weekStart = new Date();
  const dow = (weekStart.getDay() + (S('weekMonday') ? 6 : 0)) % 7;
  weekStart.setDate(weekStart.getDate() - dow);
  let week = 0;
  for (let i = 0; i <= dow; i++) { const x = new Date(weekStart); x.setDate(x.getDate() + i); week += s.days[dayKey(x)]?.sec || 0; }
  const R = 46, C = 2 * Math.PI * R;
  $('#statCards').innerHTML = `
    <div class="stat ring"><svg viewBox="0 0 110 110"><circle cx="55" cy="55" r="${R}" class="track"/><circle cx="55" cy="55" r="${R}" class="val" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - pct)}"/></svg>
      <div><div class="sv">${fmtLong(d.sec)}</div><div class="sl">${esc(goal ? t('сегодня из {x}', { x: fmtLong(goal) }) : t('сегодня'))}</div></div></div>
    <div class="stat"><div class="sv">🔥 ${streak()}</div><div class="sl">${esc(t('дней подряд · рекорд {n}', { n: bestStreak() }))}</div></div>
    <div class="stat"><div class="sv">${fmtLong(week)}</div><div class="sl">${esc(t('на этой неделе'))}</div></div>
    <div class="stat"><div class="sv">${fmtLong(s.totalSec)}</div><div class="sl">${esc(t('всего · книг дослушано: {n}', { n: lib.books.filter((b) => b.finished).length }))}</div></div>
    <div class="stat"><div class="sv">⚡ ${fmtLong(s.savedSec)}</div><div class="sl">${esc(t('сэкономлено ускорением и пропуском тишины'))}</div></div>`;

  // last 30 days
  const bars = [];
  let max = 60;
  for (let i = 29; i >= 0; i--) {
    const x = new Date(); x.setDate(x.getDate() - i);
    const v = s.days[dayKey(x)]?.sec || 0;
    max = Math.max(max, v);
    bars.push({ v, x });
  }
  // keep the goal line inside the chart even before the goal is ever reached
  if (goal) max = Math.max(max, goal * 1.15);
  $('#chart30').innerHTML = bars.map(({ v, x }) => `<div class="b${goal && v >= goal ? ' goal' : ''}" title="${esc(dateStr(x))}: ${esc(fmtLong(v))}"><i style="height:${(v / max) * 100}%"></i><span>${x.getDate()}</span></div>`).join('')
    + (goal ? `<div class="goal-line" style="bottom:calc(${(goal / max) * 100}% * 0.86 + 18px)"></div>` : '');

  $('#chart30').classList.toggle('is-empty', bars.every((b) => !b.v));
  $('#chart30').dataset.empty = t('Здесь появятся ваши минуты, как только вы начнёте слушать');

  // hours of the day
  const hours = Array(24).fill(0);
  for (const day of Object.values(s.days)) for (const [h, v] of Object.entries(day.hours || {})) hours[h] += v;
  const hmax = Math.max(1, ...hours);
  $('#chartHours').classList.toggle('is-empty', hours.every((v) => !v));
  $('#chartHours').dataset.empty = t('Покажет, в какое время дня вы слушаете чаще');
  $('#chartHours').innerHTML = hours.map((v, h) => `<div class="b" title="${h}:00 — ${esc(fmtLong(v))}"><i style="height:${(v / hmax) * 100}%"></i><span>${h % 3 === 0 ? h : ''}</span></div>`).join('');

  // achievements
  $('#achGrid').innerHTML = ACH.map(([id, icon, title, desc]) => {
    const at = lib.achievements[id];
    return `<div class="ach ${at ? 'on' : ''}" title="${esc(t(desc))}${at ? ' · ' + esc(dateStr(new Date(at))) : ''}"><span class="ai">${icon}</span><b>${esc(t(title))}</b><small>${esc(t(desc))}</small></div>`;
  }).join('');
  renderPlans();
  renderHeatmap();
  $('#achCount').textContent = `${Object.keys(lib.achievements).length} / ${ACH.length}`;
  renderYear();
}

function renderYear() {
  const s = stats();
  const years = [...new Set([new Date().getFullYear(), ...Object.keys(s.days).map((k) => +k.slice(0, 4))])].sort((a, b) => b - a);
  $('#yearSel').innerHTML = years.map((y) => `<option ${y === statsYear ? 'selected' : ''}>${y}</option>`).join('');
  const Y = String(statsYear);
  const days = Object.entries(s.days).filter(([k]) => k.startsWith(Y));
  const total = days.reduce((a, [, d]) => a + d.sec, 0);
  const finished = s.finished.filter((f) => new Date(f.at).getFullYear() === statsYear);
  const uniqFinished = [...new Map(finished.map((f) => [f.id, f])).values()];
  const authors = {};
  for (const [, d] of days) for (const [id, v] of Object.entries(d.books || {})) {
    const b = lib.books.find((x) => x.id === id);
    const a = b?.author || uniqFinished.find((f) => f.id === id)?.author;
    if (a) authors[a] = (authors[a] || 0) + v;
  }
  const topAuthors = Object.entries(authors).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const bestDay = days.sort((a, b) => b[1].sec - a[1].sec)[0];
  const hours = Array(24).fill(0);
  for (const [, d] of days) for (const [h, v] of Object.entries(d.hours || {})) hours[h] += v;
  const favHour = hours.indexOf(Math.max(...hours));
  const card = $('#yearCard');
  if (!total) { card.innerHTML = `<div class="list-empty">${esc(t('В {y} году ещё нет прослушиваний.', { y: statsYear }))}</div>`; $('#yearSave').hidden = true; return; }
  $('#yearSave').hidden = false;
  card.innerHTML = `
    <div class="yc-head"><span class="yc-brand">Audiora</span><span class="yc-year">${statsYear}</span></div>
    <div class="yc-title">${esc(t('Ваш год в аудиокнигах'))}</div>
    <div class="yc-big"><b>${Math.round(total / 3600)}</b> ${esc(plural(Math.round(total / 3600), PLURALS.hour[LANG]))}</div>
    <div class="yc-grid">
      <div><b>${uniqFinished.length}</b><span>${esc(t('книг дослушано'))}</span></div>
      <div><b>${days.filter(([, d]) => d.sec > 60).length}</b><span>${esc(t('дней со звуком'))}</span></div>
      <div><b>${bestStreak(Y)}</b><span>${esc(t('дней подряд — рекорд'))}</span></div>
      <div><b>${hours.some((x) => x) ? favHour + ':00' : '—'}</b><span>${esc(t('любимый час'))}</span></div>
    </div>
    ${topAuthors.length ? `<div class="yc-sub">${esc(t('Любимые авторы'))}</div><ol class="yc-authors">${topAuthors.map(([a, v]) => `<li>${esc(a)} <span>${fmtLong(v)}</span></li>`).join('')}</ol>` : ''}
    ${bestDay ? `<div class="yc-note">${esc(t('Самый длинный день — {d}: {x}', { d: dateStr(new Date(bestDay[0])), x: fmtLong(bestDay[1].sec) }))}</div>` : ''}
    <div class="yc-covers"></div>`;
  const covers = card.querySelector('.yc-covers');
  uniqFinished.slice(-12).forEach((f) => {
    const c = document.createElement('div');
    c.className = 'cover';
    paintCover(c, lib.books.find((b) => b.id === f.id) || f);
    covers.appendChild(c);
  });
}
$('#yearSel').addEventListener('change', (e) => { statsYear = +e.target.value; renderYear(); renderHeatmap(); });
$('#yearSave').addEventListener('click', async () => {
  const r = $('#yearCard').getBoundingClientRect();
  const z = api.getZoom();
  const file = await api.saveImage({
    title: t('Сохранить итоги года'), defaultName: `Audiora ${statsYear}.png`,
    rect: { x: Math.round(r.left * z), y: Math.round(r.top * z), width: Math.round(r.width * z), height: Math.round(r.height * z) },
  });
  if (file) toast(t('Сохранено: {x}', { x: file }));
});

/* ================= listening calendar (year heatmap) ================= */

function renderHeatmap() {
  const days = stats().days;
  const Y = statsYear;
  const first = new Date(Y, 0, 1), last = new Date(Y, 11, 31);
  const mon = S('weekMonday');
  const lead = (first.getDay() + (mon ? 6 : 0)) % 7;
  const vals = Object.entries(days).filter(([k]) => k.startsWith(String(Y))).map(([, d]) => d.sec).filter((v) => v > 30).sort((a, b) => a - b);
  // quantile steps so one marathon day doesn't flatten the rest
  const q = (p) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] || 0;
  const steps = [q(0.25), q(0.5), q(0.8)];
  const level = (v) => (v <= 30 ? 0 : v <= steps[0] ? 1 : v <= steps[1] ? 2 : v <= steps[2] ? 3 : 4);
  const wd = [...Array(7)].map((_, i) => new Date(2024, 0, (mon ? 1 : 7) + i).toLocaleDateString(LOCALE, { weekday: 'short' }));
  const html = ['<span></span>', ...wd.map((w, i) => `<span class="wd">${i % 2 === 0 ? esc(w) : ''}</span>`)];
  const todayK = dayKey();
  const d = new Date(first);
  d.setDate(d.getDate() - lead);
  let total = 0, active = 0;
  while (d <= last || (d.getDay() + (mon ? 6 : 0)) % 7 !== 0) {
    if ((d.getDay() + (mon ? 6 : 0)) % 7 === 0) {
      // month label above the first week that contains a 1st within the year
      const end = new Date(d); end.setDate(end.getDate() + 6);
      const m1 = d.getDate() === 1 && d.getFullYear() === Y ? d : end.getDate() < 7 && end.getFullYear() === Y ? new Date(Y, end.getMonth(), 1) : null;
      html.push(`<span class="m">${m1 ? esc(m1.toLocaleDateString(LOCALE, { month: 'short' })) : ''}</span>`);
    }
    const k = dayKey(d);
    if (d.getFullYear() !== Y) html.push('<i class="out"></i>');
    else {
      const v = days[k]?.sec || 0;
      total += v; if (v > 30) active++;
      html.push(`<i class="l${level(v)}${k === todayK ? ' today' : ''}" title="${esc(dateStr(d, { weekday: 'short', day: 'numeric', month: 'long' }))}: ${esc(v > 30 ? fmtLong(v) : t('нет прослушиваний'))}"></i>`);
    }
    d.setDate(d.getDate() + 1);
  }
  $('#heatmap').innerHTML = html.join('');
  $('#heatSum').textContent = active ? t('{a} · {b} за {y}', { a: pl(active, 'day'), b: fmtLong(total), y: Y }) : '';
}

/* ================= "will I make it?": deadline planner ================= */

function planInfo(b) {
  if (!b.deadline || b.finished) return null;
  const end = new Date(b.deadline + 'T23:59:59');
  const daysLeft = Math.max(1, Math.ceil((end - new Date(dayKey() + 'T00:00:00')) / 864e5));
  const rate = rateFor(b) || 1;
  const left = Math.max(0, (b.duration || 0) - bookPos(b)) / rate;
  // the daily share is fixed at the start of the day, so listening today doesn't shrink it
  const doneToday = lib.stats?.days?.[dayKey()]?.books?.[b.id] || 0;
  return { daysLeft, left, perDay: (left + doneToday) / daysLeft, late: end < new Date(), end };
}
/* the daily goal grows to whatever the deadlines need */
function effectiveGoal() {
  let need = 0;
  for (const b of lib.books) { const p = planInfo(b); if (p && !p.late) need += p.perDay; }
  return Math.max(S('goal'), Math.ceil(need / 60 / 5) * 5);
}
function renderPlans() {
  const list = lib.books.map((b) => [b, planInfo(b)]).filter(([, p]) => p).sort((a, b) => a[1].end - b[1].end);
  $('#plansPanel').hidden = !list.length;
  $('#plansList').innerHTML = list.map(([b, p]) => `<li data-id="${esc(b.id)}" class="${p.late ? 'late' : ''}">
    <span class="pt">${esc(b.title)}</span>
    <span class="pd">${p.late ? esc(t('срок прошёл')) : esc(fmtLong(p.perDay))}<small>${p.late ? '' : esc(t('в день'))}</small></span>
    <span class="ps">${esc(t('до {d} · осталось {x}', { d: dateStr(p.end), x: fmtLong(p.left) }))}</span></li>`).join('');
}
$('#plansList').addEventListener('click', (e) => {
  const b = lib.books.find((x) => x.id === e.target.closest('li')?.dataset.id);
  if (b) openPlan(b);
});

let planBook = null;
function openPlan(b) {
  planBook = b;
  $('#planTitle').textContent = b.title;
  const def = new Date(Date.now() + 14 * 864e5);
  $('#planDate').value = b.deadline || dayKey(def);
  $('#planDate').min = dayKey();
  $('#planClear').hidden = !b.deadline;
  renderPlanCalc();
  openModal('planDialog');
}
function renderPlanCalc() {
  const b = planBook;
  if (!b) return;
  const p = planInfo({ ...b, deadline: $('#planDate').value, finished: false });
  if (!p) { $('#planCalc').textContent = ''; return; }
  const usual = Object.values(stats().days).slice(-14).reduce((a, d) => a + d.sec, 0) / 14;
  $('#planCalc').innerHTML = t('Осталось {x} при скорости {r}×. Нужно <b>{d} в день</b> в течение {n}.', {
    x: esc(fmtLong(p.left)), r: (rateFor(b) || 1).toLocaleString(LOCALE), d: esc(fmtLong(p.perDay)), n: esc(pl(p.daysLeft, 'day')),
  }) + (usual > 60 ? '<br>' + esc(p.perDay <= usual ? t('Вы обычно слушаете {x} в день — успеваете.', { x: fmtLong(usual) }) : t('Вы обычно слушаете {x} в день — придётся прибавить.', { x: fmtLong(usual) })) : '');
}
$('#planDate').addEventListener('input', renderPlanCalc);
$('#planCancel').addEventListener('click', () => closeModal('planDialog'));
$('#planClear').addEventListener('click', () => { delete planBook.deadline; persist(); closeModal('planDialog'); renderStats(); toast(t('Срок убран')); });
$('#planSave').addEventListener('click', () => {
  if (!$('#planDate').value) return;
  planBook.deadline = $('#planDate').value;
  persist();
  closeModal('planDialog');
  renderStats();
  toast(t('Цель дня теперь {x}', { x: fmtLong(effectiveGoal() * 60) }));
});

/* ================= reminders ================= */

function initStats() {
  stats();
  setTimeout(() => checkAchievements(true), 3000); // silently catch up on what was earned before
  setInterval(() => {
    if (!S('goalReminder') || !S('goal')) return;
    const now = new Date();
    const [h, m] = S('goalReminderAt').split(':').map(Number);
    const d = today();
    if (now.getHours() === h && now.getMinutes() === m && !d.reminded && d.sec < effectiveGoal() * 60) {
      d.reminded = true;
      notify(t('Время послушать книгу 🎧'), t('До цели дня осталось {x}', { x: fmtLong(effectiveGoal() * 60 - d.sec) }));
      persistSoon();
    }
  }, 30000);
  // keep stats small: drop per-book details older than 2 years
  const cutoff = dayKey(new Date(Date.now() - 730 * 864e5));
  for (const [k, d] of Object.entries(lib.stats.days)) if (k < cutoff) delete d.books;
}
