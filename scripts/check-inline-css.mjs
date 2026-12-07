// check:inline-css — proves the deployed site carries its CSS inline (scripts/inline-css.mjs, 12/07/2026).
// 1. The deploy actually runs the inliner: vercel.json buildCommand + outputDirectory, and .vercelignore
//    lets the script through (negation AFTER the ignore, or it has no effect).
// 2. Over every real page (in memory): no same-origin stylesheet survives, and swapping each inline block
//    back for its link gives the page back byte-for-byte.
// 3. The WRITE path, end to end: the real script runs with --write (VERCEL=1) on a temp copy of the
//    site, and every page ON DISK must then carry the CSS inline; the script must delete itself.
// 4. The detector on fixtures: every same-origin form is reported; cross-origin, preload, comments are not.
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import ignore from 'ignore';
import { SHEETS, loadSheets, inlinePage, leftoverSheets, walkPages } from './inline-css.mjs';

const fails = [];
const expect = (c, m) => { if (!c) fails.push(m); };

// 1. wiring
const vj = JSON.parse(readFileSync('vercel.json', 'utf8'));
expect(vj.buildCommand === 'node scripts/inline-css.mjs --write', 'vercel.json buildCommand must be exactly "node scripts/inline-css.mjs --write"');
expect(vj.outputDirectory === '.', 'vercel.json outputDirectory must be "." (the inliner rewrites pages in place at the root; with a buildCommand Vercel otherwise looks for public/ and the deploy fails)');
// .vercelignore is evaluated exactly the way Vercel's build does it (@vercel/build-utils get-ignore-filter:
// the `ignore` package, gitignore rules, a leading "./" stripped from each line; vercel.json is never ignored).
const vercelFilterOf = (text) => { const f = ignore().add(text.replace(/(\n|^)\.\//g, '$1')); return (p) => (p === 'vercel.json' ? false : f.test(p).ignored); };
const vercelRulesText = readFileSync('.vercelignore', 'utf8');
const vercelIgnored = vercelFilterOf(vercelRulesText);
// The evaluator itself must model Vercel's "./" stripping: a later "./scripts/*" line re-ignores the script.
expect(vercelFilterOf(vercelRulesText + '\n./scripts/*\n')('scripts/inline-css.mjs'), 'the .vercelignore evaluator must strip a leading "./" the way Vercel does');
expect(!vercelIgnored('scripts/inline-css.mjs'), '.vercelignore must let scripts/inline-css.mjs reach the build (scripts/* then !scripts/inline-css.mjs, with nothing later re-ignoring it), or the deploy fails');
for (const f of ['scripts/check-inline-css.mjs', 'scripts/seo/check-seo.mjs', 'scripts/css-heal-snippet.mjs', 'CLAUDE.md']) expect(vercelIgnored(f), `.vercelignore must keep ${f} off the site`);
for (const f of ['index.html', 'styles.css', 'api/interest.js']) expect(!vercelIgnored(f), `.vercelignore must not drop ${f}`);

// 2. every real page, in memory
const css = loadSheets('.');
const tracked = new Set(execSync("git ls-files '*.html'", { encoding: 'utf8' }).split('\n').filter(Boolean));
const pages = walkPages('.').filter((f) => tracked.has(f));
let styled = 0;
for (const f of pages) {
  const src = readFileSync(f, 'utf8');
  const r = inlinePage(src, css);
  if (r.leftover) fails.push(`${f}: a same-origin stylesheet survives inlining: ${leftoverSheets(r.html)[0]}`);
  let back = r.html;
  for (const s of SHEETS) {
    const block = s.open + css[s.file] + '</style>';
    if (src.includes(s.link) && !r.html.includes(block)) fails.push(`${f}: ${s.file} is not inlined byte-for-byte`);
    back = back.split(block).join(s.link);
  }
  if (back !== src) fails.push(`${f}: inlining changed something besides the stylesheet links`);
  if (src.includes(SHEETS[0].link)) styled++;
}
expect(styled >= 300, `only ${styled} pages link /styles.css (expected 300+); the page walk is broken`);

// 3. the write path, on a temp copy
{
  const tmp = mkdtempSync(join(tmpdir(), 'inline-css-'));
  try {
    const files = [...tracked].filter((f) => !f.startsWith('scripts/')).concat(SHEETS.map((s) => s.file), ['scripts/inline-css.mjs']);
    for (const f of files) { mkdirSync(join(tmp, dirname(f)), { recursive: true }); copyFileSync(f, join(tmp, f)); }
    const env = { ...process.env }; delete env.VERCEL; delete env.CI;
    for (const [label, extra] of [['no VERCEL, no CI (a plain local run)', {}], ['VERCEL=1, no CI (a local `vercel build`)', { VERCEL: '1' }]]) {
      const refused = spawnSync(process.execPath, ['scripts/inline-css.mjs', '--write'], { cwd: tmp, env: { ...env, ...extra }, encoding: 'utf8' });
      expect(refused.status !== 0 && readFileSync(join(tmp, 'index.html'), 'utf8').includes(SHEETS[0].link) && existsSync(join(tmp, 'scripts/inline-css.mjs')), `--write with ${label} must refuse and leave the pages and the script alone`);
    }
    const run = spawnSync(process.execPath, ['scripts/inline-css.mjs', '--write'], { cwd: tmp, env: { ...env, VERCEL: '1', CI: '1' }, encoding: 'utf8' });
    expect(run.status === 0, `inline-css --write must exit 0 on the real site (got ${run.status}: ${(run.stderr || '').trim().slice(0, 200)})`);
    let onDisk = 0;
    for (const f of pages) {
      const t = readFileSync(join(tmp, f), 'utf8');
      if (t.includes(SHEETS[0].open + css['styles.css'] + '</style>')) onDisk++;
      if (leftoverSheets(t).length) fails.push(`${f}: after --write the page ON DISK still loads a same-origin stylesheet`);
    }
    expect(onDisk === styled, `after --write, ${onDisk} pages on disk carry /styles.css inline; expected ${styled}`);
    expect(!existsSync(join(tmp, 'scripts/inline-css.mjs')), '--write must delete the script from the deploy');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// 4. the detector
for (const tag of [
  '<link rel="stylesheet" href="/new-page.css">',
  '<link rel="stylesheet" href="seo-assets.css">',
  '<link rel="stylesheet" href="../styles.css">',
  "<link href='/x.css' rel='stylesheet'>",
  '<link rel=stylesheet href=/y.css>',
  '<link rel="stylesheet" href="https://shelfspace.pro/styles.css">',
  '<link rel="stylesheet" href="//www.shelfspace.pro/a.css">',
  '<link rel = "stylesheet" href = "/x.css">',
  '<link rel="stylesheet" href="/x.css" data-href="https://cdn.example.com/a.css">',
  '<link data-href="https://cdn.example.com/a.css" rel="stylesheet" href="/x.css">',
  '<link rel="alternate stylesheet" href="/alt.css">',
  '<style>@import url("/x.css");</style>',
  "<style>@import '../y.css';</style>",
  '<style>@import"/z.css";</style>',
]) expect(leftoverSheets(`<head>${tag}</head>`).length === 1, `a same-origin stylesheet the inliner can't match must be reported: ${tag}`);
for (const tag of [
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans">',
  '<link rel="stylesheet" href="//cdn.example.com/a.css">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '<link rel="icon" type="image/svg+xml" href="/favicon.svg">',
  '<link rel="preload" as="style" href="/styles.css">',
  '<!-- <link rel="stylesheet" href="/old.css"> -->',
  "<style>@import url('https://fonts.googleapis.com/css2?family=X');</style>",
  '<style>/* @import url(/old.css); */ body{}</style>',
]) expect(leftoverSheets(`<head>${tag}</head>`).length === 0, `a cross-origin sheet, preload, comment or non-stylesheet link must not be reported: ${tag}`);
const plain = inlinePage('<head><title>x</title></head>', css);
expect(!plain.leftover && plain.inlined === 0 && plain.html === '<head><title>x</title></head>', 'a page with no stylesheet must be left unchanged');

if (fails.length) { console.error(`FAIL check:inline-css (${fails.length}):\n  ` + fails.slice(0, 30).join('\n  ')); process.exit(1); }
console.log(`PASS check:inline-css: ${styled} pages inline /styles.css (in memory and on disk after --write); deploy wiring present`);
