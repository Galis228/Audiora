'use strict';
/* Every user setting lives here: the settings window, defaults and resets are generated from this schema. */

const ACCENTS = {
  amber: '#f0a63c', orange: '#f07a3c', red: '#e5534b', rose: '#e8668f', violet: '#9b7cf0',
  blue: '#4c9bf0', teal: '#2fb8a8', green: '#5cbf62', lime: '#a3c94a', gray: '#a3a7b0',
};
const FONTS = {
  system: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  rounded: '"Segoe UI Variable Display", "Nunito", "Segoe UI", system-ui, sans-serif',
  serif: 'Georgia, "Cambria", "Times New Roman", serif',
  mono: '"Cascadia Code", Consolas, "Courier New", monospace',
  verdana: 'Verdana, Tahoma, sans-serif',
};

// Keyboard actions (handlers are bound in player.js); defaults use KeyboardEvent.code-independent names.
const KEY_ACTIONS = [
  ['toggle', 'Пауза / воспроизведение', 'Space'],
  ['back', 'Перемотка назад', 'ArrowLeft'],
  ['fwd', 'Перемотка вперёд', 'ArrowRight'],
  ['prevChapter', 'Предыдущая глава', 'Ctrl+ArrowLeft'],
  ['nextChapter', 'Следующая глава', 'Ctrl+ArrowRight'],
  ['prevPhrase', 'К предыдущей фразе', 'Shift+ArrowLeft'],
  ['nextPhrase', 'К следующей фразе', 'Shift+ArrowRight'],
  ['replayPhrase', 'Переслушать фразу', 'R'],
  ['whatWas', '«Что там было?»', 'W'],
  ['speedDown', 'Медленнее', '['],
  ['speedUp', 'Быстрее', ']'],
  ['speedReset', 'Обычная скорость', '\\'],
  ['volDown', 'Тише', 'ArrowDown'],
  ['volUp', 'Громче', 'ArrowUp'],
  ['mute', 'Без звука', 'M'],
  ['bookmark', 'Закладка', 'B'],
  ['voiceBookmark', 'Голосовая закладка', 'Ctrl+B'],
  ['ab', 'Повтор A–B', 'A'],
  ['sleep', 'Таймер сна', 'T'],
  ['bedtime', 'Режим «Перед сном»', 'N'],
  ['player', 'Открыть / свернуть плеер', 'P'],
  ['fullscreen', 'Полный экран', 'F11'],
  ['mini', 'Мини-плеер', 'Ctrl+M'],
  ['palette', 'Палитра команд', 'Ctrl+K'],
  ['search', 'Поиск в библиотеке', 'Ctrl+F'],
  ['random', '«Что послушать?»', 'Ctrl+R'],
  ['zoomIn', 'Увеличить масштаб', 'Ctrl+='],
  ['zoomOut', 'Уменьшить масштаб', 'Ctrl+-'],
  ['zoomReset', 'Обычный масштаб', 'Ctrl+0'],
  ['settings', 'Настройки', 'Ctrl+,'],
];

const PLAYER_TOOLS = [
  ['speed', 'Скорость'], ['sleep', 'Таймер сна'], ['ambient', 'Фоновая атмосфера'], ['bookmark', 'Закладка'], ['whatWas', '«Что там было?»'],
  ['replay', 'Переслушать фразу'], ['ab', 'Повтор A–B'], ['bedtime', 'Перед сном'], ['fullscreen', 'Полный экран'], ['volume', 'Громкость'],
];
const SIDE_TABS = [['chapters', 'Главы'], ['bookmarks', 'Закладки'], ['text', 'Текст'], ['queue', 'Очередь'], ['about', 'О книге']];
const NAV_TABS = [['catalog', 'Каталог'], ['shelves', 'Полки и серии'], ['stats', 'Статистика'], ['wish', 'Хочу послушать']];

const SKIP_OPTS = [5, 10, 15, 20, 30, 45, 60, 90, 120, 300].map((v) => [v, v < 60 ? `${v} сек` : `${v / 60} мин`]);
const SPEED_OPTS = [0.75, 0.8, 0.9, 1, 1.1, 1.15, 1.2, 1.25, 1.3, 1.4, 1.5, 1.75, 2, 2.5, 3];

