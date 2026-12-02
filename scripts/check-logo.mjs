#!/usr/bin/env node
/**
 * Copyright © 2024–2026 Call Game LLC. All Rights Reserved.
 *
 * Logo drift check: every inline Pickup wordmark on the site must be the app's.
 *
 * The app's canonical mark is pickup-native components/PickupLogoMark.tsx; its WORDMARK table holds
 * the numbers below (viewBox units, 148 wide). The ball is the i's dot, and the eraser paints out the
 * font's own i dot and nothing else: it was measured against both the app's DM Sans file and the
 * DM Sans this site loads from Google Fonts, so a block that drifts (or a page that stops loading
 * DM Sans) can show the font's dot beside the ball or cut the tops off the p and the c.
 *
 * If the app's WORDMARK changes, change TABLE here in the same breath, then fix every page.
 *
 *   node scripts/check-logo.mjs      # exits 1 and lists every difference
 */
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

const TABLE = {
  sm: {
    fs: 28, pad: 3, viewH: 61, cx: 21.5, cy: 6.5, r: 6, rhx: 19.3, rhy: 4.3, rh: 2,
    erase: { x: 18.2, y: 9.7, w: 6.8, h: 6.2 }, tagY: 48, tagFs: 8,
    // 148 × viewH, or index.html's phone mock: the same mark, no tagline, in a viewBox 28/22 larger
    viewBoxes: ['0 0 148 61', '0 0 188.36 56'],
  },
  md: {
    fs: 42, pad: 5, viewH: 91, cx: 32.5, cy: 10.5, r: 9, rhx: 29.2, rhy: 7.2, rh: 3,
    erase: { x: 27.9, y: 15.3, w: 9.7, h: 9.3 }, tagY: 71, tagFs: 10,
    viewBoxes: ['0 0 148 91'],
  },
};
const BG = '#070706';
const LINE = '#4dd97a';
const STOPS = [['0%', '#6ee89c'], ['50%', '#3dba5e'], ['100%', '#2a8a44']];

