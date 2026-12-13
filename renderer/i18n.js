'use strict';
/* Interface languages. Russian strings are the keys; UK/EN translations live in i18n-dict.js. */

let LANG = 'ru';
let LOCALE = 'ru-RU';
const LANGS = { ru: 'Русский', uk: 'Українська', en: 'English' };
const LOCALES = { ru: 'ru-RU', uk: 'uk-UA', en: 'en-GB' };

function setLang(lang) {
  LANG = LANGS[lang] ? lang : 'ru';
  LOCALE = LOCALES[LANG];
  document.documentElement.lang = LANG;
}

function detectLang(systemLocale) {
  const l = String(systemLocale || navigator.language || 'ru').toLowerCase();
  if (l.startsWith('uk')) return 'uk';
  if (l.startsWith('ru') || l.startsWith('be') || l.startsWith('kk')) return 'ru';
  return 'en';
}

function t(key, vars) {
  let s = key;
  if (LANG !== 'ru') {
    const tr = (typeof I18N !== 'undefined' && I18N[key]) || null;
    if (tr && tr[LANG]) s = tr[LANG];
  }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return s;
}

// Plural forms: tp(n, ['книга', 'книги', 'книг']) – RU/UK rules; EN uses [one, other].
function plural(n, forms) {
  n = Math.abs(n);
  if (LANG === 'en') return n === 1 ? forms[0] : forms[forms.length - 1];
  const n10 = n % 10, n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
  return forms[2];
}
const PLURALS = {
  book: { ru: ['книга', 'книги', 'книг'], uk: ['книга', 'книги', 'книг'], en: ['book', 'books'] },
  chapter: { ru: ['глава', 'главы', 'глав'], uk: ['розділ', 'розділи', 'розділів'], en: ['chapter', 'chapters'] },
  day: { ru: ['день', 'дня', 'дней'], uk: ['день', 'дні', 'днів'], en: ['day', 'days'] },
  hour: { ru: ['час', 'часа', 'часов'], uk: ['година', 'години', 'годин'], en: ['hour', 'hours'] },
  episode: { ru: ['выпуск', 'выпуска', 'выпусков'], uk: ['випуск', 'випуски', 'випусків'], en: ['episode', 'episodes'] },
  chapter: { ru: ['глава', 'главы', 'глав'], uk: ['розділ', 'розділи', 'розділів'], en: ['chapter', 'chapters'] },
};
const pl = (n, word) => `${n} ${plural(n, PLURALS[word][LANG])}`;

// Translates static markup: text nodes and title/placeholder/aria-label attributes.
function applyI18n(root = document.body) {
  if (LANG === 'ru') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue;
    const key = raw.trim();
    if (!key || !/[а-яёіїєґ]/i.test(key)) continue;
    const tr = t(key);
    if (tr !== key) n.nodeValue = raw.replace(key, tr);
  }
  root.querySelectorAll('[title],[placeholder],[aria-label],[data-tip]').forEach((el) => {
    for (const a of ['title', 'placeholder', 'aria-label', 'data-tip']) {
      const v = el.getAttribute(a);
      if (v && /[а-яёіїєґ]/i.test(v)) el.setAttribute(a, t(v));
    }
  });
  root.querySelectorAll('option').forEach((o) => {
    const v = o.textContent.trim();
    if (/[а-яёіїєґ]/i.test(v)) o.textContent = t(v);
  });
}
