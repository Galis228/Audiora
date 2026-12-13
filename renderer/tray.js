'use strict';
/* global trayApi */
/* The tray popup: what is playing, playback buttons, recent books and the app commands. */
const $ = (s) => document.querySelector(s);
const PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24"><rect x="5.5" y="4" width="4.5" height="16" rx="1.2"/><rect x="14" y="4" width="4.5" height="16" rx="1.2"/></svg>';
let lastCover = null;
let lastPlaying = null;
let lastRecent = '';

document.addEventListener('click', (e) => {
  const r = e.target.closest('[data-book]');
  if (r) { trayApi.cmd('openBook', r.dataset.book); return; }
  const b = e.target.closest('[data-c]');
  if (b) trayApi.cmd(b.dataset.c);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') trayApi.cmd('hide');
  if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); trayApi.cmd('toggle'); }
});

function reportSize() { trayApi.size(Math.ceil($('#panel').getBoundingClientRect().height)); }

trayApi.onShow(() => {
  document.body.classList.remove('enter');
  void document.body.offsetWidth; // restart the entrance animation
  document.body.classList.add('enter');
});

trayApi.onState((s) => {
  const str = s.strings || {};
  const has = !!s.hasBook;
  $('#now').hidden = !has;
  $('#ctl').hidden = !has;
  $('#empty').hidden = has;
  $('#emptyText').textContent = str.empty || '';
  $('#title').textContent = s.title || '';
  $('#chapter').textContent = s.chapter || s.author || '';
  $('#fill').style.width = ((s.chapter ? s.chapterProgress : s.progress) || 0) * 100 + '%';
  if (s.playing !== lastPlaying) { lastPlaying = s.playing; $('#bPlay').innerHTML = s.playing ? PAUSE : PLAY; }
  const cover = s.coverData || '';
  if (cover !== lastCover) { lastCover = cover; $('#cover').style.backgroundImage = cover ? `url("${cover}")` : ''; }
  if (s.accent) document.documentElement.style.setProperty('--accent', s.accent);
  document.body.classList.toggle('light', s.theme === 'light');

  const recent = (s.recent || []).slice(0, 4);
  const key = JSON.stringify(recent);
  if (key !== lastRecent) {
    lastRecent = key;
    const box = $('#recent');
    box.textContent = '';
    for (const b of recent) {
      const btn = document.createElement('button');
      btn.dataset.book = b.id;
      const t = document.createElement('b');
      t.textContent = b.title;
      btn.append(t);
      if (b.author) { const a = document.createElement('small'); a.textContent = b.author; btn.append(a); }
      box.append(btn);
    }
  }
  $('#recentBox').hidden = !recent.length;
  $('#recentTitle').textContent = str.recent || '';
  $('#miniText').textContent = str.miniPlayer || '';
  $('#miniSw').classList.toggle('on', !!s.miniVisible);
  $('#showText').textContent = str.show || '';
  $('#quitText').textContent = str.quit || '';
  $('#bPrev').title = str.prevChapter || '';
  $('#bNext').title = str.nextChapter || '';
  $('#bBack').title = str.back || '';
  $('#bFwd').title = str.fwd || '';
  $('#bPlay').title = s.playing ? str.pause || '' : str.play || '';
  reportSize();
});
$('#bPlay').innerHTML = PLAY;
