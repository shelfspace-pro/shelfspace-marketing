// Deploy-time stylesheet inlining (12/07/2026). Vercel runs `node scripts/inline-css.mjs --write`
// as the buildCommand (vercel.json, with outputDirectory "."): every page's <link> to /styles.css, /seo-assets.css and
// /hero-motion.css becomes an inline <style> holding that file's exact bytes, in the same spot (so
// the cascade order is unchanged). The repo keeps the <link> form; only the deployed copy changes.
//
// Why: Vercel's automatic DDoS mitigation sometimes challenges a visitor (iPhones on iCloud Private
// Relay share flagged exit IPs). A challenged stylesheet comes back as a 429 HTML "Security
// Checkpoint" page that a stylesheet can't solve, so the page rendered bare (Jessa, 12/07/2026; also
// 11/09/2026). Vercel has no per-path exemption from that mitigation (system bypass is IP-only).
// With the CSS inside the page there is no second request to challenge: if the page loads, it is
// styled; if the page itself is challenged, the browser shows the checkpoint, solves it, and loads.
//
// Without --write it changes nothing. `npm run check:inline-css` (scripts/check-inline-css.mjs) runs
// the same transform in memory over every page. The script deletes itself from the deploy after a
// successful --write (it lives under scripts/, which .vercelignore otherwise keeps off the site).
import { readFileSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHEETS = [
  { file: 'styles.css', link: '<link rel="stylesheet" href="/styles.css" id="ss-css">', open: '<style id="ss-css" data-inlined="/styles.css">' },
  { file: 'seo-assets.css', link: '<link rel="stylesheet" href="/seo-assets.css">', open: '<style data-inlined="/seo-assets.css">' },
  { file: 'hero-motion.css', link: '<link rel="stylesheet" href="/hero-motion.css">', open: '<style data-inlined="/hero-motion.css">' },
];
// Any same-origin stylesheet left after the transform is a page the inliner missed: a <link> whose rel
// includes "stylesheet" and whose href is same-origin (root-relative /x.css, page-relative x.css or
// ../x.css, or absolute on shelfspace.pro / www.shelfspace.pro), or an @import of a same-origin URL.
// HTML comments are ignored. A preload (rel="preload" as="style") is not a stylesheet and is ignored.
const SITE_HOSTS = new Set(['shelfspace.pro', 'www.shelfspace.pro']);
export function isSameOrigin(href) {
  const h = href.trim();
  if (!h || /^(data|blob|javascript|mailto|tel):/i.test(h)) return false;
  const abs = h.match(/^(?:[a-z][a-z0-9+.-]*:)?\/\/([^/?#:]+)/i);
  if (abs) return SITE_HOSTS.has(abs[1].toLowerCase());
  return !/^[a-z][a-z0-9+.-]*:/i.test(h); // relative
}
function attrs(tag) {
  const out = {};
  const re = /([^\s"'<>\/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const m of tag.slice(5).matchAll(re)) { const k = m[1].toLowerCase(); if (!(k in out)) out[k] = m[2] ?? m[3] ?? m[4] ?? ''; }
  return out;
}
export function leftoverSheets(html) {
  const body = html.replace(/<!--[\s\S]*?-->/g, '');
  const found = [];
  for (const m of body.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || '').toLowerCase().split(/\s+/);
    if (rel.includes('stylesheet') && isSameOrigin(a.href || '')) found.push(m[0]);
  }
  for (const m of body.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    for (const im of m[1].replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@import\s*(?:url\(\s*)?["']?([^"')\s;]+)/gi)) if (isSameOrigin(im[1])) found.push('@import ' + im[1]);
  }
  return found;
}
const SKIP = new Set(['node_modules', '.git', 'scripts', '_pdf-source', 'marketing', '.claude', '.github', 'og-templates', '.vercel']);

export function loadSheets(root) {
  const css = {};
  for (const s of SHEETS) {
    const t = readFileSync(join(root, s.file), 'utf8');
    if (/<\/style/i.test(t)) throw new Error(`${s.file} contains "</style" and cannot be inlined`);
    if (t.length < 1000) throw new Error(`${s.file} is suspiciously small (${t.length} bytes)`);
    css[s.file] = t;
  }
  return css;
}

export function inlinePage(html, css) {
  let out = html, inlined = 0;
  for (const s of SHEETS) {
    if (!out.includes(s.link)) continue;
    out = out.split(s.link).join(s.open + css[s.file] + '</style>');
    inlined++;
  }
  return { html: out, inlined, leftover: leftoverSheets(out).length > 0 };
}

export function walkPages(root, dir = root, acc = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) && dir === root) continue;
    if (name === 'node_modules' || name === '.git') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walkPages(root, p, acc);
    else if (name.endsWith('.html')) acc.push(relative(root, p));
  }
  return acc;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  const write = process.argv.includes('--write');
  // --write rewrites every page in place and deletes this script: only ever in Vercel's cloud build copy.
  if (write && !(process.env.VERCEL === '1' && process.env.CI)) {
    console.error('inline-css: --write runs only in Vercel\'s cloud build (VERCEL=1 and CI set; a local `vercel build` sets VERCEL but not CI). It would rewrite the tracked pages here. Dry run: drop --write.');
    process.exit(1);
  }
  const css = loadSheets(root);
  const pages = walkPages(root);
  const missed = [];
  for (const f of pages) {
    const src = readFileSync(join(root, f), 'utf8');
    const r = inlinePage(src, css);
    if (r.leftover) missed.push(f);
    if (write && r.inlined) writeFileSync(join(root, f), r.html);
  }
  if (missed.length) { console.error(`inline-css FAIL: ${missed.length} page(s) still load a same-origin stylesheet:\n  ${missed.join('\n  ')}`); process.exit(1); }
  // Count what the deploy will actually serve: re-read from disk after --write, never the in-memory result.
  let withStyles = 0;
  for (const f of pages) {
    const t = write ? readFileSync(join(root, f), 'utf8') : inlinePage(readFileSync(join(root, f), 'utf8'), css).html;
    if (t.includes(SHEETS[0].open + css['styles.css'] + '</style>')) withStyles++;
    if (write && leftoverSheets(t).length) missed.push(f);
  }
  if (missed.length) { console.error(`inline-css FAIL: after writing, ${missed.length} page(s) still load a same-origin stylesheet`); process.exit(1); }
  if (withStyles < 300) { console.error(`inline-css FAIL: only ${withStyles} pages carry /styles.css inline${write ? ' on disk' : ''} (expected 300+)`); process.exit(1); }
  console.log(`inline-css: ${withStyles} pages carry /styles.css inline${write ? ' (written, re-read from disk)' : ' (dry run, nothing written)'}`);
  if (write) rmSync(fileURLToPath(import.meta.url));
}
