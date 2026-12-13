'use strict';
/* global mini */
const $ = (s) => document.querySelector(s);
const PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24"><rect x="5.5" y="4" width="4.5" height="16" rx="1.2"/><rect x="14" y="4" width="4.5" height="16" rx="1.2"/></svg>';
let lastCover = null;
let lastPlaying = null;

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-c]');
  if (b) mini.cmd(b.dataset.c);
});
document.addEventListener('keydown', (e) => {
  if (e.key === ' ') { e.preventDefault(); mini.cmd('toggle'); }
  if (e.key === 'ArrowLeft') mini.cmd('back');
  if (e.key === 'ArrowRight') mini.cmd('fwd');
  if (e.key === 'Escape') mini.cmd('close');
});

mini.onState((s) => {
  $('#title').textContent = s.hasBook ? s.title : 'Audiora';
  $('#chapter').textContent = s.hasBook ? (s.chapter || s.author || '') : (s.strings?.empty || '');
  $('#fill').style.width = ((s.chapterProgress ?? s.progress ?? 0) * 100) + '%';
  if (s.playing !== lastPlaying) { lastPlaying = s.playing; $('#bPlay').innerHTML = s.playing ? PAUSE : PLAY; }
  const cover = s.coverData || '';
  if (cover !== lastCover) { lastCover = cover; $('#cover').style.backgroundImage = cover ? `url("${cover}")` : ''; }
  if (s.accent) document.documentElement.style.setProperty('--accent', s.accent);
  document.body.classList.toggle('light', s.theme === 'light');
  if (s.strings) {
    $('#bBack').title = s.strings.back; $('#bFwd').title = s.strings.fwd; $('#bPlay').title = s.strings.toggle;
    $('#bExpand').title = s.strings.expand; $('#bClose').title = s.strings.close;
  }
});
$('#bPlay').innerHTML = PLAY;
