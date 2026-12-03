// Builds the solution pages (keyword pages, 12/03/2026) from scripts/solutions/content.mjs.
//   node scripts/build-solutions.mjs
// The page shell (head CSS, nav, footer) is read from custom-software.html at build time, so a
// sitewide nav/footer sweep reaches these pages too: sweep, then re-run this script.
// Never hand-edit a generated page; edit content.mjs and rebuild.
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PAGES, LABELS } from "./solutions/content.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = readFileSync(join(ROOT, "custom-software.html"), "utf8");
const cut = (a, b) => {
  const i = SRC.indexOf(a), j = b ? SRC.indexOf(b, i) : SRC.length;
  if (i < 0 || j < 0) throw new Error(`shell marker missing: ${a} / ${b}`);
  return SRC.slice(i, j);
};
const HEAD_TOP = SRC.slice(0, SRC.indexOf("<title>"));
const HEAD_ASSETS = cut('<meta name="apple-mobile-web-app-title"', '<script type="application/ld+json">');
const HEAD_END_NAV = cut("<script>window.si=", "<!-- PAGE HERO -->");
const BLOCKS_CSS = cut("<style>\n/* CS BUILDING BLOCKS", "<!-- FOOTER -->");
const FOOTER = cut("<!-- FOOTER -->");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const strip = (h) => h.replace(/<[^>]+>/g, "");
const ARROW = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
const ARROW18 = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
const MICRO = "30 minutes with Chris. See how it would run for your business.";

