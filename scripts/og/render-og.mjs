#!/usr/bin/env node
/**
 * Copyright © 2024–2026 Call Game LLC. All Rights Reserved.
 *
 * Renders the homepage share card (Open Graph / Twitter, 1200×630) from scripts/og/home.html:
 *
 *   node scripts/og/render-og.mjs      # macOS: needs Google Chrome; sips makes the JPEG
 *
 * The logo is never redrawn: the site's nav logo block is copied byte for byte from public/index.html
 * (the block scripts/check-logo.mjs already holds to the app's mark) into the card.
 * Output: public/assets/og-home-2026-12.jpg
 */
import { readFileSync, writeFileSync, mkdtempSync, statSync } from 'fs';
import { execFileSync, spawn } from 'child_process';
import { join, dirname } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = join(ROOT, 'public', 'assets', 'og-home-2026-12.jpg');

/** Screenshot over the DevTools protocol, once the web fonts have really loaded (DM Sans 900 for "Call game."). */
async function shoot(url, file) {
  const port = 9400 + Math.floor(Math.random() * 400);
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
    `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'og-chrome-'))}`, 'about:blank'], { stdio: 'ignore' });
  try {
    let wsUrl;
    for (let i = 0; i < 60 && !wsUrl; i++) {
      try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {}
      if (!wsUrl) await new Promise((r) => setTimeout(r, 150));
    }
    const ws = new WebSocket(wsUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let id = 0; const waiting = new Map();
    ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; waiting.set(i, (d) => d.error ? reject(new Error(d.error.message)) : resolve(d.result)); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    await send('Page.enable');
    await send('Page.navigate', { url });
    const ready = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
      for (let i = 0; i < 100 && document.readyState !== 'complete'; i++) await new Promise((r) => setTimeout(r, 100));
      await document.fonts.load('900 176px "DM Sans"'); await document.fonts.load('600 30px "DM Sans"'); await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode().catch(() => null)));
      return document.fonts.check('900 176px "DM Sans"') && [...document.images].every((i) => i.naturalWidth > 0); })()` });
    if (ready.result.value !== true) throw new Error('DM Sans or a photo did not load');
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
    writeFileSync(file, Buffer.from(shot.data, 'base64'));
    ws.close();
  } finally { chrome.kill('SIGKILL'); }
}

const index = readFileSync(join(ROOT, 'public', 'index.html'), 'utf8');
const logos = [...index.matchAll(/<svg\b[^>]*viewBox="0 0 148 61"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
if (!logos.length) throw new Error('no sm logo block in public/index.html');
const logo = logos[0];

const src = readFileSync(join(ROOT, 'scripts', 'og', 'home.html'), 'utf8');
if (!src.includes('<!--LOGO-->')) throw new Error('home.html lost its LOGO slot');
const html = src.replace('<!--LOGO-->', logo).split('{{ROOT}}').join('file://' + ROOT);
if (!html.includes(logo)) throw new Error('logo not copied byte for byte');

const tmp = mkdtempSync(join(tmpdir(), 'og-'));
const page = join(tmp, 'card.html'), png = join(tmp, 'card.png');
writeFileSync(page, html);
await shoot('file://' + page, png);
execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '86', png, '--out', OUT], { stdio: 'ignore' });
const dims = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', OUT], { encoding: 'utf8' }).match(/\d+/g).slice(-2).join('×');
if (dims !== '1200×630') throw new Error(`card is ${dims}, want 1200×630`);
console.log(`✅ ${OUT.replace(ROOT + '/', '')}: ${dims}, ${Math.round(statSync(OUT).size / 1024)} KB, logo = public/index.html's nav block`);
