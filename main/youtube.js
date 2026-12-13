'use strict';
// YouTube audiobooks: metadata via the public watch/playlist pages, playback in
// YouTube's own embedded player inside a hidden window (nothing is downloaded).
const { BrowserWindow, session, shell } = require('electron');

const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const REFERRER = 'https://galis228.github.io/Audiora/';

function parseUrl(input) {
  const s = String(input || '').trim();
  let u;
  try { u = new URL(/^https?:/i.test(s) ? s : 'https://' + s); } catch { return null; }
  if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/i.test(u.hostname)) return null;
  const ch = /^\/(@[^/]+|channel\/UC[\w-]{22}|c\/[^/]+|user\/[^/]+)/.exec(u.pathname);
  if (ch && !u.searchParams.get('v')) return { type: 'channel', id: decodeURIComponent(ch[1]) };
  const list = u.searchParams.get('list');
  let video = u.searchParams.get('v');
  if (/youtu\.be$/i.test(u.hostname)) video = u.pathname.slice(1).split('/')[0];
  const m = /\/(?:embed|shorts|live)\/([\w-]{11})/.exec(u.pathname);
  if (m) video = m[1];
  if (list && !/^(RD|UL|LL|WL)/.test(list) && (!video || /\/playlist/.test(u.pathname))) return { type: 'playlist', id: list };
  if (video && /^[\w-]{11}$/.test(video)) return { type: 'video', id: video, list };
  if (list) return { type: 'playlist', id: list };
  return null;
}

let ytSession = null;
function getSession() {
  if (!ytSession) {
    ytSession = session.fromPartition('persist:youtube');
    ytSession.setUserAgent(DESKTOP_UA);
    // accept the cookie consent automatically (EU), so pages render data
    ytSession.cookies.set({ url: 'https://www.youtube.com', name: 'SOCS', value: 'CAI', secure: true, sameSite: 'no_restriction' }).catch(() => {});
    ytSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  }
  return ytSession;
}

