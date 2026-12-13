'use strict';
/* In-app guide: every feature, where to find it, its hotkey and a "try it" button. */

const GUIDE_CATS = [
  ['listen', '🎧', 'Слушать'],
  ['sound', '🔊', 'Звук'],
  ['sleep', '🌙', 'Сон и отдых'],
  ['library', '📚', 'Библиотека'],
  ['online', '🌐', 'Из интернета'],
  ['text', '📖', 'Тексты и заметки'],
  ['motivation', '🏆', 'Мотивация'],
  ['tools', '🧰', 'Инструменты'],
  ['windows', '🪟', 'Windows и вид'],
];

/* [category, title, what it does, where to find it, hotkey action, try()] */
const needBook = (f) => () => {
  if (!book) { toast(t('Сначала откройте любую книгу')); return; }
  f();
};
const gTool = (name) => needBook(() => {
  showPlayer();
  const el = $(`#player [data-tool="${name}"]`);
  if (!el || el.hidden) { toast(t('Эта кнопка скрыта. Включите её в Настройках → Воспроизведение.')); return; }
  spot(el);
});
const gSide = (k) => needBook(() => { showPlayer(); setSideTab(k); spot($(`.side-tabs [data-side="${k}"]`)); });
const gView = (v, sel) => () => { hidePlayer(); setView(v); if (sel) setTimeout(() => spot($(sel)?.closest('.panel') || $(sel)), 120); };
const gSett = (sec) => () => openSettings(sec);

