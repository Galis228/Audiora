'use strict';
// media:// — serves audio to the renderer with Range and CORS support, so that
// the Web Audio graph (equalizer, voice boost, silence skipping…) can process it.
//   media://local/<encodeURIComponent(absolute path)>
//   media://remote/<encodeURIComponent(https url)>   (podcasts, catalog streams)
const { protocol, net } = require('electron');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

const MIME = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.m4b': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac',
  '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac', '.wav': 'audio/wav',
  '.webm': 'audio/webm', '.mka': 'audio/x-matroska', '.wma': 'audio/x-ms-wma',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges' };

function registerSchemes() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true, bypassCSP: true } },
  ]);
}

async function serveLocal(file, request) {
  let st;
  try { st = await fs.promises.stat(file); } catch { return new Response('Not found', { status: 404, headers: CORS }); }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const size = st.size;
  const range = request.headers.get('range');
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? parseInt(m[1], 10) : size - parseInt(m[2], 10);
    let end = m[1] && m[2] ? parseInt(m[2], 10) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { ...CORS, 'Content-Range': `bytes */${size}` } });
    }
    const stream = Readable.toWeb(fs.createReadStream(file, { start, end }));
    return new Response(stream, {
      status: 206,
      headers: { ...CORS, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}` },
    });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), {
    status: 200,
    headers: { ...CORS, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': String(size) },
  });
}

async function serveRemote(url, request) {
  if (!/^https?:\/\//i.test(url)) return new Response('Bad url', { status: 400, headers: CORS });
  const headers = {};
  const range = request.headers.get('range');
  if (range) headers.Range = range;
  try {
    const r = await net.fetch(url, { headers, redirect: 'follow' });
    const out = new Headers(CORS);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const v = r.headers.get(h);
      if (v) out.set(h, v);
    }
    return new Response(r.body, { status: r.status, headers: out });
  } catch (e) {
    return new Response(String(e.message || e), { status: 502, headers: CORS });
  }
}

function handleProtocol() {
  protocol.handle('media', (request) => {
    const u = new URL(request.url);
    const raw = decodeURIComponent(u.pathname.replace(/^\//, ''));
    if (u.hostname === 'local') return serveLocal(raw, request);
    if (u.hostname === 'remote') return serveRemote(raw, request);
    return new Response('Unknown host', { status: 404, headers: CORS });
  });
}

module.exports = { registerSchemes, handleProtocol };
