// check:inline-css — proves the deployed site carries its CSS inline (scripts/inline-css.mjs, 12/07/2026).
// 1. The deploy actually runs the inliner: vercel.json buildCommand, and .vercelignore lets the script through.
// 2. Over every real page (in memory, nothing written): no same-origin stylesheet <link> survives, every
//    page that linked /styles.css now holds its exact bytes inline, at the link's own position.
// 3. Behavior on fixtures: an unknown same-origin sheet is reported, a page with no CSS is left alone.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { SHEETS, loadSheets, inlinePage, needsStyles, walkPages } from './inline-css.mjs';

const fails = [];
const expect = (c, m) => { if (!c) fails.push(m); };

const vj = JSON.parse(readFileSync('vercel.json', 'utf8'));
expect(vj.buildCommand === 'node scripts/inline-css.mjs --write', 'vercel.json buildCommand must be exactly "node scripts/inline-css.mjs --write"');
expect(vj.outputDirectory === '.', 'vercel.json outputDirectory must be "." (the inliner rewrites pages in place at the root; with a buildCommand Vercel otherwise looks for public/ and the deploy fails)');
const vi = readFileSync('.vercelignore', 'utf8').split('\n').map((l) => l.trim());
expect(!vi.includes('scripts/') && vi.includes('scripts/*') && vi.includes('!scripts/inline-css.mjs'), '.vercelignore must ignore scripts/* but un-ignore !scripts/inline-css.mjs (else the build cannot find it)');

const css = loadSheets('.');
const tracked = new Set(execSync("git ls-files '*.html'", { encoding: 'utf8' }).split('\n').filter(Boolean));
const pages = walkPages('.').filter((f) => tracked.has(f));
let styled = 0;
for (const f of pages) {
  const src = readFileSync(f, 'utf8');
  if (!needsStyles(src)) continue;
  const r = inlinePage(src, css);
  if (r.leftover) fails.push(`${f}: a same-origin stylesheet <link> survives inlining`);
  // Round trip: swapping each inline block back for its link must give the page back byte-for-byte
  // (the CSS is exact, in the link's own spot, and nothing else on the page changed).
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

const odd = inlinePage('<head><link rel="stylesheet" href="/new-page.css"></head>', css);
expect(odd.leftover, 'a page linking an unknown same-origin stylesheet must be reported (add it to SHEETS)');
const plain = inlinePage('<head><title>x</title></head>', css);
expect(!plain.leftover && plain.inlined === 0 && plain.html === '<head><title>x</title></head>', 'a page with no stylesheet must be left unchanged');

if (fails.length) { console.error(`FAIL check:inline-css (${fails.length}):\n  ` + fails.slice(0, 30).join('\n  ')); process.exit(1); }
console.log(`PASS check:inline-css: ${styled} pages inline /styles.css; deploy wiring present`);
