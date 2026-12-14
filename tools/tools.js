/* ShelfSpace free tools (SEO row C3, 10/29/2026): DSO calculator, late-AR cost calculator,
 * net-terms policy builder, 280E tax calculator, cannabis loan calculator, mileage reimbursement calculator, invoice due date calculator. One file renders every widget into <div data-ss-tool="dso|late-ar|net-terms|280e|loan|mileage|due-date">
 * on both the tool page and its /tools/embed/ page, so the two can never drift.
 *
 * Money is integer cents end to end: parseCents() reads "$1,234.56" without floats, every formula
 * multiplies integers first and rounds once at the end. Dates show as MM/DD/YYYY and are computed in UTC.
 * No storage, no network, no cookies. Fence: npm run check:assets (scripts/seo/check-assets.mjs) loads
 * this file in a vm sandbox and checks the math.
 */
(function (root) {
  "use strict";

  // ---------- pure helpers (exported on window.SSTools) ----------

  /** "$1,234.56" -> 123456 (cents). null when not a non-negative amount with at most 2 decimals. */
  function parseCents(input) {
    var s = String(input == null ? "" : input).replace(/[$,\s]/g, "");
    if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
    var parts = s.split(".");
    var whole = parts[0].replace(/^0+(?=\d)/, "");
    var frac = ((parts[1] || "") + "00").slice(0, 2);
    if (whole.length > 9) return null; // up to $999,999,999.99; the formulas below run in BigInt anyway
    return Number(whole) * 100 + Number(frac);
  }

  /** A whole number in [min, max], or null. */
  function parseInt10(input, min, max) {
    var s = String(input == null ? "" : input).replace(/[,\s]/g, "");
    if (!/^\d+$/.test(s)) return null;
    var n = Number(s);
    return n >= min && n <= max ? n : null;
  }

  /** "12.5" -> 1250 basis points (two decimals max), or null. */
  function parseBps(input) {
    var s = String(input == null ? "" : input).replace(/[%\s]/g, "");
    if (!/^\d{1,3}(\.\d{0,2})?$/.test(s)) return null;
    var parts = s.split(".");
    return Number(parts[0]) * 100 + Number(((parts[1] || "") + "00").slice(0, 2));
  }

  /** "1.5" hours -> 15 tenths, or null. */
  function parseTenths(input) {
    var s = String(input == null ? "" : input).trim();
    // commas only as thousands groups: "1,234.5" reads, "2,5" (a decimal comma) does not
    if (s.indexOf(",") !== -1 && !/^\d{1,3}(,\d{3})+(\.\d)?$/.test(s)) return null;
    s = s.replace(/,/g, "");
    if (!/^\d{1,4}(\.\d)?$/.test(s)) return null;
    var parts = s.split(".");
    return Number(parts[0]) * 10 + Number(parts[1] || 0);
  }

  /** Integer division rounded half up, for non-negative integers. BigInt inside, so no product loses precision. */
  function divRound(num, den) {
    var n = BigInt(num), d = BigInt(den);
    return Number((2n * n + d) / (2n * d));
  }

  /** 123456 -> "$1,234.56" */
  function fmtCents(c) {
    var neg = c < 0; c = Math.abs(c);
    var d = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-$" : "$") + d + "." + String(c % 100).padStart(2, "0");
  }

  /** Date -> "MM/DD/YYYY" (UTC fields). */
  function fmtMDY(d) {
    return String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + String(d.getUTCDate()).padStart(2, "0") + "/" + d.getUTCFullYear();
  }

  /** "MM/DD/YYYY" -> UTC Date, or null for anything that is not a real calendar date. */
  function parseMDY(s) {
    var m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(String(s == null ? "" : s));
    if (!m) return null;
    var mo = Number(m[1]), da = Number(m[2]), y = Number(m[3]);
    if (y < 1900 || y > 2199) return null;
    var d = new Date(Date.UTC(y, mo - 1, da));
    return d.getUTCFullYear() === y && d.getUTCMonth() === mo - 1 && d.getUTCDate() === da ? d : null;
  }

  function todayUTC() { var n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); }

  /**
   * DSO = AR / credit sales x days. Returns tenths of a day (an integer) plus, when net terms are given
   * and AR is more than terms' worth of sales, the cash tied up past terms in cents.
   */
  function dso(arCents, salesCents, days, netDays) {
    if (arCents == null || salesCents == null || !days || salesCents <= 0) return null;
    var dsoTenths = divRound(BigInt(arCents) * BigInt(days) * 10n, salesCents);
    var out = { dsoTenths: dsoTenths, pastTermsCents: null };
    // Cash past terms = AR - (credit sales per day x terms), from the unrounded DSO:
    // (arCents x days - netDays x salesCents) / days, one rounding.
    if (netDays != null) {
      var num = BigInt(arCents) * BigInt(days) - BigInt(netDays) * BigInt(salesCents);
      if (num > 0n) out.pastTermsCents = divRound(num, days);
    }
    return out;
  }

  /** Days late (never negative) between a due date and an as-of date, both UTC midnights. */
  function daysLate(due, asOf) { return Math.max(0, Math.round((asOf.getTime() - due.getTime()) / 86400000)); }

  /**
   * What one late invoice costs: carrying cost at your own cost of money + the time spent chasing it.
   * amountCents x bps x days / (10000 x 365), and hoursTenths x hourlyCents / 10, each rounded once.
   */
  function lateCost(amountCents, bps, lateDays, hoursTenths, hourlyCents) {
    var carrying = divRound(BigInt(amountCents) * BigInt(bps) * BigInt(lateDays), 10000 * 365);
    var chasing = divRound(BigInt(hoursTenths) * BigInt(hourlyCents), 10);
    return { carryingCents: carrying, chasingCents: chasing, totalCents: carrying + chasing };
  }

  /**
   * 280E estimate. Under IRC 280E the deduction for ordinary business expenses is lost, so the tax base is
   * revenue less cost of goods sold. Integer cents and basis points; each tax rounded once.
   */
  function tax280e(revenueCents, cogsCents, opexCents, rateBps) {
    var gross = Math.max(0, revenueCents - cogsCents);
    var profit = revenueCents - cogsCents - opexCents;
    var normalBase = Math.max(0, profit);
    var under = divRound(BigInt(gross) * BigInt(rateBps), 10000);
    var without = divRound(BigInt(normalBase) * BigInt(rateBps), 10000);
    return { taxableCents: gross, taxUnderCents: under, taxWithoutCents: without, extraCents: under - without,
      profitCents: profit, shareOfProfitBps: profit > 0 ? divRound(BigInt(under) * 10000n, profit) : null };
  }

  /** Level monthly payment in cents: P x r / (1 - (1+r)^-n), with r = bps / 120000, in exact BigInt. */
  function loanPayment(principalCents, rateBps, months) {
    if (!(months > 0)) return null;
    if (rateBps === 0) return divRound(principalCents, months);
    var x = BigInt(120000 + rateBps), base = 120000n, xn = x ** BigInt(months), bn = base ** BigInt(months);
    return divRound(BigInt(principalCents) * BigInt(rateBps) * xn, base * (xn - bn));
  }

  /**
   * What a loan really costs. The fee comes out of the money you receive, so the effective APR is the rate at
   * which the cash actually received amortizes to the same payment; found by integer bisection on basis points.
   */
  function loanCost(principalCents, rateBps, months, feeBps) {
    var pay = loanPayment(principalCents, rateBps, months);
    if (pay == null) return null;
    // Cent rounding on the level payment must never read as negative interest: at 0% you repay exactly what you borrowed.
    var totalPaid = rateBps === 0 ? principalCents : Math.max(pay * months, principalCents);
    var fee = divRound(BigInt(principalCents) * BigInt(feeBps), 10000);
    var net = principalCents - fee;
    var apr = rateBps, aboveCap = false, CAP = 200000;
    if (fee > 0 && net > 0) {
      if (loanPayment(net, CAP, months) < pay) { apr = CAP; aboveCap = true; }
      else {
        var lo = rateBps, hi = CAP;
        while (lo < hi) {
          var mid = Math.floor((lo + hi) / 2);
          if (loanPayment(net, mid, months) >= pay) hi = mid; else lo = mid + 1;
        }
        apr = lo;
      }
    }
    return { paymentCents: pay, totalPaidCents: totalPaid, interestCents: totalPaid - principalCents, feeCents: fee,
      netCents: net, totalCostCents: totalPaid - principalCents + fee, effectiveAprBps: apr, aprAboveCap: aboveCap };
  }

  /**
   * IRS business standard mileage rate for a trip date, in TENTHS of a cent per mile, or null when the date is
   * outside the rates this tool carries. 2026 has two: 72.5 cents through 06/30/2026 (IR-2025-128) and 76 cents
   * from 07/01/2026 (Announcement 2026-11). The rate follows the trip date, never the date it's submitted.
   */
  var MILEAGE_RATES = [
    { from: Date.UTC(2026, 0, 1), to: Date.UTC(2026, 6, 1) - 1, tenths: 725 },
    { from: Date.UTC(2026, 6, 1), to: Date.UTC(2027, 0, 1) - 1, tenths: 760 },
  ];
  function mileageRate(d) {
    if (!d) return null;
    var t = d.getTime();
    for (var i = 0; i < MILEAGE_RATES.length; i++) if (t >= MILEAGE_RATES[i].from && t <= MILEAGE_RATES[i].to) return MILEAGE_RATES[i].tenths;
    return null;
  }

  /** One trip: miles in tenths x rate in tenths of a cent / 100, rounded half up to whole cents. */
  function mileageTrip(milesTenths, rateTenths) { return divRound(BigInt(milesTenths) * BigInt(rateTenths), 100); }

  /**
   * A list of trips [{ date: Date, milesTenths }] -> each line rounded to cents FIRST, then summed, the way a
   * reimbursement report pays them. A line whose date has no rate is returned with cents null and left out of the total.
   */
  function mileage(trips) {
    var lines = [], total = 0, miles = 0, missing = 0;
    trips.forEach(function (tr) {
      var r = mileageRate(tr.date);
      if (r == null) { missing++; lines.push({ rateTenths: null, cents: null }); return; }
      var c = mileageTrip(tr.milesTenths, r);
      lines.push({ rateTenths: r, cents: c });
      total += c; miles += tr.milesTenths;
    });
    return { lines: lines, totalCents: total, milesTenths: miles, missing: missing };
  }

  var DISCLAIMER = "Not legal advice — have your counsel review it before you use it.";

  /** Plain-text net-terms policy from the builder's answers. */
  function buildPolicy(o) {
    var name = (o.company || "").trim() || "[Your company]";
    var L = [];
    L.push(name + " — Wholesale Credit and Payment Terms");
    L.push("Effective " + o.effective);
    L.push("");
    L.push("1. Payment terms");
    L.push(o.termsDays === 0
      ? "Every order is paid on delivery (cash on delivery). We do not extend credit."
      : "Approved accounts pay each invoice within " + o.termsDays + " days of the invoice date (Net " + o.termsDays + "). The invoice date is the day the order ships.");
    if (o.limitCents != null && o.termsDays > 0) L.push("Each account's open balance may not exceed " + fmtCents(o.limitCents) + " unless we approve a higher limit in writing.");
    L.push("");
    L.push("2. Opening an account");
    var req = [];
    if (o.termsDays > 0 && o.requireApplication) req.push("a signed credit application");
    if (o.termsDays > 0 && o.requireGuaranty) req.push("a signed personal guaranty from an owner");
    req.push("a copy of the store's current state cannabis license");
    L.push((o.termsDays > 0 ? "Before we extend terms, a new account provides " : "Before its first order, a new account provides ") + req.join(", ").replace(/, ([^,]*)$/, " and $1") + ".");
    if (o.codOrders > 0 && o.termsDays > 0) L.push((o.codOrders === 1 ? "The first order ships" : "The first " + o.codOrders + " orders ship") + " cash on delivery. Terms start after that.");
    L.push("");
    L.push("3. How to pay");
    L.push("We accept " + (o.methods.length ? o.methods.join(", ").replace(/, ([^,]*)$/, " and $1") : "the payment methods listed on the invoice") + ". Payment instructions are on every invoice.");
    L.push("");
    L.push("4. Reminders");
    L.push(o.reminders);
    L.push("");
    L.push("5. Past-due accounts");
    if (o.termsDays > 0) {
      L.push("When any invoice is " + o.holdDays + " or more days past due, new orders ship cash on delivery or are held until the account is current.");
      L.push("We may offer a written payment plan for a past-due balance. While a plan is current, we keep shipping on the terms the plan sets.");
    } else {
      L.push("Orders that are not paid on delivery are not released.");
    }
    L.push("Any late fee, interest or collection cost applies only if your signed credit agreement provides for it and the law allows it.");
    L.push("");
    L.push("6. Changes");
    L.push("We may change these terms for future orders with written notice. Open invoices keep the terms they were issued under.");
    L.push("");
    L.push(DISCLAIMER);
    return L.join("\n");
  }

  // ---------- invoice due date (12/14/2026) ----------

  var DAY_MS = 86400000;
  var WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  /** A UTC-midnight Date plus n whole days. */
  function addDaysUTC(d, n) { return new Date(d.getTime() + n * DAY_MS); }

  /** Whole days from a to b (negative when b is before a), both UTC midnights. */
  function daysBetween(a, b) { return Math.round((b.getTime() - a.getTime()) / DAY_MS); }

  /**
   * The due date for an invoice on net terms. termsDays counts from the invoice date, or with eom from
   * the last day of the invoice's month ("Net 30 EOM"). Due on receipt is termsDays 0.
   */
  function dueDate(invoiceDate, termsDays, eom) {
    if (!invoiceDate || termsDays == null || termsDays < 0) return null;
    var base = eom ? new Date(Date.UTC(invoiceDate.getUTCFullYear(), invoiceDate.getUTCMonth() + 1, 0)) : invoiceDate;
    return addDaysUTC(base, termsDays);
  }

  /**
   * Where an invoice stands on asOf: { days, state } with state "early" (days until due), "today" or
   * "late" (days past due).
   */
  function dueStatus(due, asOf) {
    var d = daysBetween(asOf, due);
    if (d > 0) return { state: "early", days: d };
    if (d === 0) return { state: "today", days: 0 };
    return { state: "late", days: -d };
  }

  /** An early-payment discount ("2/10 net 30"): the discount and what the customer pays, in cents, rounded once. */
  function earlyPay(amountCents, bps) {
    var off = divRound(BigInt(amountCents) * BigInt(bps), 10000);
    return { discountCents: off, payCents: amountCents - off };
  }

  function weekday(d) { return WEEKDAYS[d.getUTCDay()]; }

  var api = { parseCents: parseCents, parseInt10: parseInt10, parseBps: parseBps, parseTenths: parseTenths, divRound: divRound,
    fmtCents: fmtCents, fmtMDY: fmtMDY, parseMDY: parseMDY, dso: dso, daysLate: daysLate, lateCost: lateCost,
    buildPolicy: buildPolicy, DISCLAIMER: DISCLAIMER, tax280e: tax280e, loanPayment: loanPayment, loanCost: loanCost,
    mileageRate: mileageRate, mileageTrip: mileageTrip, mileage: mileage,
    addDaysUTC: addDaysUTC, daysBetween: daysBetween, dueDate: dueDate, dueStatus: dueStatus, earlyPay: earlyPay, weekday: weekday };
  root.SSTools = api;

  // ---------- widgets ----------
  var doc = root.document;
  if (!doc || !doc.querySelectorAll) return;

  function h(tag, attrs, kids) {
    var el = doc.createElement(tag);
    for (var k in (attrs || {})) {
      if (k === "text") el.textContent = attrs[k];
      else if (k === "html") el.innerHTML = attrs[k];
      else el.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) el.appendChild(c); });
    return el;
  }
  var uid = 0;
  function field(label, attrs, hint) {
    var id = "ss-f" + (++uid);
    attrs = attrs || {}; attrs.id = id; attrs.class = "ss-in";
    if (!attrs.type) attrs.type = "text";
    var input = h("input", attrs);
    var wrap = h("div", { class: "ss-field" }, [h("label", { for: id, text: label }), input, hint ? h("span", { class: "ss-hint", text: hint }) : null]);
    return { wrap: wrap, input: input };
  }
  function out(label) {
    var v = h("output", { class: "ss-out-v" });
    return { wrap: h("div", { class: "ss-out" }, [h("span", { class: "ss-out-l", text: label }), v]), v: v };
  }

  function mountDso(el) {
    var ar = field("Accounts receivable balance", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 180,000" }, "Everything customers owe you today");
    var sales = field("Credit sales in the period", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 270,000" }, "Wholesale invoiced on terms");
    var per = h("select", { id: "ss-f" + (++uid), class: "ss-in" }, [
      h("option", { value: "30", text: "The last 30 days" }), h("option", { value: "90", text: "The last 90 days", selected: "selected" }), h("option", { value: "365", text: "The last 365 days" })]);
    var perWrap = h("div", { class: "ss-field" }, [h("label", { for: per.id, text: "Period" }), per]);
    var net = field("Your payment terms, in days (optional)", { inputmode: "numeric", autocomplete: "off", placeholder: "e.g. 30" }, "Net 30 = 30");
    var o1 = out("Days sales outstanding"), o2 = out("Cash tied up past your terms");
    var msg = h("p", { class: "ss-msg", role: "status" });
    var form = h("div", { class: "ss-form" }, [ar.wrap, sales.wrap, perWrap, net.wrap]);
    var res = h("div", { class: "ss-results", "data-price-note": "calculator", "aria-live": "polite" }, [o1.wrap, o2.wrap, msg]);
    el.appendChild(h("div", { class: "ss-card" }, [h("div", { class: "ss-card-h", text: "DSO calculator" }), form, res]));
    function run() {
      var a = parseCents(ar.input.value), s = parseCents(sales.input.value), d = Number(per.value);
      var n = net.input.value.trim() ? parseInt10(net.input.value, 0, 365) : null;
      o1.v.textContent = "—"; o2.v.textContent = "—"; msg.textContent = "";
      if (a == null || s == null) { msg.textContent = "Enter your AR balance and credit sales as dollar amounts."; return; }
      if (s === 0) { msg.textContent = "Enter your credit sales for the period (more than $0)."; return; }
      if (net.input.value.trim() && n == null) { msg.textContent = "Payment terms should be a whole number of days."; return; }
      var r = dso(a, s, d, n);
      o1.v.textContent = (r.dsoTenths / 10).toFixed(1) + " days";
      if (n == null) o2.v.textContent = "Add your terms";
      else if (r.pastTermsCents == null) { o2.v.textContent = fmtCents(0); msg.textContent = "You're collecting inside your terms."; }
      else { o2.v.textContent = fmtCents(r.pastTermsCents); msg.textContent = "That's the cash you'd have back if stores paid on your terms."; }
    }
    [ar.input, sales.input, net.input].forEach(function (i) { i.addEventListener("input", run); });
    per.addEventListener("change", run);
    run();
  }

  function mountLateAr(el) {
    var today = todayUTC();
    var amt = field("Invoice amount", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 7,200" });
    var due = field("Due date (MM/DD/YYYY)", { inputmode: "numeric", autocomplete: "off", placeholder: "MM/DD/YYYY" });
    var asof = field("As of (MM/DD/YYYY)", { inputmode: "numeric", autocomplete: "off", value: fmtMDY(today) });
    var rate = field("Your cost of money, % a year", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 12" }, "What you pay to borrow, or what the cash earns you elsewhere");
    var hrs = field("Hours spent chasing it", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 3" });
    var wage = field("Hourly cost of whoever chases", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 35" });
    var oD = out("Days late"), oC = out("Carrying cost"), oT = out("Time spent chasing"), oS = out("Total so far");
    var msg = h("p", { class: "ss-msg", role: "status" });
    var form = h("div", { class: "ss-form" }, [amt.wrap, due.wrap, asof.wrap, rate.wrap, hrs.wrap, wage.wrap]);
    var res = h("div", { class: "ss-results", "data-price-note": "calculator", "aria-live": "polite" }, [oD.wrap, oC.wrap, oT.wrap, oS.wrap, msg]);
    el.appendChild(h("div", { class: "ss-card" }, [h("div", { class: "ss-card-h", text: "What a late invoice costs you" }), form, res]));
    function run() {
      [oD, oC, oT, oS].forEach(function (o) { o.v.textContent = "—"; }); msg.textContent = "";
      var a = parseCents(amt.input.value), d = parseMDY(due.input.value), t = parseMDY(asof.input.value);
      if (a == null) { msg.textContent = "Enter the invoice amount."; return; }
      if (!d) { msg.textContent = "Enter the due date as MM/DD/YYYY."; return; }
      if (!t) { msg.textContent = "Enter the as-of date as MM/DD/YYYY."; return; }
      var late = daysLate(d, t);
      oD.v.textContent = late + (late === 1 ? " day" : " days");
      if (late === 0) { msg.textContent = "Not late yet as of " + fmtMDY(t) + "."; }
      var bps = rate.input.value.trim() ? parseBps(rate.input.value) : 0;
      var ht = hrs.input.value.trim() ? parseTenths(hrs.input.value) : 0;
      var w = wage.input.value.trim() ? parseCents(wage.input.value) : 0;
      if (bps == null) { msg.textContent = "Cost of money should be a percentage, like 12 or 12.5."; return; }
      if (ht == null) { msg.textContent = "Hours should be a number, like 3 or 2.5."; return; }
      if (w == null) { msg.textContent = "Hourly cost should be a dollar amount."; return; }
      var r = lateCost(a, bps, late, ht, w);
      oC.v.textContent = fmtCents(r.carryingCents); oT.v.textContent = fmtCents(r.chasingCents); oS.v.textContent = fmtCents(r.totalCents);
      if (late > 0) msg.textContent = "Due " + fmtMDY(d) + ", unpaid as of " + fmtMDY(t) + ".";
    }
    [amt, due, asof, rate, hrs, wage].forEach(function (f) { f.input.addEventListener("input", run); });
    run();
  }

  function mountNetTerms(el) {
    var co = field("Your company name", { autocomplete: "organization", placeholder: "e.g. Verdant Hill Botanical" });
    var terms = h("select", { id: "ss-f" + (++uid), class: "ss-in" }, ["0|Cash on delivery (no credit)", "7|Net 7", "15|Net 15", "30|Net 30", "45|Net 45"].map(function (x) {
      var p = x.split("|"); var o = h("option", { value: p[0], text: p[1] }); if (p[0] === "30") o.setAttribute("selected", "selected"); return o; }));
    var termsWrap = h("div", { class: "ss-field" }, [h("label", { for: terms.id, text: "Payment terms" }), terms]);
    var limit = field("Credit limit per store (optional)", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 25,000" });
    var cod = field("First orders on cash on delivery", { inputmode: "numeric", autocomplete: "off", value: "1" });
    var hold = field("Hold new orders when an invoice is this many days past due", { inputmode: "numeric", autocomplete: "off", value: "15" });
    function check(label, on) { var id = "ss-f" + (++uid); var c = h("input", { type: "checkbox", id: id }); if (on) c.setAttribute("checked", "checked"); return { wrap: h("label", { class: "ss-check", for: id }, [c, doc.createTextNode(" " + label)]), input: c }; }
    var app = check("New accounts sign a credit application", true), gty = check("New accounts sign a personal guaranty", false);
    var mE = check("e-check", true), mA = check("ACH bank transfer", true), mC = check("paper check", true);
    var rem = h("select", { id: "ss-f" + (++uid), class: "ss-in" }, [
      h("option", { value: "s", text: "Standard: then weekly", selected: "selected" }),
      h("option", { value: "f", text: "Firm: then every 3 days" }),
      h("option", { value: "l", text: "Light: then every 2 weeks" })]);
    var remWrap = h("div", { class: "ss-field" }, [h("label", { for: rem.id, text: "Reminder schedule" }), rem,
      h("span", { class: "ss-hint", text: "Your policy spells out the full schedule" })]);
    var eff = field("Effective date (MM/DD/YYYY)", { inputmode: "numeric", autocomplete: "off", value: fmtMDY(todayUTC()) });
    var pre = h("pre", { class: "ss-policy", "aria-live": "polite", tabindex: "0" });
    var msg = h("p", { class: "ss-msg", role: "status" });
    var bCopy = h("button", { type: "button", class: "ss-btn", text: "Copy" }), bDl = h("button", { type: "button", class: "ss-btn", text: "Download .txt" }), bPr = h("button", { type: "button", class: "ss-btn", text: "Print" });
    var form = h("div", { class: "ss-form" }, [co.wrap, termsWrap, limit.wrap, cod.wrap, hold.wrap,
      h("fieldset", { class: "ss-set" }, [h("legend", { text: "New accounts" }), app.wrap, gty.wrap]),
      h("fieldset", { class: "ss-set" }, [h("legend", { text: "Payment methods you accept" }), mE.wrap, mA.wrap, mC.wrap]),
      remWrap, eff.wrap]);
    el.appendChild(h("div", { class: "ss-card ss-card--wide" }, [h("div", { class: "ss-card-h", text: "Net-terms policy builder" }), form,
      h("div", { class: "ss-results", "data-price-note": "calculator" }, [h("div", { class: "ss-out-l", text: "Your policy" }), pre, h("div", { class: "ss-actions" }, [bCopy, bDl, bPr]), msg])]));
    var REM = { s: "We send a reminder a few days before each invoice is due, another on the due date, then one a week until it is paid.",
      f: "We send a reminder a few days before each invoice is due, another on the due date, then one every 3 days until it is paid.",
      l: "We send a reminder on the due date, then one every 2 weeks until it is paid." };
    var text = "";
    function fail(m) { msg.textContent = m; text = ""; pre.textContent = "Fix the field above to see your policy."; }
    function run() {
      msg.textContent = "";
      var cod0 = Number(terms.value) === 0;
      var e = parseMDY(eff.input.value);
      var lc = limit.input.value.trim() ? parseCents(limit.input.value) : null;
      var c = parseInt10(cod.input.value || "0", 0, 12), hd = parseInt10(hold.input.value || "0", 1, 120);
      if (!e) return fail("Enter the effective date as MM/DD/YYYY.");
      if (!cod0 && limit.input.value.trim() && lc == null) return fail("Credit limit should be a dollar amount.");
      if (!cod0 && c == null) return fail("First cash-on-delivery orders: a whole number from 0 to 12.");
      if (!cod0 && hd == null) return fail("Hold days: a whole number from 1 to 120.");
      var methods = []; if (mE.input.checked) methods.push("e-check"); if (mA.input.checked) methods.push("ACH bank transfer"); if (mC.input.checked) methods.push("paper check");
      text = buildPolicy({ company: co.input.value, termsDays: Number(terms.value), limitCents: lc, requireApplication: app.input.checked, requireGuaranty: gty.input.checked,
        codOrders: c, holdDays: hd, methods: methods, reminders: REM[rem.value], effective: fmtMDY(e) });
      pre.textContent = text;
    }
    [co, limit, cod, hold, eff].forEach(function (f) { f.input.addEventListener("input", run); });
    [terms, rem, app.input, gty.input, mE.input, mA.input, mC.input].forEach(function (i) { i.addEventListener("change", run); });
    bCopy.addEventListener("click", function () {
      if (!text) { if (!msg.textContent) msg.textContent = "Fix the field above first."; return; }
      if (root.navigator && root.navigator.clipboard) root.navigator.clipboard.writeText(text).then(function () { msg.textContent = "Copied."; }, function () { msg.textContent = "Select the text and copy it."; });
      else msg.textContent = "Select the text and copy it.";
    });
    bDl.addEventListener("click", function () {
      if (!text) { if (!msg.textContent) msg.textContent = "Fix the field above first."; return; }
      var url = root.URL.createObjectURL(new root.Blob([text], { type: "text/plain;charset=utf-8" }));
      var a = doc.createElement("a"); a.href = url; a.download = "net-terms-policy.txt";
      doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { root.URL.revokeObjectURL(url); }, 1000);
    });
    bPr.addEventListener("click", function () {
      if (!text) { if (!msg.textContent) msg.textContent = "Fix the field above first."; return; }
      var w = root.open("", "_blank"); if (!w) { msg.textContent = "Allow pop-ups to print, or use Copy."; return; }
      var p = w.document.createElement("pre"); p.style.cssText = "font:14px/1.6 Georgia,serif;white-space:pre-wrap;max-width:680px;margin:40px auto;";
      p.textContent = text; w.document.body.appendChild(p); w.print();
    });
    run();
  }

  function mountTax280e(el) {
    var rev = field("Revenue for the year", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 1,000,000" });
    var cogs = field("Cost of goods sold", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 500,000" }, "What you can still subtract under 280E");
    var opex = field("Operating expenses", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 400,000" }, "Rent, payroll, marketing and the rest");
    var rate = field("Federal tax rate, %", { inputmode: "decimal", autocomplete: "off", value: "21" }, "Ask your CPA which rate applies to you");
    var o1 = out("Taxable income under 280E"), o2 = out("Federal tax under 280E"), o3 = out("Federal tax without 280E"), o4 = out("Extra tax from 280E"), o5 = out("Tax as a share of real profit");
    var msg = h("p", { class: "ss-msg", role: "status" });
    var form = h("div", { class: "ss-form" }, [rev.wrap, cogs.wrap, opex.wrap, rate.wrap]);
    var res = h("div", { class: "ss-results", "data-price-note": "calculator", "aria-live": "polite" }, [o1.wrap, o2.wrap, o3.wrap, o4.wrap, o5.wrap, msg]);
    el.appendChild(h("div", { class: "ss-card" }, [h("div", { class: "ss-card-h", text: "280E tax calculator" }), form, res]));
    function run() {
      [o1, o2, o3, o4, o5].forEach(function (o) { o.v.textContent = "—"; }); msg.textContent = "";
      var r = parseCents(rev.input.value), c = parseCents(cogs.input.value), x = parseCents(opex.input.value), b = parseBps(rate.input.value);
      if (r == null || c == null || x == null) { msg.textContent = "Enter revenue, cost of goods sold and operating expenses as dollar amounts."; return; }
      if (b == null || b > 10000) { msg.textContent = "Tax rate should be a percentage, like 21."; return; }
      var t = tax280e(r, c, x, b);
      o1.v.textContent = fmtCents(t.taxableCents); o2.v.textContent = fmtCents(t.taxUnderCents); o3.v.textContent = fmtCents(t.taxWithoutCents); o4.v.textContent = fmtCents(t.extraCents);
      if (t.shareOfProfitBps == null) { o5.v.textContent = "No profit"; msg.textContent = t.taxUnderCents > 0 ? "You'd owe this tax without earning a profit." : "No federal income tax on these numbers."; }
      else { o5.v.textContent = (t.shareOfProfitBps / 100).toFixed(1) + "%"; msg.textContent = "An estimate for planning, not tax advice. Take it to your CPA."; }
    }
    [rev, cogs, opex, rate].forEach(function (f) { f.input.addEventListener("input", run); });
    run();
  }

  function mountLoan(el) {
    var amt = field("Loan amount", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 50,000" });
    var rate = field("Annual interest rate, %", { inputmode: "decimal", autocomplete: "off", placeholder: "From your term sheet" });
    var term = field("Term, in months", { inputmode: "numeric", autocomplete: "off", placeholder: "e.g. 60" });
    var fee = field("Origination fee, % (optional)", { inputmode: "decimal", autocomplete: "off", placeholder: "From your term sheet" }, "Taken out of the money you receive");
    var o1 = out("Monthly payment"), o2 = out("Total interest"), o3 = out("Origination fee"), o4 = out("Total cost of the loan"), o5 = out("Effective APR");
    var msg = h("p", { class: "ss-msg", role: "status" });
    var form = h("div", { class: "ss-form" }, [amt.wrap, rate.wrap, term.wrap, fee.wrap]);
    var res = h("div", { class: "ss-results", "data-price-note": "calculator", "aria-live": "polite" }, [o1.wrap, o2.wrap, o3.wrap, o4.wrap, o5.wrap, msg]);
    el.appendChild(h("div", { class: "ss-card" }, [h("div", { class: "ss-card-h", text: "Cannabis loan calculator" }), form, res]));
    function run() {
      [o1, o2, o3, o4, o5].forEach(function (o) { o.v.textContent = "—"; }); msg.textContent = "";
      var a = parseCents(amt.input.value), b = parseBps(rate.input.value), n = parseInt10(term.input.value, 1, 480);
      var f = fee.input.value.trim() ? parseBps(fee.input.value) : 0;
      if (a == null || a === 0) { msg.textContent = "Enter the loan amount."; return; }
      if (b == null || b > 100000) { msg.textContent = "Enter the annual rate as a percentage, like 12.5."; return; }
      if (n == null) { msg.textContent = "Enter the term as a whole number of months, up to 480."; return; }
      if (f == null || f >= 10000) { msg.textContent = "The fee should be a percentage under 100."; return; }
      var c = loanCost(a, b, n, f);
      o1.v.textContent = fmtCents(c.paymentCents); o2.v.textContent = fmtCents(c.interestCents); o3.v.textContent = fmtCents(c.feeCents); o4.v.textContent = fmtCents(c.totalCostCents);
      o5.v.textContent = c.aprAboveCap ? "Over 2000%" : (c.effectiveAprBps / 100).toFixed(2) + "%";
      msg.textContent = "You'd receive " + fmtCents(c.netCents) + " and repay " + fmtCents(c.totalPaidCents) + ".";
    }
    [amt, rate, term, fee].forEach(function (f) { f.input.addEventListener("input", run); });
    run();
  }

  function fmtRate(tenths) { return (tenths / 10).toFixed(1).replace(/\.0$/, "") + "\u00a2"; }

  function mountDueDate(el) {
    var today = todayUTC();
    var inv = field("Invoice date (MM/DD/YYYY)", { inputmode: "numeric", autocomplete: "off", value: fmtMDY(today) });
    var terms = h("select", { id: "ss-f" + (++uid), class: "ss-in" }, ["0|Due on receipt", "7|Net 7", "10|Net 10", "15|Net 15", "30|Net 30", "45|Net 45", "60|Net 60", "90|Net 90", "30e|Net 30 EOM (from the end of the month)", "60e|Net 60 EOM (from the end of the month)", "custom|Another number of days"].map(function (x) {
      var p = x.split("|"); var o = h("option", { value: p[0], text: p[1] }); if (p[0] === "30") o.setAttribute("selected", "selected"); return o; }));
    var termsWrap = h("div", { class: "ss-field" }, [h("label", { for: terms.id, text: "Payment terms" }), terms]);
    var custom = field("Days to pay", { inputmode: "numeric", autocomplete: "off", placeholder: "e.g. 21" });
    custom.wrap.style.display = "none";
    var amt = field("Invoice amount (optional)", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 4,800" }, "Needed only for the early-payment discount");
    var disc = field("Early-payment discount, % (optional)", { inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 2" }, "The 2 in 2/10 net 30");
    var discDays = field("Discount if paid within, days", { inputmode: "numeric", autocomplete: "off", placeholder: "e.g. 10" }, "The 10 in 2/10 net 30");
    var asof = field("As of (MM/DD/YYYY)", { inputmode: "numeric", autocomplete: "off", value: fmtMDY(today) });
    var oD = out("Due date"), oS = out("Status"), oX = out("Discount deadline"), oP = out("Pay to take the discount");
    var msg = h("p", { class: "ss-msg", role: "status" });
    var form = h("div", { class: "ss-form" }, [inv.wrap, termsWrap, custom.wrap, amt.wrap, disc.wrap, discDays.wrap, asof.wrap]);
    var res = h("div", { class: "ss-results", "data-price-note": "calculator", "aria-live": "polite" }, [oD.wrap, oS.wrap, oX.wrap, oP.wrap, msg]);
    el.appendChild(h("div", { class: "ss-card" }, [h("div", { class: "ss-card-h", text: "Invoice due date calculator" }), form, res]));
    function run() {
      [oD, oS, oX, oP].forEach(function (o) { o.v.textContent = "—"; }); msg.textContent = "";
      custom.wrap.style.display = terms.value === "custom" ? "" : "none";
      var i = parseMDY(inv.input.value), t = parseMDY(asof.input.value);
      if (!i) { msg.textContent = "Enter the invoice date as MM/DD/YYYY."; return; }
      var eom = /e$/.test(terms.value), n;
      if (terms.value === "custom") {
        n = parseInt10(custom.input.value, 0, 3650);
        if (n == null) { msg.textContent = "Enter the number of days to pay, like 21."; return; }
      } else n = parseInt10(terms.value.replace(/e$/, ""), 0, 3650);
      var due = dueDate(i, n, eom);
      oD.v.textContent = fmtMDY(due) + " (" + weekday(due) + ")";
      var notes = [];
      var wd = due.getUTCDay();
      if (wd === 0 || wd === 6) notes.push("That's a " + weekday(due) + ". Say in your terms whether a weekend due date moves to the next business day.");
      if (!t) { msg.textContent = "Enter the as-of date as MM/DD/YYYY to see how many days are left."; }
      else {
        var st = dueStatus(due, t);
        oS.v.textContent = st.state === "today" ? "Due today" : st.state === "early" ? "Due in " + st.days + (st.days === 1 ? " day" : " days") : st.days + (st.days === 1 ? " day" : " days") + " past due";
      }
      var dRaw = disc.input.value.trim(), ddRaw = discDays.input.value.trim();
      if (dRaw || ddRaw) {
        var bps = parseBps(dRaw), dd = parseInt10(ddRaw, 0, 3650);
        if (bps == null || bps >= 10000) { notes.push("The discount should be a percentage under 100, like 2 or 1.5."); }
        else if (dd == null) { notes.push("Enter how many days the discount lasts, like 10."); }
        else {
          var dl = addDaysUTC(i, dd);
          oX.v.textContent = fmtMDY(dl);
          if (dd > daysBetween(i, due)) notes.push("The discount window runs past the due date, so the discount is in effect for the whole term.");
          var a = amt.input.value.trim() ? parseCents(amt.input.value) : null;
          if (amt.input.value.trim() && a == null) notes.push("The invoice amount should be a dollar amount.");
          else if (a == null) oP.v.textContent = "Add the amount";
          else { var ep = earlyPay(a, bps); oP.v.textContent = fmtCents(ep.payCents); notes.unshift("Paying by " + fmtMDY(dl) + " saves " + fmtCents(ep.discountCents) + "."); }
        }
      }
      msg.textContent = (msg.textContent ? msg.textContent + " " : "") + notes.join(" ");
    }
    [inv, custom, amt, disc, discDays, asof].forEach(function (f) { f.input.addEventListener("input", run); });
    terms.addEventListener("change", run);
    run();
  }

  function mountMileage(el) {
    var list = h("div", { class: "ss-trips" });
    var add = h("button", { type: "button", class: "ss-btn", text: "+ Add a trip" });
    var oM = out("Total miles"), oT = out("Reimbursement");
    var msg = h("p", { class: "ss-msg", role: "status" });
    var res = h("div", { class: "ss-results", "data-price-note": "calculator", "aria-live": "polite" }, [oM.wrap, oT.wrap, msg]);
    el.appendChild(h("div", { class: "ss-card ss-card--wide" }, [h("div", { class: "ss-card-h", text: "2026 mileage reimbursement calculator" }),
      h("p", { class: "ss-hint ss-trip-note", text: "72.5\u00a2 a mile for trips through 06/30/2026, 76\u00a2 from 07/01/2026. Each trip gets the rate for its date." }),
      list, h("div", { class: "ss-actions" }, [add]), res]));
    var rows = [], seq = 0;
    function addRow(date, miles) {
      var n = ++seq;
      var d = field("Date (MM/DD/YYYY)", { "aria-label": "Trip " + n + " Date (MM/DD/YYYY)", inputmode: "numeric", autocomplete: "off", placeholder: "MM/DD/YYYY", value: date || "" });
      var m = field("Business miles", { "aria-label": "Trip " + n + " business miles", inputmode: "decimal", autocomplete: "off", placeholder: "e.g. 42.5", value: miles || "" });
      var amt = h("output", { class: "ss-trip-amt" });
      var rm = h("button", { type: "button", class: "ss-trip-rm", "aria-label": "Remove trip " + n, text: "\u00d7" });
      var row = h("div", { class: "ss-trip" }, [d.wrap, m.wrap, h("div", { class: "ss-trip-end" }, [amt, rm])]);
      var rec = { row: row, d: d.input, m: m.input, amt: amt };
      rows.push(rec); list.appendChild(row);
      [d.input, m.input].forEach(function (i) { i.addEventListener("input", run); });
      rm.addEventListener("click", function () { if (rows.length === 1) { rec.d.value = ""; rec.m.value = ""; } else { rows.splice(rows.indexOf(rec), 1); row.remove(); } run(); });
      return rec;
    }
    function run() {
      oM.v.textContent = "\u2014"; oT.v.textContent = "\u2014"; msg.textContent = "";
      var trips = [], bad = null, used = 0, outside = 0, incomplete = 0;
      rows.forEach(function (r) {
        r.amt.textContent = "";
        var ds = r.d.value.trim(), ms = r.m.value.trim();
        if (!ds && !ms) return;
        var dt = parseMDY(ds), mt = parseTenths(ms);
        if (!ds || !ms) { incomplete++; return; }
        if (!dt) { bad = bad || "Enter each trip date as MM/DD/YYYY."; return; }
        if (mt == null) { bad = bad || "Miles should be a number up to 9999 with one decimal at most, like 42 or 42.5."; return; }
        var rate = mileageRate(dt);
        if (rate == null) { outside++; r.amt.textContent = "No 2026 rate"; return; }
        r.amt.textContent = fmtCents(mileageTrip(mt, rate)) + " at " + fmtRate(rate);
        trips.push({ date: dt, milesTenths: mt }); used++;
      });
      if (bad) { msg.textContent = bad; return; }
      if (!used) { msg.textContent = incomplete ? "A trip needs both a date and miles to count." : outside ? "This calculator carries the 2026 rates. Enter trips dated in 2026." : "Enter a trip date and the business miles."; return; }
      var r = mileage(trips);
      oM.v.textContent = (r.milesTenths / 10).toFixed(1).replace(/\.0$/, "") + " mi";
      oT.v.textContent = fmtCents(r.totalCents);
      msg.textContent = incomplete ? "A trip needs both a date and miles to count." : outside ? "Trips outside 2026 are left out of the total." : "Each trip is rounded to the cent, then added up.";
    }
    add.addEventListener("click", function () { var r = addRow(); r.d.focus(); run(); });
    addRow(); addRow();
    run();
  }

  // Copy buttons for embed snippets: <button data-ss-copy="#id">
  function wireCopy() {
    doc.querySelectorAll("[data-ss-copy]").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = doc.querySelector(b.getAttribute("data-ss-copy")); if (!t) return;
        t.select && t.select();
        var done = function () { var old = b.textContent; b.textContent = "Copied"; setTimeout(function () { b.textContent = old; }, 1600); };
        if (root.navigator && root.navigator.clipboard) root.navigator.clipboard.writeText(t.value || t.textContent).then(done, function () {});
      });
    });
  }

  function init() {
    doc.querySelectorAll("[data-ss-tool]").forEach(function (el) {
      if (el.getAttribute("data-ss-mounted")) return;
      el.setAttribute("data-ss-mounted", "1");
      var k = el.getAttribute("data-ss-tool");
      if (k === "dso") mountDso(el); else if (k === "late-ar") mountLateAr(el); else if (k === "net-terms") mountNetTerms(el); else if (k === "280e") mountTax280e(el); else if (k === "loan") mountLoan(el); else if (k === "mileage") mountMileage(el); else if (k === "due-date") mountDueDate(el);
    });
    wireCopy();
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init); else init();
})(typeof window !== "undefined" ? window : this);