/*
  Item fields: key, type (bool|select|range|number|color|text|time|folder|keys|list|toggles|action|voices|device),
  label, desc, def, options [[value,label]], min/max/step/unit, when (key or fn → shown only if truthy)
*/
const SETTINGS = [
  { id: 'general', title: 'Общие', icon: 'gear', items: [
    { key: 'lang', type: 'select', label: 'Язык интерфейса', def: 'auto', options: [['auto', 'Как в системе'], ['ru', 'Русский'], ['uk', 'Українська'], ['en', 'English']], reload: true },
    { key: 'startView', type: 'select', label: 'При запуске открывать', def: 'library', options: [['library', 'Библиотеку'], ['player', 'Плеер с последней книгой'], ['catalog', 'Каталог'], ['stats', 'Статистику']] },
    { key: 'closeToTray', type: 'bool', label: 'При закрытии окна сворачивать в трей', desc: 'Музыка продолжит играть, выйти можно из меню значка в трее.', def: true },
    { key: 'startMini', type: 'bool', label: 'Показывать мини-плеер при сворачивании в трей', def: false },
    { key: 'confirmRemove', type: 'bool', label: 'Спрашивать перед удалением из библиотеки', def: true },
    { key: 'notifications', type: 'bool', label: 'Уведомления Windows', desc: 'Книга дослушана, скачивание завершено, цель дня выполнена, новые достижения.', def: true },
    { key: 'autoUpdate', type: 'bool', label: 'Проверять обновления автоматически', def: true },
    { key: 'updateNow', type: 'action', label: 'Обновления', action: 'checkUpdate' },
  ] },

  { id: 'look', title: 'Внешний вид', icon: 'palette', items: [
    { key: 'theme', type: 'select', label: 'Тема', def: 'system', options: [['system', 'Как в системе'], ['dark', 'Тёмная'], ['light', 'Светлая'], ['black', 'Чёрная (OLED)'], ['sepia', 'Сепия']] },
    { key: 'accent', type: 'select', label: 'Цвет акцента', def: 'amber', options: [...Object.keys(ACCENTS).map((k) => [k, { amber: 'Янтарный', orange: 'Оранжевый', red: 'Красный', rose: 'Розовый', violet: 'Фиолетовый', blue: 'Синий', teal: 'Бирюзовый', green: 'Зелёный', lime: 'Салатовый', gray: 'Серый' }[k]]), ['custom', 'Свой цвет']] },
    { key: 'accentCustom', type: 'color', label: 'Свой цвет акцента', def: '#f0a63c', when: (s) => s.accent === 'custom' },
    { key: 'accentFromCover', type: 'bool', label: 'Подстраивать цвет плеера под обложку книги', def: true },
    { key: 'customBg', type: 'color', label: 'Цвет фона', def: '', allowEmpty: true, desc: 'Оставьте пустым, чтобы использовать цвет темы.' },
    { key: 'customSurface', type: 'color', label: 'Цвет панелей и карточек', def: '', allowEmpty: true },
    { key: 'customText', type: 'color', label: 'Цвет текста', def: '', allowEmpty: true },
    { key: 'font', type: 'select', label: 'Шрифт', def: 'system', options: [['system', 'Системный (Segoe UI)'], ['rounded', 'Округлый'], ['serif', 'С засечками'], ['mono', 'Моноширинный'], ['verdana', 'Verdana'], ['custom', 'Свой…']] },
    { key: 'fontCustom', type: 'text', label: 'Название своего шрифта', def: '', when: (s) => s.font === 'custom', placeholder: 'например, Arial' },
    { key: 'fontSize', type: 'range', label: 'Размер текста', def: 14, min: 12, max: 19, step: 1, unit: 'px' },
    { key: 'zoom', type: 'range', label: 'Масштаб интерфейса', def: 100, min: 70, max: 160, step: 5, unit: '%' },
    { key: 'radius', type: 'range', label: 'Скругление углов', def: 12, min: 0, max: 24, step: 1, unit: 'px' },
    { key: 'density', type: 'select', label: 'Плотность интерфейса', def: 'normal', options: [['compact', 'Компактная'], ['normal', 'Обычная'], ['comfortable', 'Просторная']] },
    { key: 'cardSize', type: 'range', label: 'Размер обложек в библиотеке', def: 160, min: 110, max: 280, step: 10, unit: 'px' },
    { key: 'coverShape', type: 'select', label: 'Форма обложек', def: 'square', options: [['square', 'Квадратные'], ['book', 'Книжные (2:3)']] },
    { key: 'showBadges', type: 'bool', label: 'Значки на обложках (процент, длительность)', def: true },
    { key: 'showCardProgress', type: 'bool', label: 'Полоса прогресса под обложкой', def: true },
    { key: 'showAuthor', type: 'bool', label: 'Автор под названием', def: true },
    { key: 'showHero', type: 'bool', label: 'Блок «Продолжить» в библиотеке', def: true },
    { key: 'playerBg', type: 'range', label: 'Яркость размытой обложки на фоне плеера', def: 28, min: 0, max: 60, step: 2, unit: '%' },
    { key: 'visualizer', type: 'select', label: 'Визуализатор голоса', def: 'bars', options: [['off', 'Выключен'], ['bars', 'Столбики'], ['wave', 'Волна'], ['glow', 'Свечение обложки']] },
    { key: 'animations', type: 'bool', label: 'Анимации', def: true },
    { key: 'navTabs', type: 'toggles', label: 'Вкладки в верхней панели', def: { catalog: true, shelves: true, stats: true, wish: true }, options: NAV_TABS },
    { key: 'playerTools', type: 'toggles', label: 'Кнопки под плеером', def: Object.fromEntries(PLAYER_TOOLS.map(([k]) => [k, true])), options: PLAYER_TOOLS },
    { key: 'sideTabs', type: 'toggles', label: 'Вкладки боковой панели плеера', def: Object.fromEntries(SIDE_TABS.map(([k]) => [k, true])), options: SIDE_TABS },
    { key: 'barTime', type: 'bool', label: 'Время в нижней панели', def: true },
    { key: 'barSpeed', type: 'bool', label: 'Скорость в нижней панели', def: true },
    { key: 'exportTheme', type: 'action', label: 'Экспорт и импорт настроек', action: 'exportImport' },
  ] },

  { id: 'player', title: 'Воспроизведение', icon: 'play', items: [
    { key: 'back', type: 'select', label: 'Перемотка назад', def: 15, options: SKIP_OPTS, num: true },
    { key: 'fwd', type: 'select', label: 'Перемотка вперёд', def: 30, options: SKIP_OPTS, num: true },
    { key: 'holdScrub', type: 'bool', label: 'Ускоренная перемотка при удержании кнопок', def: true },
    { key: 'prevThreshold', type: 'range', label: '«Предыдущая глава» возвращает в начало текущей, если прошло больше', def: 3, min: 0, max: 30, step: 1, unit: 'сек' },
    { key: 'seekMode', type: 'select', label: 'Полоса перемотки показывает', def: 'chapter', options: [['chapter', 'Текущую главу'], ['book', 'Всю книгу']] },
    { key: 'timeRight', type: 'select', label: 'Время справа от полосы', def: 'left', options: [['left', 'Сколько осталось'], ['total', 'Общая длительность']] },
    { key: 'leftWithSpeed', type: 'bool', label: 'Учитывать скорость в оставшемся времени', def: true },
    { key: 'endClock', type: 'bool', label: 'Показывать время окончания главы и книги по часам', def: true },
    { key: 'forecast', type: 'bool', label: 'Прогноз даты окончания книги', def: true },
    { key: 'chapterMarks', type: 'bool', label: 'Метки глав на полосе прогресса книги', def: true },
    { key: 'rewindAfterPause', type: 'select', label: 'Откат после паузы', def: 2, num: true, options: [[0, 'Нет'], [1, '1 сек'], [2, '2 сек'], [3, '3 сек'], [5, '5 сек'], [10, '10 сек']] },
    { key: 'rewindAfterLong', type: 'select', label: 'Откат после долгого перерыва (больше часа)', def: 15, num: true, options: [[0, 'Нет'], [5, '5 сек'], [10, '10 сек'], [15, '15 сек'], [30, '30 сек'], [60, '1 мин']] },
    { key: 'whatWasSec', type: 'select', label: '«Что там было?» отматывает', def: 30, num: true, options: [[10, '10 сек'], [15, '15 сек'], [20, '20 сек'], [30, '30 сек'], [45, '45 сек'], [60, '1 мин']] },
    { key: 'replayRate', type: 'range', label: 'Скорость при «Переслушать фразу»', def: 0.85, min: 0.5, max: 1, step: 0.05, unit: '×' },
    { key: 'defaultSpeed', type: 'select', label: 'Скорость для новых книг', def: 1, num: true, options: SPEED_OPTS.map((v) => [v, String(v).replace('.', ',') + '×']) },
    { key: 'speedStep', type: 'select', label: 'Шаг изменения скорости', def: 0.05, num: true, options: [[0.05, '0,05×'], [0.1, '0,1×'], [0.25, '0,25×']] },
    { key: 'speedPerBook', type: 'bool', label: 'Запоминать скорость для каждой книги', def: true },
    { key: 'narratorSpeeds', type: 'list', label: 'Скорость по чтецам', desc: 'Добавляется кнопкой «Запомнить для чтеца» в окне скорости.', def: {} },
    { key: 'volumeStep', type: 'range', label: 'Шаг громкости', def: 5, min: 1, max: 20, step: 1, unit: '%' },
    { key: 'finishedAt', type: 'select', label: 'Считать книгу прослушанной, когда прослушано', def: 100, num: true, options: [[100, '100%'], [99, '99%'], [98, '98%'], [95, '95%'], [90, '90%']] },
    { key: 'onFinish', type: 'select', label: 'Когда книга закончилась', def: 'queueSeries', options: [['queueSeries', 'Включить следующую из очереди или серии'], ['queue', 'Включить следующую из очереди'], ['suggest', 'Только предложить следующую'], ['stop', 'Ничего не делать']] },
  ] },

  { id: 'sound', title: 'Звук', icon: 'sound', items: [
    { key: 'device', type: 'device', label: 'Устройство вывода', def: '' },
    { key: 'eqPreset', type: 'select', label: 'Эквалайзер', def: 'off', options: [['off', 'Выключен'], ['voice', 'Голос'], ['clarity', 'Чёткость'], ['warm', 'Тёплый'], ['bass', 'Больше басов'], ['treble', 'Больше высоких'], ['night', 'Ночной (мягкий)'], ['custom', 'Свой']] },
    { key: 'eqBands', type: 'eq', label: 'Полосы эквалайзера', def: [0, 0, 0, 0, 0], when: (s) => s.eqPreset === 'custom' },
    { key: 'voiceBoost', type: 'bool', label: 'Усиление голоса', desc: 'Делает тихие места громче, а громкие — мягче.', def: false },
    { key: 'voiceBoostAmount', type: 'range', label: 'Сила усиления', def: 50, min: 10, max: 100, step: 5, unit: '%', when: 'voiceBoost' },
    { key: 'normalize', type: 'bool', label: 'Выравнивать громкость между файлами', def: true },
    { key: 'skipSilence', type: 'bool', label: 'Пропускать тишину', desc: 'Паузы в записи проигрываются быстрее.', def: false },
    { key: 'silenceThreshold', type: 'range', label: 'Что считать тишиной', def: 50, min: 10, max: 100, step: 5, unit: '%', when: 'skipSilence' },
    { key: 'silenceMin', type: 'range', label: 'Минимальная длина паузы', def: 0.35, min: 0.15, max: 1.5, step: 0.05, unit: 'сек', when: 'skipSilence' },
    { key: 'fadeIn', type: 'bool', label: 'Плавное начало', def: true },
    { key: 'fadeInSec', type: 'range', label: 'Длительность нарастания', def: 1.5, min: 0.3, max: 5, step: 0.1, unit: 'сек', when: 'fadeIn' },
    { key: 'ambient', type: 'select', label: 'Фоновая атмосфера', desc: 'Тихий звук под голос чтеца. Создаётся прямо в приложении, ничего не скачивается.', def: 'off', options: [['off', 'Без фона'], ['rain', 'Дождь'], ['fire', 'Камин'], ['train', 'Поезд'], ['sea', 'Море'], ['forest', 'Лес']] },
    { key: 'ambientVolume', type: 'range', label: 'Громкость фона', def: 30, min: 5, max: 100, step: 5, unit: '%', when: (s) => s.ambient !== 'off' },
    { key: 'ambientWithBook', type: 'bool', label: 'Фон только во время воспроизведения', desc: 'Выключите, чтобы фон звучал всегда, пока открыта Audiora.', def: true, when: (s) => s.ambient !== 'off' },
    { key: 'spatial', type: 'select', label: '«Голос в комнате» (для наушников)', desc: 'Голос звучит перед вами, а не «внутри головы». Меньше устают уши на долгих книгах.', def: 'off', options: [['off', 'Выключено'], ['front', 'Голос перед вами'], ['room', 'Небольшая комната'], ['hall', 'Просторный зал']] },
    { key: 'spatialAmount', type: 'range', label: 'Сила эффекта', def: 60, min: 10, max: 100, step: 5, unit: '%', when: (s) => s.spatial !== 'off' },
    { key: 'mono', type: 'bool', label: 'Моно (удобно с одним наушником)', def: false },
    { key: 'balance', type: 'range', label: 'Баланс левый — правый', def: 0, min: -100, max: 100, step: 5, unit: '' },
    { key: 'maxVolume', type: 'range', label: 'Предел громкости', def: 100, min: 100, max: 200, step: 10, unit: '%', desc: 'Больше 100% — дополнительное усиление для очень тихих записей.' },
  ] },

  { id: 'sleep', title: 'Таймер сна', icon: 'moon', items: [
    { key: 'sleepDefault', type: 'select', label: 'Таймер по умолчанию', def: 30, num: true, options: [[5, '5 мин'], [10, '10 мин'], [15, '15 мин'], [20, '20 мин'], [30, '30 мин'], [45, '45 мин'], [60, '1 час'], [90, '1,5 часа'], [120, '2 часа']] },
    { key: 'sleepFade', type: 'range', label: 'Плавное затухание', def: 10, min: 0, max: 60, step: 1, unit: 'сек' },
    { key: 'sleepChime', type: 'bool', label: 'Мягкий сигнал за минуту до конца', def: true },
    { key: 'sleepExtend', type: 'bool', label: 'Продлевать таймер, если вы двигаете мышью или нажимаете клавиши', def: true },
    { key: 'sleepBookmark', type: 'bool', label: 'Ставить закладку «Где я уснул»', def: true },
    { key: 'sleepAuto', type: 'bool', label: 'Включать таймер автоматически вечером', def: false },
    { key: 'sleepAutoFrom', type: 'time', label: 'С какого времени', def: '22:00', when: 'sleepAuto' },
    { key: 'sleepAutoTo', type: 'time', label: 'До какого времени', def: '05:00', when: 'sleepAuto' },
    { key: 'sleepAutoMin', type: 'select', label: 'Длительность автотаймера', def: 30, num: true, options: [[15, '15 мин'], [20, '20 мин'], [30, '30 мин'], [45, '45 мин'], [60, '1 час']], when: 'sleepAuto' },
    { key: 'bedVolume', type: 'range', label: '«Перед сном»: громкость', def: 70, min: 20, max: 100, step: 5, unit: '%' },
    { key: 'bedSpeed', type: 'range', label: '«Перед сном»: замедление', def: 0.1, min: 0, max: 0.5, step: 0.05, unit: '×' },
    { key: 'bedTimer', type: 'select', label: '«Перед сном»: таймер', def: 30, num: true, options: [[0, 'Не включать'], [15, '15 мин'], [20, '20 мин'], [30, '30 мин'], [45, '45 мин'], [60, '1 час']] },
    { key: 'bedDim', type: 'range', label: '«Перед сном»: затемнение экрана', def: 80, min: 0, max: 95, step: 5, unit: '%' },
  ] },

  { id: 'autopause', title: 'Автопауза', icon: 'pause', items: [
    { key: 'pauseOnCall', type: 'bool', label: 'Пауза во время звонка', desc: 'Когда Teams, Zoom, Discord или другая программа включает микрофон.', def: true },
    { key: 'resumeAfterCall', type: 'bool', label: 'Продолжать после звонка', def: true, when: 'pauseOnCall' },
    { key: 'pauseOnVoice', type: 'bool', label: 'Пауза, когда рядом кто-то говорит', desc: 'Слушает микрофон компьютера, только пока идёт воспроизведение. Звук никуда не записывается и не отправляется.', def: false },
    { key: 'voiceSensitivity', type: 'range', label: 'Чувствительность', def: 50, min: 10, max: 100, step: 5, unit: '%', when: 'pauseOnVoice' },
    { key: 'resumeAfterVoice', type: 'bool', label: 'Продолжать, когда разговор закончился', def: true, when: 'pauseOnVoice' },
    { key: 'pauseOnUnplug', type: 'bool', label: 'Пауза при отключении наушников', def: true },
    { key: 'pauseOnLock', type: 'bool', label: 'Пауза при блокировке Windows (Win+L)', def: false },
  ] },

  { id: 'library', title: 'Библиотека', icon: 'book', items: [
    { key: 'libraryDir', type: 'folder', label: 'Папка для скачанных и распакованных книг', def: '' },
    { key: 'watch', type: 'bool', label: 'Следить за папками библиотеки', desc: 'Новые книги появятся сами, удалённые будут отмечены.', def: true },
    { key: 'watchFolders', type: 'folders', label: 'Папки библиотеки', def: [] },
    { key: 'autoCovers', type: 'bool', label: 'Искать обложку в интернете, если её нет', def: false },
    { key: 'defaultView', type: 'select', label: 'Вид библиотеки', def: 'grid', options: [['grid', 'Плитки'], ['list', 'Список']] },
    { key: 'sort', type: 'select', label: 'Сортировка', def: 'recent', options: [['recent', 'Недавние'], ['added', 'Добавленные'], ['title', 'По названию'], ['author', 'По автору'], ['progress', 'По прогрессу'], ['length', 'По длительности'], ['left', 'По оставшемуся времени']] },
    { key: 'hideFinished', type: 'bool', label: 'Скрывать прослушанные книги', def: false },
    { key: 'duplicates', type: 'action', label: 'Поиск дубликатов', action: 'duplicates' },
  ] },

  { id: 'stats', title: 'Статистика', icon: 'chart', items: [
    { key: 'goal', type: 'select', label: 'Цель на день', def: 30, num: true, options: [[0, 'Без цели'], [10, '10 мин'], [15, '15 мин'], [20, '20 мин'], [30, '30 мин'], [45, '45 мин'], [60, '1 час'], [90, '1,5 часа'], [120, '2 часа']] },
    { key: 'goalReminder', type: 'bool', label: 'Напоминать, если цель не выполнена', def: false },
    { key: 'goalReminderAt', type: 'time', label: 'Во сколько напоминать', def: '20:00', when: 'goalReminder' },
    { key: 'weekMonday', type: 'bool', label: 'Неделя начинается с понедельника', def: true },
    { key: 'resetStats', type: 'action', label: 'Сбросить статистику', action: 'resetStats', danger: true },
  ] },

  { id: 'tts', title: 'Озвучка текста', icon: 'text', items: [
    { key: 'ttsVoice_uk', type: 'voices', lang: 'uk', label: 'Голос для украинских книг', def: '' },
    { key: 'ttsVoice_ru', type: 'voices', lang: 'ru', label: 'Голос для русских книг', def: '' },
    { key: 'ttsVoice_en', type: 'voices', lang: 'en', label: 'Голос для английских книг', def: '' },
    { key: 'ttsVoice_other', type: 'voices', lang: '', label: 'Голос для остальных книг', def: '' },
    { key: 'ttsPitch', type: 'range', label: 'Высота голоса', def: 1, min: 0.5, max: 1.5, step: 0.05, unit: '' },
    { key: 'ttsParaPause', type: 'range', label: 'Пауза между абзацами', def: 350, min: 0, max: 2000, step: 50, unit: 'мс' },
    { key: 'ttsTitles', type: 'bool', label: 'Читать названия глав', def: true },
    { key: 'ttsHelp', type: 'action', label: 'Как добавить голоса Windows', action: 'ttsHelp' },
  ] },

  { id: 'online', title: 'Интернет', icon: 'globe', items: [
    { key: 'catalogLang', type: 'select', label: 'Язык каталога по умолчанию', def: 'auto', options: [['auto', 'Как язык интерфейса'], ['', 'Все языки'], ['uk', 'Українська'], ['ru', 'Русский'], ['en', 'English']] },
    { key: 'catalogSource', type: 'select', label: 'Источник каталога', def: 'librivox', options: [['librivox', 'LibriVox'], ['archive', 'Весь Internet Archive'], ['youtube', 'YouTube']] },
    { key: 'ytVideo', type: 'bool', label: 'Показывать окно с видео YouTube', def: false },
    { key: 'ytAccount', type: 'action', label: 'Аккаунт YouTube', desc: 'Войдите в свой аккаунт, и плеер будет играть от вашего имени. С подпиской YouTube Premium рекламы не будет.', action: 'ytAccount' },
    { key: 'ytLowData', type: 'bool', label: 'Экономить трафик на YouTube', desc: 'Видео грузится в 360p, звук — в обычном качестве. Выключите, чтобы YouTube сам выбирал качество.', def: true },
    { key: 'feedRefresh', type: 'select', label: 'Проверять новые выпуски подкастов и каналов', def: 360, num: true, options: [[0, 'Только вручную'], [60, 'Каждый час'], [360, 'Каждые 6 часов'], [1440, 'Раз в день']] },
  ] },

  { id: 'keys', title: 'Горячие клавиши', icon: 'keyboard', items: [
    { key: 'keymap', type: 'keys', label: 'Сочетания клавиш', def: Object.fromEntries(KEY_ACTIONS.map(([a, , k]) => [a, k])) },
    { key: 'wheelVolume', type: 'bool', label: 'Колесо мыши над громкостью меняет громкость', def: true },
    { key: 'wheelSpeed', type: 'bool', label: 'Колесо мыши над скоростью меняет скорость', def: true },
    { key: 'wheelSeek', type: 'bool', label: 'Колесо мыши над полосой перемотки перематывает', def: true },
  ] },
];