/** The same math as speedLines() in PickupLogoMark.tsx. */
function speedLines(cx, cy, r, wf = 0.3) {
  const ang = (-18 * Math.PI) / 180;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const gap = r * 0.4;
  const sx = cx - dx * (r + gap), sy = cy - dy * (r + gap);
  const px = -dy, py = dx;
  return [
    { ln: r * 1.1, off: -r * 0.55, op: 0.8 },
    { ln: r * 1.7, off: 0, op: 1.0 },
    { ln: r * 1.1, off: r * 0.55, op: 0.6 },
  ].map((s) => ({
    x1: sx - dx * s.ln + px * s.off, y1: sy - dy * s.ln + py * s.off,
    x2: sx + px * s.off, y2: sy + py * s.off, op: s.op, w: Math.max(1, r * wf),
  }));
}

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
const all = (svg, name) => [...svg.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map((m) => attrs(m[0]));

function checkBlock(svg, html) {
  const errs = [];
  const eq = (what, got, want, tol = 0.005) => {
    if (!(Math.abs(Number(got) - want) <= tol)) errs.push(`${what} is ${got}, want ${+want.toFixed(3)}`);
  };
  const same = (what, got, want) => {
    if (String(got ?? '').toLowerCase() !== String(want).toLowerCase()) errs.push(`${what} is ${got}, want ${want}`);
  };
  const texts = [...svg.matchAll(/<text\b[^>]*>[^<]*<\/text>/g)].map((m) => m[0]);
  const word = attrs(texts.find((t) => />pickup</.test(t)));
  const size = Number(word['font-size']) === 42 ? 'md' : Number(word['font-size']) === 28 ? 'sm' : null;
  if (!size) return [`word font-size is ${word['font-size']}, want 28 (sm) or 42 (md)`];
  const g = TABLE[size];
  const box = all(svg, 'svg')[0];

  if (!g.viewBoxes.includes(box.viewBox)) errs.push(`viewBox is "${box.viewBox}", want one of ${g.viewBoxes.join(' | ')}`);
  // Same size on the page as the app's mark: fills its width, with at most 1.5 px to spare in height.
  const [, , vbW, vbH] = (box.viewBox || '').split(/\s+/).map(Number);
  const w = Number(box.width), h = Number(box.height), scale = w / vbW;
  if (!(h >= vbH * scale - 0.01 && h <= vbH * scale + 1.5)) errs.push(`svg ${w}×${h} doesn't fit its viewBox width-first (want height ${(vbH * scale).toFixed(2)} to ${(vbH * scale + 1.5).toFixed(2)})`);

  // The type the eraser was measured for.
  if (!/^DM Sans(,|$)/.test(word['font-family'] || '')) errs.push(`word font-family is "${word['font-family']}", want DM Sans`);
  same('word font-weight', word['font-weight'], '700');
  eq('word x', word.x, 0); eq('word y', word.y, g.pad + g.fs); eq('word letter-spacing', word['letter-spacing'], -0.5);
  const tagText = texts.find((t) => /CALL GAME\./.test(t));
  if (tagText) {
    const tag = attrs(tagText);
    if (!/^DM Sans(,|$)/.test(tag['font-family'] || '')) errs.push(`tagline font-family is "${tag['font-family']}", want DM Sans`);
    same('tagline font-weight', tag['font-weight'], '500');
    eq('tagline x', tag.x, 1); eq('tagline y', tag.y, g.tagY); eq('tagline font-size', tag['font-size'], g.tagFs);
    eq('tagline letter-spacing', tag['letter-spacing'], 1.8);
  }
  // The page must load that face, or a fallback font's own i dot shows beside the ball.
  const dm = html.match(/family=DM\+Sans:([^&"']*)/);
  const weights = dm ? dm[1].split(/[;@]/).map((v) => v.split(',').pop()) : [];
  if (!weights.includes('700') || (tagText && !weights.includes('500'))) errs.push(`page doesn't load DM Sans ${tagText ? '500 and 700' : '700'} from Google Fonts`);

  const rects = all(svg, 'rect');
  if (rects.length !== 1) errs.push(`${rects.length} rects, want 1 (the eraser)`);
  else {
    const e = rects[0];
    eq('eraser x', e.x, g.erase.x); eq('eraser y', e.y, g.erase.y); eq('eraser width', e.width, g.erase.w); eq('eraser height', e.height, g.erase.h);
    same('eraser fill', e.fill, BG);
  }
  const lines = all(svg, 'line');
  const want = speedLines(g.cx, g.cy, g.r);
  if (lines.length !== 3) errs.push(`${lines.length} speed lines, want 3`);
  lines.slice(0, 3).forEach((l, i) => {
    for (const k of ['x1', 'y1', 'x2', 'y2']) eq(`line ${i + 1} ${k}`, l[k], want[i][k], 0.0051);
    eq(`line ${i + 1} stroke-width`, l['stroke-width'], want[i].w); eq(`line ${i + 1} opacity`, l.opacity ?? '1', want[i].op);
    same(`line ${i + 1} stroke`, l.stroke, LINE); same(`line ${i + 1} stroke-linecap`, l['stroke-linecap'], 'round');
  });
  const circles = all(svg, 'circle');
  if (circles.length !== 2) errs.push(`${circles.length} circles, want 2 (ball, catchlight)`);
  else {
    const [ball, light] = circles;
    eq('ball cx', ball.cx, g.cx); eq('ball cy', ball.cy, g.cy); eq('ball r', ball.r, g.r);
    eq('catchlight cx', light.cx, g.rhx); eq('catchlight cy', light.cy, g.rhy); eq('catchlight r', light.r, g.rh);
    same('catchlight fill', light.fill, 'rgba(255,255,255,0.45)');
  }
  const grad = all(svg, 'radialGradient')[0] || {};
  same('gradient', [grad.cx, grad.cy, grad.r].join(' '), '37% 32% 70%');
  same('gradient stops', all(svg, 'stop').map((s) => `${s.offset} ${s['stop-color']}`).join(', '), STOPS.map((s) => s.join(' ')).join(', '));
  return errs.map((e) => `${size}: ${e}`);
}

let blocks = 0, bad = 0;
for (const file of readdirSync(PUBLIC).filter((f) => f.endsWith('.html')).sort()) {
  const html = readFileSync(join(PUBLIC, file), 'utf8');
  for (const m of html.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/g)) {
    if (!/>pickup<\/text>/.test(m[0])) continue;
    blocks++;
    const line = html.slice(0, m.index).split('\n').length;
    const errs = checkBlock(m[0], html);
    if (errs.length) { bad++; console.error(`✗ public/${file}:${line}\n    ${errs.join('\n    ')}`); }
  }
}
if (bad) {
  console.error(`\n${bad} of ${blocks} logo blocks differ from the app's mark (pickup-native components/PickupLogoMark.tsx WORDMARK).`);
  process.exit(1);
}
console.log(`✅ Logo: all ${blocks} wordmark blocks match the app's mark.`);