const GUIDE = [
  ['listen', 'Плеер', 'Большая обложка, перемотка, главы, время до конца главы и книги по часам.', 'Нажмите на книгу или на нижнюю панель', 'player', needBook(showPlayer)],
  ['listen', 'Перемотка назад и вперёд', 'Короткий шаг назад и длинный вперёд. Удерживайте кнопку — перемотка ускоряется.', 'Плеер: кнопки ⟲ и ⟳', 'back', needBook(() => { showPlayer(); spot($('#player [data-act="back"]')); })],
  ['listen', 'Скорость', 'От 0,5× до 3,5×. Можно запоминать скорость для каждой книги или каждого чтеца.', 'Плеер → «Скорость»', 'speedUp', gTool('speed')],
  ['listen', '«Что там было?»', 'Отскок на полминуты назад и история последних перемоток, чтобы вернуться после случайного перехода.', 'Плеер → «Что было?»', 'whatWas', gTool('whatWas')],
  ['listen', 'Переслушать фразу', 'Возвращает на несколько секунд и проигрывает чуть медленнее.', 'Плеер → «Повторить»', 'replayPhrase', gTool('replay')],
  ['listen', 'Перемотка по фразам', 'Прыжок к предыдущей или следующей паузе в речи.', 'Горячие клавиши', 'nextPhrase', null],
  ['listen', 'Повтор A–B', 'Повторяет выбранный кусок по кругу. Удобно для языков и лекций.', 'Плеер → «A–B»', 'ab', gTool('ab')],
  ['listen', 'Очередь «Слушать дальше»', 'Книги включатся по порядку одна за другой.', 'Правый щелчок по книге → «Добавить в очередь»', null, gSide('queue')],
  ['listen', 'Палитра команд', 'Поиск книг, глав и любых действий с клавиатуры.', 'Ctrl+K в любом месте', 'palette', () => openPalette()],

  ['sound', 'Эквалайзер и усиление голоса', 'Пресеты «Голос», «Бас», ручная настройка, компрессор для тихих записей.', 'Настройки → Звук', null, gSett('sound')],
  ['sound', 'Пропуск тишины', 'Сокращает долгие паузы. Сэкономленное время видно в статистике.', 'Настройки → Звук', null, gSett('sound')],
  ['sound', '«Голос в комнате»', 'Объёмный звук для наушников: чтец звучит перед вами, а не внутри головы.', 'Настройки → Звук → Пространство', null, gSett('sound')],
  ['sound', 'Фоновая атмосфера', 'Тихий дождь, камин, поезд, море или лес под голос чтеца.', 'Плеер → «Фон»', null, gTool('ambient')],
  ['sound', 'Устройство вывода', 'Только наушники, не меняя устройство по умолчанию в Windows.', 'Настройки → Звук', null, gSett('sound')],
  ['sound', 'Выравнивание громкости', 'Главы и файлы звучат одинаково громко, звук плавно нарастает при старте.', 'Настройки → Звук', null, gSett('sound')],

  ['sleep', 'Таймер сна', 'Минуты или «до конца главы». Мягкий сигнал за минуту, продление движением мыши.', 'Плеер → луна', 'sleep', gTool('sleep')],
  ['sleep', '«Где я уснул»', 'Когда срабатывает таймер, Audiora сама ставит закладку.', 'Плеер → Закладки', null, gSide('bookmarks')],
  ['sleep', 'Режим «Перед сном»', 'Тише, медленнее, тёмный экран и таймер — одной кнопкой.', 'Плеер → «Перед сном»', 'bedtime', gTool('bedtime')],
  ['sleep', 'Автопауза', 'Пауза при звонке, при отключении наушников и при блокировке компьютера.', 'Настройки → Автопауза', null, gSett('autopause')],

  ['library', 'Добавление книг', 'Папки, файлы, ZIP-архивы, перетаскивание прямо в окно.', 'Кнопка «Добавить»', null, () => { hidePlayer(); spot($('#addBtn')); }],
  ['library', 'Слежение за папками', 'Новые книги из выбранных папок появляются сами.', 'Настройки → Библиотека', null, gSett('library')],
  ['library', 'Изменить книгу', 'Название, автор, чтец, серия, полки, обложка из файла, буфера или интернета.', 'Правый щелчок по книге → «Изменить…»', null, needBook(() => openEditor(book))],
  ['library', 'Серии и полки', 'Книги собираются в серии по порядку и на полки по тегам, с коллажем обложек.', 'Вкладка «Полки и серии»', null, gView('shelves')],
  ['library', 'Подборки по настроению', '«На один вечер», «Почти дослушано», «Для долгой дороги» — собираются сами.', 'Полки и серии → вверху', null, gView('shelves', '.moods')],
  ['library', 'Главы по паузам', 'Книга одним файлом без глав? Audiora найдёт длинные паузы и предложит разбивку.', 'Правый щелчок по книге → «Найти главы по паузам…»', null, null],
  ['library', '«Что послушать?»', 'Случайная непрочитанная книга из вашей библиотеки.', 'Ctrl+R', 'random', () => randomBook()],
  ['library', 'Поиск дубликатов', 'Находит одну и ту же книгу, добавленную дважды.', 'Настройки → Библиотека', null, () => openDuplicates()],

  ['online', 'Каталог бесплатных книг', 'LibriVox и Internet Archive с фильтром по языку и подборками классики.', 'Вкладка «Каталог»', null, gView('catalog')],
  ['online', 'YouTube', 'Видео, плейлист или целый канал. Место, скорость и главы из таймкодов запоминаются.', 'Добавить → «По ссылке»', null, () => openAddUrl()],
  ['online', 'Подкасты', 'RSS-ссылка — и новые выпуски подтягиваются сами.', 'Добавить → «По ссылке»', null, () => openAddUrl()],

  ['text', 'Озвучка текстов', 'EPUB, FB2 и TXT читаются вслух голосами Windows, в том числе на украинском.', 'Добавьте текстовый файл как книгу', null, gSett('tts')],
  ['text', 'Текст рядом со звуком', 'Если рядом с аудио есть EPUB или FB2, текст покажется в плеере.', 'Плеер → «Текст»', null, gSide('text')],
  ['text', 'Закладки и цитаты', 'Заметка к месту, цитата из текста, экспорт в Markdown.', 'Плеер → «Закладка»', 'bookmark', gTool('bookmark')],
  ['text', 'Голосовые закладки', 'Наговорите короткую заметку прямо в нужном месте книги.', 'Окно закладки → «Записать голосом»', 'voiceBookmark', needBook(() => { addBookmarkDialog(); spot($('#voiceBtn')); })],
  ['text', '«Хочу послушать»', 'Книги, которые вам советовали, с пометкой, кто посоветовал.', 'Вкладка «Хочу послушать»', null, gView('wish')],

  ['motivation', 'Цель на день', 'Кольцо прогресса, серия дней подряд, напоминание вечером.', 'Статистика', null, gView('stats', '#statCards')],
  ['motivation', 'Календарь прослушивания', 'Тепловая карта года: в какие дни и сколько вы слушали.', 'Статистика → Календарь', null, gView('stats', '#heatmap')],
  ['motivation', '«Успею к сроку»', 'Укажите дату — Audiora посчитает минуты в день и поднимет цель дня.', 'Правый щелчок по книге → «Дослушать к сроку…»', null, needBook(() => openPlan(book))],
  ['motivation', 'Достижения', 'Тридцать с лишним наград: от первой книги до ста дней подряд.', 'Статистика → Достижения', null, gView('stats', '#achGrid')],
  ['motivation', 'Итоги года', 'Карточка «Ваш год в аудиокнигах», которую можно сохранить картинкой.', 'Статистика → внизу', null, gView('stats', '#yearCard')],

  ['tools', 'Склеить в M4B', 'Папка MP3 превращается в один файл M4B с главами и обложкой.', 'Правый щелчок по книге из нескольких файлов', null, null],
  ['tools', 'Экспорт и импорт настроек', 'Перенесите свои настройки на другой компьютер одним файлом.', 'Настройки → Общие', null, gSett('general')],
  ['tools', 'Горячие клавиши', 'Любое действие можно повесить на свою клавишу.', 'Настройки → Горячие клавиши', 'settings', gSett('keys')],

  ['windows', 'Темы и цвет акцента', 'Тёмная, чёрная, светлая, сепия; плеер подстраивается под цвет обложки.', 'Настройки → Внешний вид', null, gSett('look')],
  ['windows', 'Мини-плеер и трей', 'Маленькое окошко поверх остальных и управление из трея.', 'Ctrl+M', 'mini', () => api.toggleMini()],
  ['windows', 'Кнопки на панели задач', 'Пауза и перемотка в превью окна, прогресс на значке.', 'Наведите на значок Audiora на панели задач', null, null],
  ['windows', 'Полный экран', 'Только обложка, текст и звук — без отвлечений.', 'F11', 'fullscreen', () => api.setFullScreen()],
  ['windows', 'Масштаб и язык', 'Ctrl + плюс/минус меняют масштаб; интерфейс на русском, украинском и английском.', 'Настройки → Общие', 'zoomIn', gSett('general')],
];

