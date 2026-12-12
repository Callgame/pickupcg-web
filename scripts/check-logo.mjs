#!/usr/bin/env node
/**
 * Copyright © 2024–2026 Call Game LLC. All Rights Reserved.
 *
 * Logo drift check: every inline Pickup wordmark on the site must be the app's.
 *
 * The app's canonical mark is pickup-native components/PickupLogoMark.tsx (its WORDMARK table). The
 * words are outlines, not text: "pickup" (with a dotless i: the ball is its dot) and "CALL GAME." are
 * SVG paths made from the app's DM Sans by pickup-native scripts/logo/outline-wordmark.py, so the logo
 * looks the same whatever fonts load. scripts/wordmark-paths.json is that script's output
 * (`python3 scripts/logo/outline-wordmark.py --json`); every block's paths must equal it byte for byte.
 *
 * If the app's WORDMARK changes, copy the new JSON and change TABLE here in the same breath, then fix
 * every page.
 *
 *   node scripts/check-logo.mjs      # exits 1 and lists every difference
 */
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(HERE, '..', 'public');
const PATHS = JSON.parse(readFileSync(join(HERE, 'wordmark-paths.json'), 'utf8'));

const TABLE = {
  sm: {
    viewH: 61, cx: 21.5, cy: 6.5, r: 6, rhx: 19.3, rhy: 4.3, rh: 2,
    // 148 × viewH, or a phone mock (index.html had one until 2026-12): the same mark, no tagline, in a viewBox 28/22 larger
    viewBoxes: ['0 0 148 61', '0 0 188.36 56'],
  },
  md: {
    viewH: 91, cx: 32.5, cy: 10.5, r: 9, rhx: 29.2, rhy: 7.2, rh: 3,
    viewBoxes: ['0 0 148 91'],
  },
};
const LINE = '#4dd97a';
// The app's dark-theme logo colours (constants/colors.ts DARK ink and sub): every logo here sits on a
// dark background (#070706: the headers, navs, footers, the phone mock and company's mark tile).
const WORD_FILL = '#f0ece2';
const TAG_FILL = '#a39c92';
// How many logos the site carries: a page that loses its logo (or gains a copy nobody checked) fails.
// Today: company 1, delete 1, index 2 (nav, footer), pilot 1, pilot-kit 1, privacy 1,
// security 1, support 1, terms 1, venues 2 (nav, footer), work 2 (nav, footer).
const EXPECTED_BLOCKS = 14;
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

function checkBlock(svg) {
  const errs = [];
  const eq = (what, got, want, tol = 0.005) => {
    if (!(Math.abs(Number(got) - want) <= tol)) errs.push(`${what} is ${got}, want ${+want.toFixed(3)}`);
  };
  const same = (what, got, want) => {
    if (String(got ?? '').toLowerCase() !== String(want).toLowerCase()) errs.push(`${what} is ${got}, want ${want}`);
  };
  const paths = all(svg, 'path');
  const size = Object.keys(PATHS).find((k) => paths[0]?.d === PATHS[k].word);
  if (!size) return [`the first <path> isn't the app's "pickup" outline (sm or md) from scripts/wordmark-paths.json`];
  const g = TABLE[size];
  const box = all(svg, 'svg')[0];

  if (!g.viewBoxes.includes(box.viewBox)) errs.push(`viewBox is "${box.viewBox}", want one of ${g.viewBoxes.join(' | ')}`);
  // Same size on the page as the app's mark: fills its width, with at most 1.5 px to spare in height.
  const [, , vbW, vbH] = (box.viewBox || '').split(/\s+/).map(Number);
  const w = Number(box.width), h = Number(box.height), scale = w / vbW;
  if (!(h >= vbH * scale - 0.01 && h <= vbH * scale + 1.5)) errs.push(`svg ${w}×${h} doesn't fit its viewBox width-first (want height ${(vbH * scale).toFixed(2)} to ${(vbH * scale + 1.5).toFixed(2)})`);

  // The words are the app's outlines, byte for byte: no live text, nothing painted over the word.
  if (paths.length > 1 && paths[1].d !== PATHS[size].tag) errs.push('the second <path> isn\'t the app\'s "CALL GAME." outline');
  if (paths.length > 2) errs.push(`${paths.length} paths, want the word and at most the tagline`);
  same('word fill', paths[0].fill, WORD_FILL);
  if (paths.length > 1) same('tagline fill', paths[1].fill, TAG_FILL);
  if (all(svg, 'text').length) errs.push('live <text> in the logo: use the outlines');
  if (all(svg, 'rect').length) errs.push('a <rect> in the logo: nothing is painted over the outlines');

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
    // A logo block: the app's viewBox, the outline, or (an old copy) the word as live text.
    const isLogo = /<svg\b[^>]*viewBox="0 0 (148|188\.36) /.test(m[0]) || />pickup<\/text>/.test(m[0])
      || Object.values(PATHS).some((p) => m[0].includes(p.word));
    if (!isLogo) continue;
    blocks++;
    const line = html.slice(0, m.index).split('\n').length;
    const errs = checkBlock(m[0]);
    if (errs.length) { bad++; console.error(`✗ public/${file}:${line}\n    ${errs.join('\n    ')}`); }
  }
}
if (blocks !== EXPECTED_BLOCKS) {
  bad++;
  console.error(`✗ found ${blocks} logo blocks, want ${EXPECTED_BLOCKS}: a page lost its logo, or a new one needs adding to EXPECTED_BLOCKS (and checking).`);
}
if (bad) {
  console.error(`\nThe site's logos differ from the app's mark (pickup-native components/PickupLogoMark.tsx WORDMARK).`);
  process.exit(1);
}
console.log(`✅ Logo: all ${blocks} wordmark blocks match the app's mark.`);
