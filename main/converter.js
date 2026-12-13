'use strict';
// Joins the files of a book into one M4B with chapters, tags and cover (ffmpeg).
const { app } = require('electron');
const path = require('path');
const fsp = require('fs/promises');
const { spawn } = require('child_process');

function ffmpegPath() {
  let p = require('ffmpeg-static');
  if (app.isPackaged) p = p.replace('app.asar', 'app.asar.unpacked');
  return p;
}

const esc = (s) => String(s ?? '').replace(/([=;#\\\n])/g, '\\$1');

let running = null;

async function toM4b({ tracks, chapters, title, author, narrator, year, cover, output, bitrate = 64, mono = true }, onProgress) {
  if (running) throw new Error('busy');
  const tmp = await fsp.mkdtemp(path.join(app.getPath('temp'), 'audiora-m4b-'));
  try {
    const list = tracks.map((t) => `file '${t.path.replace(/'/g, "'\\''")}'`).join('\n');
    await fsp.writeFile(path.join(tmp, 'list.txt'), list, 'utf8');
    const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);
    let meta = ';FFMETADATA1\n';
    meta += `title=${esc(title)}\nalbum=${esc(title)}\nartist=${esc(author)}\nalbum_artist=${esc(author)}\n`;
    if (narrator) meta += `composer=${esc(narrator)}\n`;
    if (year) meta += `date=${esc(year)}\n`;
    meta += 'genre=Audiobook\n';
    for (let i = 0; i < chapters.length; i++) {
      const c = chapters[i];
      const start = Math.round(c.start * 1000);
      const end = Math.round((i + 1 < chapters.length ? chapters[i + 1].start : total) * 1000);
      if (end <= start) continue;
      meta += `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${start}\nEND=${end}\ntitle=${esc(c.title)}\n`;
    }
    await fsp.writeFile(path.join(tmp, 'meta.txt'), meta, 'utf8');

    const args = ['-hide_banner', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-i', path.join(tmp, 'meta.txt')];
    let coverIdx = -1;
    if (cover) { args.push('-i', cover); coverIdx = 2; }
    args.push('-map', '0:a', '-map_metadata', '1', '-map_chapters', '1');
    if (coverIdx > 0) args.push('-map', `${coverIdx}:v`, '-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
    args.push('-c:a', 'aac', '-b:a', `${bitrate}k`);
    if (mono) args.push('-ac', '1');
    args.push('-movflags', '+faststart', '-f', 'mp4', output);

    await new Promise((resolve, reject) => {
      running = spawn(ffmpegPath(), args, { windowsHide: true });
      let errTail = '';
      running.stderr.on('data', (d) => {
        const s = d.toString();
        errTail = (errTail + s).slice(-2000);
        const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s);
        if (m && total) onProgress(Math.min(0.999, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / total));
      });
      running.on('error', reject);
      running.on('close', (code) => {
        running = null;
        if (code === 0) resolve();
        else reject(new Error(code === null ? 'cancelled' : errTail.split('\n').filter(Boolean).slice(-2).join(' ')));
      });
    });
    onProgress(1);
    return output;
  } catch (e) {
    await fsp.rm(output, { force: true }).catch(() => {});
    throw e;
  } finally {
    running = null;
    await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

function cancel() { if (running) running.kill(); }

module.exports = { toM4b, cancel };
