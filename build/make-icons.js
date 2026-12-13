#!/usr/bin/env node
'use strict';
/* Renders the tray and taskbar-thumbnail icons into assets/ (16 px and @2x 32 px).
   Run once with: node build/make-icons.js   (needs Playwright with Chromium). */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const AMBER = '#f0a63c';
const stroke = (d, color = '#ffffff', w = 2) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const fill = (d, color = '#ffffff') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${color}">${d}</svg>`;

const ICONS = {
  // headphones on a warm amber disc: readable on both light and dark taskbars
  tray: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11.5" fill="${AMBER}"/><g fill="none" stroke="#1c1a24" stroke-width="2.2" stroke-linecap="round"><path d="M6 14v-1.5a6 6 0 0 1 12 0V14"/></g><rect x="4.6" y="13" width="3.6" height="5.6" rx="1.4" fill="#1c1a24"/><rect x="15.8" y="13" width="3.6" height="5.6" rx="1.4" fill="#1c1a24"/></svg>`,
  'thumb-prev': fill('<path d="M6 5h2.2v14H6zM19 5.6v12.8c0 .8-.9 1.3-1.6.8L9 13a1.2 1.2 0 0 1 0-2l8.4-6.2c.7-.5 1.6 0 1.6.8z"/>'),
  'thumb-next': fill('<path d="M15.8 5H18v14h-2.2zM5 5.6v12.8c0 .8.9 1.3 1.6.8L15 13a1.2 1.2 0 0 0 0-2L6.6 4.8C5.9 4.3 5 4.8 5 5.6z"/>'),
  'thumb-play': fill('<path d="M7 4.8v14.4c0 .9 1 1.4 1.7.9l10.2-7.2a1.1 1.1 0 0 0 0-1.8L8.7 3.9C8 3.4 7 3.9 7 4.8z"/>'),
  'thumb-pause': fill('<rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/>'),
  'thumb-back': stroke('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M14 9l-3.5 3 3.5 3"/>', '#ffffff', 2.2),
  'thumb-fwd': stroke('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4h-4"/><path d="M10 9l3.5 3-3.5 3"/>', '#ffffff', 2.2),
};

(async () => {
  const out = path.join(__dirname, '..', 'assets');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, svg] of Object.entries(ICONS)) {
    for (const [size, suffix] of [[16, ''], [32, '@2x']]) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
      await page.screenshot({ path: path.join(out, `${name}${suffix}.png`), omitBackground: true });
    }
  }
  await browser.close();
  console.log('icons written to', out);
})();