function hiddenWindow() {
  const w = new BrowserWindow({
    show: false, width: 960, height: 600,
    webPreferences: { session: getSession(), sandbox: true, contextIsolation: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  // links clicked in the visible video window open in the browser, never in a new app window
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  return w;
}

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// Videos rendered on the page so far (after scrolling, YouTube appends more
// items to the DOM rather than to ytInitialData).
const DOM_VIDEOS_SCRIPT = `(() => {
  const out = [], seen = new Set();
  const parseLen = (s) => { const m = /\\d+(?::\\d{2}){1,2}/.exec(String(s || '')); return m ? m[0].split(':').reduce((a, x) => a * 60 + (+x || 0), 0) : 0; };
  document.querySelectorAll('ytd-playlist-video-renderer, ytd-video-renderer, ytd-rich-item-renderer, ytd-grid-video-renderer, yt-lockup-view-model').forEach((el) => {
    const link = el.querySelector('a[href*="watch?v="]');
    const m = link && /[?&]v=([\\w-]{11})/.exec(link.href);
    if (!m || seen.has(m[1])) return;
    seen.add(m[1]);
    const t = el.querySelector('a#video-title, a#video-title-link, .yt-lockup-metadata-view-model__title, h3 a, h3');
    const len = el.querySelector('ytd-thumbnail-overlay-time-status-renderer, .yt-badge-shape__text, .badge-shape-wiz__text, badge-shape');
    out.push({ id: m[1], title: ((t && (t.getAttribute('title') || t.textContent)) || '').trim(), duration: parseLen(len && len.textContent) });
  });
  return out;
})()`;

async function scrape(url, script, timeoutMs = 25000, opts = {}) {
  const w = hiddenWindow();
  w.webContents.setAudioMuted(true);
  const timer = setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, timeoutMs);
  try {
    await w.loadURL(url);
    for (let i = 0; i < 20; i++) {
      const r = await w.webContents.executeJavaScript(script, true).catch(() => null);
      if (r) {
        if (opts.scrollMax && r.videos) {
          // load more items by scrolling, until nothing new appears or the limit is reached
          let videos = r.videos;
          let stable = 0;
          while (videos.length < opts.scrollMax && stable < 3 && !w.isDestroyed()) {
            await w.webContents.executeJavaScript('window.scrollTo(0, document.documentElement.scrollHeight)', true).catch(() => {});
            await sleep(1200);
            const more = await w.webContents.executeJavaScript(DOM_VIDEOS_SCRIPT, true).catch(() => []);
            const known = new Set(videos.map((v) => v.id));
            const add = (more || []).filter((v) => !known.has(v.id));
            if (add.length) { videos = videos.concat(add); stable = 0; } else stable++;
          }
          r.videos = videos.slice(0, opts.scrollMax);
        }
        return r;
      }
      await sleep(500);
    }
    throw new Error('YouTube page did not return data');
  } finally {
    clearTimeout(timer);
    if (!w.isDestroyed()) w.destroy();
  }
}

const VIDEO_SCRIPT = `(() => {
  const p = window.ytInitialPlayerResponse;
  const d = p && p.videoDetails;
  if (!d) return null;
  const th = (d.thumbnail && d.thumbnail.thumbnails) || [];
  return { id: d.videoId, title: d.title, author: d.author, duration: +d.lengthSeconds || 0,
    description: d.shortDescription || '', thumb: th.length ? th[th.length - 1].url : '' };
})()`;

const CHANNEL_SCRIPT = `(() => {
  const d = window.ytInitialData;
  const md = d && d.metadata && d.metadata.channelMetadataRenderer;
  if (!md || !md.externalId) return null;
  const av = (md.avatar && md.avatar.thumbnails) || [];
  return { channelId: md.externalId, title: md.title || '', description: md.description || '', avatar: av.length ? av[av.length - 1].url : '' };
})()`;

// YouTube serves playlist items either as playlistVideoRenderer (older layout)
// or as lockupViewModel (current layout); read both.
const PLAYLIST_SCRIPT = `(() => {
  const data = window.ytInitialData;
  if (!data) return null;
  const out = [], seen = new Set();
  const txt = (t) => t ? (t.simpleText || (t.runs || []).map(r => r.text).join('') || t.content || '') : '';
  const parseLen = (s) => { const m = /\\d+(?::\\d{2}){1,2}/.exec(String(s || '')); return m ? m[0].split(':').reduce((a, x) => a * 60 + (+x || 0), 0) : 0; };
  const add = (id, title, duration) => { if (id && !seen.has(id)) { seen.add(id); out.push({ id, title, duration }); } };
  (function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 40) return;
    const r = o.playlistVideoRenderer;
    if (r && r.videoId) add(r.videoId, txt(r.title), +r.lengthSeconds || parseLen(txt(r.lengthText)));
    const l = o.lockupViewModel;
    if (l && l.contentId && (!l.contentType || l.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO')) {
      const md = l.metadata && l.metadata.lockupMetadataViewModel;
      const badge = /"thumbnailBadgeViewModel":\\{"text":"([^"]+)"/.exec(JSON.stringify(l.contentImage || {}));
      add(l.contentId, txt(md && md.title), parseLen(badge && badge[1]));
      return;
    }
    for (const k in o) walk(o[k], depth + 1);
  })(data, 0);
  if (!out.length) out.push(...${DOM_VIDEOS_SCRIPT});
  const md = (data.metadata && data.metadata.playlistMetadataRenderer) || {};
  const hdr = JSON.stringify(data.header || {});
  const owner = (/"ownerText":\\{"runs":\\[\\{"text":"([^"]+)"/.exec(hdr) || [])[1] || '';
  return out.length ? { title: md.title || '', description: md.description || '', author: owner, videos: out } : null;
})()`;

async function info(input) {
  const p = parseUrl(input);
  if (!p) throw new Error('not a YouTube link');
  if (p.type === 'video') {
    const v = await scrape(`https://www.youtube.com/watch?v=${p.id}&hl=ru`, VIDEO_SCRIPT);
    return { type: 'video', title: v.title, author: v.author, description: v.description, cover: v.thumb, videos: [v] };
  }
  if (p.type === 'channel') {
    const ch = await scrape(`https://www.youtube.com/${p.id}?hl=ru`, CHANNEL_SCRIPT);
    // every channel has an "uploads" playlist: UC… → UU…
    const uploads = 'UU' + ch.channelId.slice(2);
    const pl = await scrape(`https://www.youtube.com/playlist?list=${uploads}&hl=ru`, PLAYLIST_SCRIPT, 120000, { scrollMax: 1000 });
    return {
      type: 'channel', channelId: ch.channelId, listId: uploads, title: ch.title, author: ch.title, description: ch.description,
      cover: ch.avatar || `https://i.ytimg.com/vi/${pl.videos[0].id}/hqdefault.jpg`,
      // uploads are listed newest first; listen oldest → newest like a podcast
      videos: pl.videos.slice().reverse(),
    };
  }
  const pl = await scrape(`https://www.youtube.com/playlist?list=${p.id}&hl=ru`, PLAYLIST_SCRIPT, 120000, { scrollMax: 1000 });
  return {
    type: 'playlist', listId: p.id, title: pl.title || 'YouTube', author: pl.author, description: pl.description,
    cover: `https://i.ytimg.com/vi/${pl.videos[0].id}/hqdefault.jpg`, videos: pl.videos,
  };
}

// Search results: videos (videoRenderer) and playlists (lockupViewModel /
// playlistRenderer), with author and thumbnail for the catalog grid.
const SEARCH_SCRIPT = `(() => {
  const data = window.ytInitialData;
  if (!data) return null;
  const out = [], seen = new Set();
  const txt = (t) => t ? (t.simpleText || (t.runs || []).map(r => r.text).join('') || t.content || '') : '';
  const parseLen = (s) => { const m = /\\d+(?::\\d{2}){1,2}/.exec(String(s || '')); return m ? m[0].split(':').reduce((a, x) => a * 60 + (+x || 0), 0) : 0; };
  (function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 40) return;
    const v = o.videoRenderer;
    if (v && v.videoId && !seen.has(v.videoId)) {
      seen.add(v.videoId);
      out.push({ kind: 'video', id: v.videoId, title: txt(v.title), author: txt(v.ownerText || v.longBylineText), duration: parseLen(txt(v.lengthText)) });
      return;
    }
    const p = o.playlistRenderer;
    if (p && p.playlistId && !seen.has(p.playlistId)) {
      seen.add(p.playlistId);
      out.push({ kind: 'playlist', id: p.playlistId, title: txt(p.title), author: txt(p.shortBylineText || p.longBylineText), count: +p.videoCount || 0,
        thumb: (/"url":"(https:[^"]+)"/.exec(JSON.stringify(p.thumbnails || p.thumbnail || {})) || [])[1] || '' });
      return;
    }
    const l = o.lockupViewModel;
    if (l && l.contentId && l.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST' && !seen.has(l.contentId)) {
      seen.add(l.contentId);
      const js = JSON.stringify(l);
      const md = l.metadata && l.metadata.lockupMetadataViewModel;
      const parts = (/"metadataParts":\\[\\{"text":\\{"content":"([^"]+)"/.exec(js) || [])[1] || '';
      const badge = (/"thumbnailBadgeViewModel":\\{"text":"([^"]+)"/.exec(js) || [])[1] || '';
      out.push({ kind: 'playlist', id: l.contentId, title: txt(md && md.title), author: parts, count: parseInt(String(badge).replace(/\\D/g, ''), 10) || 0,
        thumb: (/"url":"(https:[^"]+)"/.exec(JSON.stringify(l.contentImage || {})) || [])[1] || '' });
      return;
    }
    for (const k in o) walk(o[k], depth + 1);
  })(data, 0);
  return { videos: out };
})()`;

const SEARCH_HINT = { uk: 'аудіокнига', ru: 'аудиокнига', en: 'audiobook' };

async function search({ query = '', lang = '' } = {}) {
  const hint = SEARCH_HINT[lang] || 'audiobook';
  const q = /аудіо|аудио|audio/i.test(query) ? query : `${query} ${hint}`.trim();
  const hl = lang === 'uk' ? 'uk' : lang === 'en' ? 'en' : 'ru';
  const r = await scrape(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=${hl}`, SEARCH_SCRIPT, 60000, { scrollMax: 80 });
  return r.videos
    // audiobooks are long: drop clips, trailers and shorts (unknown length is kept)
    .filter((v) => v.kind === 'playlist' || !v.duration || v.duration >= 8 * 60)
    .map((v) => ({ ...v, thumb: v.thumb || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
      url: v.kind === 'playlist' ? `https://www.youtube.com/playlist?list=${v.id}` : `https://www.youtube.com/watch?v=${v.id}` }));
}

/* ---------- player ---------- */

let player = null;
let pollTimer = null;
let current = null;   // { id, start }
let send = () => {};
let videoVisible = false;

const STATE_SCRIPT = `(() => {
  const v = document.querySelector('video');
  const err = document.querySelector('.ytp-error, .ytp-error-content');
  const ad = document.querySelector('.ad-showing');
  if (!v) return { ready: false, error: err ? (err.innerText || 'error') : '' };
  return { ready: v.readyState > 0, t: v.currentTime, d: v.duration || 0, paused: v.paused, ended: v.ended,
    rate: v.playbackRate, error: err && err.offsetParent ? (err.innerText || 'error') : '', ad: !!ad };
})()`;

function exec(js) {
  if (!player || player.isDestroyed()) return Promise.resolve(null);
  return player.webContents.executeJavaScript(js, true).catch(() => null);
}

function ensurePlayer() {
  if (player && !player.isDestroyed()) return player;
  player = hiddenWindow();
  player.setTitle('Audiora — YouTube');
  player.setMenuBarVisibility(false);
  player.on('close', (e) => { if (!player.forceClose) { e.preventDefault(); player.hide(); videoVisible = false; send('yt:video-visible', false); } });
  player.on('closed', () => { player = null; clearInterval(pollTimer); pollTimer = null; });
  return player;
}

let triedWatch = false;
async function load(id, start = 0, opts = {}) {
  const w = ensurePlayer();
  current = { id, start };
  triedWatch = !!opts.watch;
  const url = opts.watch
    ? `https://www.youtube.com/watch?v=${id}&t=${Math.floor(start)}s`
    : `https://www.youtube.com/embed/${id}?autoplay=${opts.autoplay ? 1 : 0}&start=${Math.floor(start)}&playsinline=1&rel=0&modestbranding=1&enablejsapi=0`;
  try {
    await w.loadURL(url, { httpReferrer: REFERRER, userAgent: DESKTOP_UA });
  } catch (e) {
    send('yt:state', { error: String(e.message || e) });
    return;
  }
  if (!pollTimer) pollTimer = setInterval(poll, 400);
  // wait for the <video> element, then apply start position / rate / volume
  for (let i = 0; i < 40; i++) {
    const s = await exec(STATE_SCRIPT);
    if (s && s.ready) break;
    if (s && s.error) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  await exec(`(() => { const v = document.querySelector('video'); if (!v) return;
    if (Math.abs(v.currentTime - ${start}) > 2) v.currentTime = ${start};
    v.playbackRate = ${opts.rate || 1}; v.volume = ${opts.volume ?? 1};
    ${opts.autoplay ? 'v.play().catch(() => {});' : 'v.pause();'} })()`);
}

async function poll() {
  const s = await exec(STATE_SCRIPT);
  if (!s) return;
  if (s.error && !triedWatch && current) {
    // some videos forbid embedding – fall back to the regular watch page
    triedWatch = true;
    load(current.id, current.start, { watch: true, autoplay: true });
    return;
  }
  send('yt:state', s);
}

async function command(op, val) {
  if (op === 'load') return load(val.id, val.start, val);
  if (op === 'play') return exec(`(() => { const v = document.querySelector('video'); if (v) v.play().catch(() => {}); })()`);
  if (op === 'pause') return exec(`(() => { const v = document.querySelector('video'); if (v) v.pause(); })()`);
  if (op === 'seek') return exec(`(() => { const v = document.querySelector('video'); if (v) v.currentTime = ${+val || 0}; })()`);
  if (op === 'rate') return exec(`(() => { const v = document.querySelector('video'); if (v) v.playbackRate = ${+val || 1}; })()`);
  if (op === 'volume') return exec(`(() => { const v = document.querySelector('video'); if (v) v.volume = ${Math.max(0, Math.min(1, +val))}; })()`);
  if (op === 'stop') {
    clearInterval(pollTimer); pollTimer = null; current = null;
    if (player && !player.isDestroyed()) { player.forceClose = true; player.destroy(); }
    player = null;
    return null;
  }
  if (op === 'video') {
    const w = ensurePlayer();
    videoVisible = val ?? !videoVisible;
    if (videoVisible) { w.show(); w.focus(); } else w.hide();
    send('yt:video-visible', videoVisible);
  }
  return null;
}

function init(sender) { send = sender; }
function shutdown() { command('stop'); }

module.exports = { search, info, command, init, parseUrl, shutdown };