const P = {
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  exit: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  pulse: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/>',
  bars: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  receipt: '<path d="M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7-3-2-3 2-3-2-3 2z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/>',
  coins: '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  alert: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22 6 12 13 2 6"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  map: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="6" x2="9" y2="6.01"/><line x1="15" y1="6" x2="15" y2="6.01"/><line x1="9" y1="10" x2="9" y2="10.01"/><line x1="15" y1="10" x2="15" y2="10.01"/><path d="M9 22v-4h6v4"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[n] || P.check}</svg>`;
const DONE = new Set(["Ready", "Done", "OK", "Live", "Read", "Caught", "Saved", "Sent", "Logged", "Set", "Built", "Answer", "Auto"]);
const delay = (i) => (i % 3 ? ` reveal-delay-${i % 3}` : "");

function heroStage(p) {
  const scenes = p.scenes.map((sc, i) => {
    const pills = `<span class="hm-pstack"><span class="hm-pill wait">${sc.pills[0]}</span><span class="hm-pill sent" data-at="1400">${sc.pills[1]}</span><span class="hm-pill paid" data-at="3000">${sc.pills[2]}</span></span>`;
    let body;
    if (sc.rows) {
      const at = [300, 1100, 1900];
      body = `<div class="hm-q">${sc.rows.map((r, k) => `<div class="hm-qrow hm-r" data-at="${at[k]}"><span class="v">${r[0]}<small>${r[1]}</small></span><span class="a">${r[2]}</span><span class="hm-pill ${DONE.has(r[3]) ? "paid" : "chk"}">${r[3]}</span></div>`).join("")}</div>
            <div class="hm-result" data-at="2600"><div><b>${sc.result[0]}</b><small>${sc.result[1]}</small></div><div class="hm-big">${sc.result[2]}</div></div>`;
    } else {
      const at = [600, 1800, 2800];
      body = `<div class="hm-feed">${sc.feed.map((e, k) => `<div class="hm-ev" data-at="${at[k]}"><i></i>${e}</div>`).join("")}</div>
            <div class="hm-paidbar" data-at="3500"><div><b style="font-size:13px;">${sc.bar[0]}</b></div><div class="hm-big">${sc.bar[1]}</div></div>`;
    }
    return `<div class="hm-scene${i ? "" : " on"}">
            <div class="hm-title"><b>${sc.title}</b>${pills}</div>
            ${body}
          </div>`;
  }).join("\n          ");
  const tabs = p.scenes.map((sc, i) => `<span class="hm-tab${i ? "" : " on"}" data-s="${i}">${sc.tab}</span>`).join("");
  return `<div class="hm-stage" data-price-note="example" data-engine data-ms="6800" aria-label="Animated example: ${esc(strip(p.lede))}">
      <div class="hm-glow"></div>
      <div class="hm-window" aria-hidden="true">
        <div class="hm-chrome"><i></i><i></i><i></i>
          <div class="hm-tabs">${tabs}</div>
        </div>
        <div class="hm-scenes">
          ${scenes}
        </div>
        <div class="hm-progress"><i></i></div>
      </div>
      <div class="hm-caption">Illustration with example data</div>
    </div>`;
}

function page(p) {
  const url = `https://shelfspace.pro/${p.slug}`;
  const meta = `<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ShelfSpace">
<meta property="og:locale" content="en_US">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:image" content="https://shelfspace.pro/og-image-v8.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.title)}">
<meta name="twitter:description" content="${esc(p.desc)}">
<meta name="twitter:image" content="https://shelfspace.pro/og-image-v8.png">
`;
  const ld = [
    { "@context": "https://schema.org", "@type": "Service", name: `ShelfSpace ${p.serviceType}`, serviceType: p.serviceType,
      provider: { "@type": "Organization", name: "ShelfSpace", url: "https://shelfspace.pro" }, areaServed: "US", description: p.desc, url },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: p.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: strip(a) } })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://shelfspace.pro/" },
      { "@type": "ListItem", position: 2, name: "What we build", item: "https://shelfspace.pro/custom-software" },
      { "@type": "ListItem", position: 3, name: p.crumb, item: url } ] },
  ].map((o) => `<script type="application/ld+json">\n${JSON.stringify(o, null, 2)}\n</script>\n`).join("");

  const body = `<!-- PAGE HERO -->
<!-- GENERATED by scripts/build-solutions.mjs from scripts/solutions/content.mjs. Do not hand-edit. -->
<div class="page-hero page-hero--motion">
  <div class="hero-bg-gradient"></div>
  <div class="hero-bg-gradient-2"></div>
  <div class="hero-grid-lines"></div>
  <div class="lp-split">
  <div class="hero-text--solo lp-text">
    <div class="aud-badge aud-vendor">${p.badge}</div>
    <div class="section-label">${p.label.replace("·", "&middot;")}</div>
    <h1 class="hero-h1">${p.h1}</h1>
    <p class="hero-lede">${p.lede}</p>
    <div class="hero-actions-centered">
      <span class="cta-stack"><a href="/contact?cta=${p.slug}-hero" class="btn-primary">Schedule a call ${ARROW}</a><span class="cta-micro">${MICRO}</span></span>
    </div>
    <div class="hero-trust">
      <span>${p.trust || "Built and run in production · Operator, not an agency"}</span>
    </div>
  </div>
    ${heroStage(p)}
  </div>
</div>

<section class="ac-vs-sec" id="sol-problem">
  <div class="ac-head reveal">
    <div class="ac-eyebrow">${p.pains.eyebrow}</div>
    <h2>${p.pains.h2}</h2>
    <p>${p.pains.p}</p>
  </div>
  <div class="ac-pains">
${p.pains.items.map(([ic, h, t], i) => `    <div class="ac-pain reveal${delay(i)}">
      <div class="ac-pain-ic">${icon(ic)}</div>
      <h3>${h}</h3>
      <p>${t}</p>
    </div>`).join("\n")}
  </div>
</section>

<section class="ac-can" id="sol-build">
  <div class="ac-head reveal">
    <div class="ac-eyebrow">${p.build.eyebrow}</div>
    <h2>${p.build.h2}</h2>
    <p>${p.build.p}</p>
  </div>
  <div class="ac-cards">
${p.build.cards.map(([ic, h, t], i) => `    <div class="ac-card reveal${delay(i)}">
      <div class="ac-card-ic">${icon(ic)}</div>
      <h3>${h}</h3>
      <p>${t}</p>
    </div>`).join("\n")}
  </div>
</section>

<section class="ac-dark" id="sol-proof">
  <div class="ac-prev">
    <div class="aic-call" data-ac-play aria-hidden="true">
      <div class="aic-call-head">
        <div><div class="aic-call-who">${(p.proof.card || ["ShelfSpace platform"])[0]}</div><div class="aic-call-sub">${(p.proof.card || [0, "Running in production"])[1]}</div></div>
        <span class="aic-tag">${(p.proof.card || [0, 0, "Live"])[2]}</span>
      </div>
${p.proof.rows.map((r) => `      <div class="aic-bubble aic-bubble--ai">${r}</div>`).join("\n")}
      <div class="aic-result">
        <div class="aic-result-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></div>
        <div><b>${p.proof.result[0]}</b><span>${p.proof.result[1]}</span></div>
      </div>
    </div>
    <div>
      <div class="ac-head reveal">
        <div class="ac-eyebrow">Proof</div>
        <h2>${p.proof.h2}</h2>
        <p>${p.proof.p}</p>
      </div>
      <p class="ac-why reveal">${p.proof.why}</p>
    </div>
  </div>
</section>

<section class="ac-how" aria-labelledby="sol-how-h">
  <div class="ac-head reveal">
    <div class="ac-eyebrow">How it works</div>
    <h2 id="sol-how-h">How we work, <em>step by step.</em></h2>
  </div>
  <div class="ac-tl" data-ac-play>
    <div class="ac-tl-track"><div class="ac-tl-fill"></div></div>
${p.how.map(([h, t], i) => `    <div class="ac-step${i === 3 ? " ac-step--end" : ""}">
      <div class="ac-dot"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${[P.chat, P.doc, P.code, P.check][i]}</svg></div>
      <div class="ac-num">0${i + 1}</div><h3>${h}</h3>
      <p>${t}</p>
    </div>`).join("\n")}
  </div>
</section>

<section class="cs-blocks" id="sol-related">
  <div class="ac-head reveal">
    <div class="ac-eyebrow">Related</div>
    <h2>More of what we build, <em>on the same platform.</em></h2>
  </div>
  <div class="cs-blk-grid">
${p.related.map((s) => `    <a class="cs-blk reveal" href="/${s}"><b>${LABELS[s][0]}</b><span>${LABELS[s][1]}</span></a>`).join("\n")}
  </div>
  <p class="cs-blk-note reveal">See the flagship this all runs on: <a href="/cannabis">the cannabis platform</a>.</p>
</section>

<section class="exp-faq" id="faq">
  <div class="ac-head reveal">
    <div class="ac-eyebrow">FAQ</div>
    <h2>${p.crumb}, <em>answered.</em></h2>
  </div>
  <div class="exp-faq-list">
${p.faq.map(([q, a]) => `    <details><summary>${q}</summary><p>${a}</p></details>`).join("\n")}
  </div>
</section>

<section class="ac-final">
  <div class="ac-eyebrow reveal">Get started</div>
  <h2 class="reveal">${p.final[0]}</h2>
  <p class="reveal">${p.final[1]}</p>
  <div class="ac-final-actions reveal">
    <span class="cta-stack"><a href="/contact?cta=${p.slug}-ac-final" class="ac-btn">Schedule a call ${ARROW18}</a><span class="cta-micro">${MICRO}</span></span>
  </div>
</section>

`;
  const nav = HEAD_END_NAV.replaceAll("cta=custom-software-", `cta=${p.slug}-`).replace('<a href="/custom-software" class="active">', '<a href="/custom-software">');
  return HEAD_TOP + meta + HEAD_ASSETS + ld + nav + body + BLOCKS_CSS + FOOTER.replaceAll("cta=custom-software-", `cta=${p.slug}-`);
}

for (const p of PAGES) {
  writeFileSync(join(ROOT, `${p.slug}.html`), page(p));
  console.log(`wrote ${p.slug}.html`);
}