let guideCat = 'all';
function spot(el) {
  if (!el) return;
  closeModal('guide');
  el.scrollIntoView({ block: 'center', behavior: S('animations') === false ? 'auto' : 'smooth' });
  el.classList.remove('guide-spot');
  void el.offsetWidth;
  el.classList.add('guide-spot');
  setTimeout(() => el.classList.remove('guide-spot'), 2600);
}
function openGuide() {
  guideCat = 'all';
  $('#guideSearch').value = '';
  renderGuide();
  openModal('guide');
  $('#guideSearch').focus();
}
function renderGuide() {
  const q = $('#guideSearch').value.trim().toLowerCase();
  const map = S('keymap');
  const list = GUIDE.filter(([c, title, desc, where]) => (q ? (t(title) + ' ' + t(desc) + ' ' + t(where)).toLowerCase().includes(q) : guideCat === 'all' || c === guideCat));
  $('#guideNav').innerHTML = [['all', '✦', 'Все возможности'], ...GUIDE_CATS].map(([id, icon, title]) =>
    `<button data-cat="${id}" class="${!q && guideCat === id ? 'active' : ''}"><span class="gi">${icon}</span>${esc(t(title))}<small>${id === 'all' ? GUIDE.length : GUIDE.filter((g) => g[0] === id).length}</small></button>`).join('');
  $('#guideList').innerHTML = list.map(([c, title, desc, where, key, run], i) => {
    const k = key && map[key];
    return `<article class="g-item" style="--i:${Math.min(i, 12)}">
      <div class="g-top"><h3>${esc(t(title))}</h3>${k ? `<kbd>${esc(keyLabel(k))}</kbd>` : ''}</div>
      <p>${esc(t(desc))}</p>
      <div class="g-foot"><span class="g-where">${esc(t(where))}</span>${run ? `<button class="btn sm" data-try="${GUIDE.indexOf(GUIDE.find((g) => g[1] === title))}">${esc(t('Попробовать'))}</button>` : ''}</div>
    </article>`;
  }).join('') || `<div class="set-empty">${esc(t('Ничего не найдено'))}</div>`;
  $('#guideTitle').textContent = q ? t('Поиск') : t(guideCat === 'all' ? 'Все возможности' : GUIDE_CATS.find((x) => x[0] === guideCat)[2]);
}
function initGuide() {
  $('#guideBtn').addEventListener('click', openGuide);
  $('#guideClose').addEventListener('click', () => closeModal('guide'));
  $('#guideSearch').addEventListener('input', renderGuide);
  $('#guideNav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    guideCat = b.dataset.cat;
    $('#guideSearch').value = '';
    renderGuide();
    $('#guideList').scrollTop = 0;
  });
  $('#guideList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-try]');
    if (!b) return;
    closeModal('guide');
    GUIDE[+b.dataset.try][5]();
  });
  $('#guide').addEventListener('mousedown', (e) => { if (e.target.id === 'guide') closeModal('guide'); });
  // first start of 2.0: show what's new once
  if (!lib.settings.guideSeen) {
    lib.settings.guideSeen = true;
    persistSoon();
    setTimeout(() => { if (!anyModalOpen()) openGuide(); }, 1200);
  }
}