const SETTINGS_INDEX = new Map(SETTINGS.flatMap((s) => s.items.map((i) => [i.key, i])));
const DEFAULTS = Object.fromEntries([...SETTINGS_INDEX].filter(([, i]) => i.type !== 'action').map(([k, i]) => [k, i.def]));

/* ---------- layout of the settings window: short intros, groups and the "advanced" fold ---------- */
const SECTION_DESC = {
  general: 'Язык, поведение окна, обновления и перенос настроек.',
  look: 'Тема, цвета, шрифты и что показывать на экране.',
  player: 'Перемотка, время, скорость и что происходит в конце книги.',
  sound: 'Эквалайзер, голос, тишина, фон и объёмный звук.',
  sleep: 'Таймер сна и режим «Перед сном».',
  autopause: 'Когда Audiora сама ставит книгу на паузу.',
  library: 'Папки с книгами и как они показываются.',
  stats: 'Цель на день и напоминания.',
  tts: 'Голоса Windows для чтения EPUB, FB2 и TXT.',
  online: 'Каталог бесплатных книг, YouTube и подкасты.',
  keys: 'Нажмите на сочетание, а затем на новые клавиши.',
};
const SETTINGS_GROUPS = {
  general: [['Запуск и язык', ['lang', 'startView']], ['Окно', ['closeToTray', 'startMini']], ['Уведомления', ['notifications', 'confirmRemove']], ['Обновления', ['autoUpdate', 'updateNow']], ['Перенос на другой компьютер', ['exportTheme']]],
  look: [['Тема и цвет', ['theme', 'accent', 'accentCustom', 'accentFromCover']], ['Текст и масштаб', ['font', 'fontCustom', 'fontSize', 'zoom', 'density']], ['Библиотека', ['cardSize', 'coverShape', 'showBadges', 'showCardProgress', 'showAuthor', 'showHero']], ['Плеер', ['visualizer', 'playerBg', 'animations', 'barTime', 'barSpeed']], ['Свои цвета', ['customBg', 'customSurface', 'customText', 'radius']], ['Что показывать', ['navTabs', 'playerTools', 'sideTabs']]],
  player: [['Перемотка', ['back', 'fwd', 'holdScrub', 'whatWasSec', 'prevThreshold', 'replayRate']], ['Время и прогресс', ['seekMode', 'timeRight', 'endClock', 'forecast', 'chapterMarks', 'leftWithSpeed']], ['Скорость', ['defaultSpeed', 'speedPerBook', 'narratorSpeeds', 'speedStep']], ['Конец книги', ['onFinish', 'finishedAt']], ['Откат и громкость', ['rewindAfterPause', 'rewindAfterLong', 'volumeStep']]],
  sound: [['Вывод', ['device', 'mono']], ['Голос', ['eqPreset', 'eqBands', 'voiceBoost', 'voiceBoostAmount', 'normalize']], ['Тишина', ['skipSilence', 'silenceThreshold', 'silenceMin']], ['Атмосфера и пространство', ['ambient', 'ambientVolume', 'ambientWithBook', 'spatial', 'spatialAmount']], ['Тонкая настройка', ['fadeIn', 'fadeInSec', 'balance', 'maxVolume']]],
  sleep: [['Таймер', ['sleepDefault', 'sleepFade', 'sleepChime', 'sleepExtend', 'sleepBookmark']], ['Автотаймер по вечерам', ['sleepAuto', 'sleepAutoFrom', 'sleepAutoTo', 'sleepAutoMin']], ['Режим «Перед сном»', ['bedTimer', 'bedVolume', 'bedSpeed', 'bedDim']]],
  autopause: [['Звонки', ['pauseOnCall', 'resumeAfterCall']], ['Разговор рядом', ['pauseOnVoice', 'voiceSensitivity', 'resumeAfterVoice']], ['Наушники и компьютер', ['pauseOnUnplug', 'pauseOnLock']]],
  library: [['Папки', ['watchFolders', 'watch', 'libraryDir']], ['Отображение', ['defaultView', 'sort', 'hideFinished']], ['Обслуживание', ['autoCovers', 'duplicates']]],
  stats: [['Цель дня', ['goal', 'goalReminder', 'goalReminderAt']], ['Календарь', ['weekMonday']], ['Данные', ['resetStats']]],
  tts: [['Голоса', ['ttsVoice_uk', 'ttsVoice_ru', 'ttsVoice_en', 'ttsVoice_other', 'ttsHelp']], ['Чтение', ['ttsTitles', 'ttsParaPause', 'ttsPitch']]],
  online: [['Каталог', ['catalogLang', 'catalogSource']], ['YouTube и подкасты', ['feedRefresh', 'ytAccount', 'ytVideo', 'ytLowData']]],
  keys: [['Клавиатура', ['keymap']], ['Колесо мыши', ['wheelVolume', 'wheelSpeed', 'wheelSeek']]],
};
/* groups that start folded under «Дополнительно» */
const ADVANCED_GROUPS = new Set(['Свои цвета', 'Что показывать', 'Откат и громкость', 'Тонкая настройка', 'Данные']);
(() => {
  const look = SETTINGS.find((s) => s.id === 'look');
  const ex = look.items.findIndex((i) => i.key === 'exportTheme');
  if (ex >= 0) SETTINGS.find((s) => s.id === 'general').items.push(...look.items.splice(ex, 1));
  for (const sec of SETTINGS) {
    sec.desc = SECTION_DESC[sec.id];
    const order = [];
    for (const [g, keys] of SETTINGS_GROUPS[sec.id] || []) for (const k of keys) {
      const it = sec.items.find((i) => i.key === k);
      if (it) { it.group = g; it.adv = ADVANCED_GROUPS.has(g); order.push(it); }
    }
    sec.items = [...order, ...sec.items.filter((i) => !order.includes(i))];
  }
})();
