/* Happy Moms — Verification activities T1, D1, A1 (SYSEN 5151 VV&T)
 *
 * Success criteria, fixed before execution:
 *  T1  (VR-02, VR-04, VR-03 system floor) 30 automated check-ins with randomized answers.
 *      Pass: 30/30 reach the confirmation screen; 30/30 stored entries match every tapped
 *      answer; 30/30 saves pass through HM.records.maintainWellnessHistory exactly once
 *      (Daily Check-In Subsystem -> Wellness Records Subsystem); system-only time from page
 *      load to confirmation (no human think time) has P95 <= 1.5 s.
 *  D1  (VR-05, VR-06, VR-08) Summary page loaded with 6 weeks of history and a last-visit date;
 *      summary requested with "Since last visit". Pass: sheet renders, interval starts on the
 *      last-visit date, day count and averages shown, copy/download/print controls present,
 *      no script errors.
 *  E1  (VR-05) Empty period: last visit 5 days ago, every entry logged before it.
 *      Pass: summary states 0 days logged and contains no statement drawn from any entry.
 *  A1  (VR-07) Monte Carlo, N = 500 randomized histories with a last-visit date.
 *      Pass: 0 of 500 summaries contain a stated value that disagrees with an independent
 *      recomputation from the logged entries in [lastVisit, today], AND 0 of 500 summaries
 *      state information derived from entries logged before lastVisit.
 *      Statistic: count of failing summaries; exact (Clopper-Pearson) 95% interval reported.
 */
const fs = require("fs");
const path = require("path");
const ROOT = process.argv[2];
const { JSDOM, VirtualConsole } = require(path.join(ROOT, "node_modules/jsdom"));

const TEST_USER = { id: "utest", email: "t@example.org", name: "Test", salt: "00", hash: "00", iterations: 1 };
const DATA_KEY = "happymoms.v1." + TEST_USER.id;

function loadPage(file, saved) {
  return new Promise((resolve) => {
    const errors = [];
    const vc = new VirtualConsole();
    vc.on("jsdomError", (e) => errors.push(e.message));
    vc.on("error", (...a) => errors.push(a.join(" ")));
    const dom = new JSDOM(fs.readFileSync(path.join(ROOT, file), "utf8"), {
      url: "https://example.org/" + file, runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(w) {
        w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {} }));
        w.scrollTo = () => {}; w.print = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
        if (!(w.crypto && w.crypto.subtle)) Object.defineProperty(w, "crypto", { value: require("crypto").webcrypto, configurable: true });
        if (!w.TextEncoder) w.TextEncoder = require("util").TextEncoder;
        w.HM = { navigate: () => {} };
        w.localStorage.setItem("happymoms.accounts", JSON.stringify({ version: 1, users: [TEST_USER] }));
        w.sessionStorage.setItem("happymoms.session", JSON.stringify({ id: TEST_USER.id }));
        if (saved) w.localStorage.setItem(DATA_KEY, JSON.stringify(saved));
      }
    });
    const w = dom.window;
    const scripts = [...w.document.querySelectorAll("script[src]")].map((s) => s.getAttribute("src")).filter((s) => s && !/^https?:/.test(s));
    try {
      const dir = path.dirname(path.join(ROOT, file));
      scripts.forEach((src) => w.eval(fs.readFileSync(path.resolve(dir, src), "utf8")));
      w.document.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
    } catch (e) { errors.push("THREW: " + e.message); }
    resolve({ window: w, errors });
  });
}

/* Seeded PRNG so every run is reproducible. */
let seed = 515117;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[ri(0, arr.length - 1)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)]; };

/* Exact binomial (Clopper-Pearson) interval via bisection on the beta CDF tail. */
function binomCdf(k, n, p) { let s = 0, c = 1; for (let i = 0; i <= k; i++) { if (i > 0) c = c * (n - i + 1) / i; s += c * Math.pow(p, i) * Math.pow(1 - p, n - i); } return s; }
function clopper(k, n) {
  const solve = (f) => { let lo = 0, hi = 1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; f(m) ? (hi = m) : (lo = m); } return (lo + hi) / 2; };
  const upper = k === n ? 1 : solve((p) => binomCdf(k, n, p) <= 0.025);
  const lower = k === 0 ? 0 : solve((p) => 1 - binomCdf(k - 1, n, p) >= 0.025);
  return [lower, upper];
}

const results = {};

/* ------------------------------------------------------------------ T1 */
async function T1() {
  const N = 30, runs = [];
  for (let r = 0; r < N; r++) {
    const t0 = performance.now();
    const { window: w, errors } = await loadPage("html/checkin.html", null);
    const doc = w.document, HM = w.HM;
    let calls = 0;
    const orig = HM.records.maintainWellnessHistory;
    HM.records.maintainWellnessHistory = function (io) { calls++; return orig.apply(this, arguments); };
    const q = {}; HM.content.checkin.forEach((x) => (q[x.id] = x));
    const label = () => doc.getElementById("ciProgressLabel").textContent;
    const waitAdvance = async (before) => { for (let i = 0; i < 200 && label() === before; i++) await sleep(5); };
    const expect = {};
    const scale = async (id, auto) => { const v = ri(1, 5); expect[id] = v; const b = label(); doc.querySelectorAll("#ciSteps .scale-btn")[v - 1].click(); if (auto) await waitAdvance(b); };
    const choice = (id, offset) => { const i = ri(0, q[id].options.length - 1); expect[id] = q[id].options[i].value; doc.querySelectorAll("#ciSteps .choice-btn")[offset + i].click(); };
    await scale("mood", true);
    await scale("energy", true);
    choice("sleepHours", 0); await scale("sleepQuality", false); doc.getElementById("ciNext").click();
    await scale("nausea", true);
    choice("water", 0); choice("activity", q.water.options.length); doc.getElementById("ciNext").click();
    const chips = [...doc.querySelectorAll("#ciSteps .chip-grid .chip")].slice(0, q.symptoms.options.length);
    const nSym = ri(0, 3), picked = new Set();
    while (picked.size < nSym) picked.add(ri(0, chips.length - 1));
    expect.symptoms = [...picked].map((i) => q.symptoms.options[i].value).sort();
    picked.forEach((i) => chips[i].click());
    doc.getElementById("ciNext").click();
    expect.note = "";
    if (rnd() < 0.3) { const ta = doc.querySelector("#ciSteps textarea"); if (ta) { expect.note = "trial note " + r; ta.value = expect.note; ta.dispatchEvent(new w.Event("input", { bubbles: true })); } }
    doc.getElementById("ciNext").click();
    const done = doc.getElementById("ciDone").classList.contains("active");
    const t1 = performance.now();
    const saved = JSON.parse(w.localStorage.getItem(DATA_KEY) || "{}");
    const entry = saved.checkins ? saved.checkins[HM.dates.todayKey()] : null;
    const mism = [];
    if (entry) {
      ["mood", "energy", "sleepHours", "sleepQuality", "nausea", "water", "activity"].forEach((k) => { if (entry[k] !== expect[k]) mism.push(k + ":" + entry[k] + "!=" + expect[k]); });
      if (JSON.stringify([...(entry.symptoms || [])].sort()) !== JSON.stringify(expect.symptoms)) mism.push("symptoms");
      if ((entry.note || "") !== expect.note) mism.push("note");
    } else mism.push("no entry");
    runs.push({ done, matched: mism.length === 0, mism, calls, ms: t1 - t0, errors: errors.length });
    w.close();
  }
  const ms = runs.map((r) => r.ms);
  results.T1 = {
    N, reachedConfirmation: runs.filter((r) => r.done).length, entriesMatched: runs.filter((r) => r.matched).length,
    exactlyOneRecordsCall: runs.filter((r) => r.calls === 1).length, scriptErrors: runs.reduce((a, r) => a + r.errors, 0),
    systemTimeMs: { median: pct(ms, 50), p95: pct(ms, 95), max: Math.max(...ms) },
    mismatches: runs.filter((r) => !r.matched).map((r) => r.mism)
  };
}

/* -------------------------------------------------------- shared history */
function keyOf(d) { const z = (n) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
function daysAgo(n) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return keyOf(d); }

function makeHistory(HM, opts) {
  const q = {}; HM.content.checkin.forEach((x) => (q[x.id] = x));
  const urgentCodes = HM.content.urgentSigns.map((u) => u.value || u.id || u.code);
  const span = opts.span, pLog = opts.pLog, checkins = {};
  for (let i = span; i >= 0; i--) {
    if (rnd() > pLog) continue;
    const k = daysAgo(i);
    const e = { date: k, createdAt: k + "T12:00:00.000Z" };
    ["mood", "energy", "sleepQuality", "nausea"].forEach((id) => (e[id] = ri(1, 5)));
    ["sleepHours", "water", "activity"].forEach((id) => (e[id] = pick(q[id].options).value));
    const ns = rnd() < 0.5 ? 0 : ri(1, 3), s = new Set();
    while (s.size < ns) s.add(pick(q.symptoms.options).value);
    e.symptoms = [...s];
    e.urgent = rnd() < opts.pUrgent ? [pick(urgentCodes)] : [];
    e.note = rnd() < 0.1 ? "note on " + k : "";
    checkins[k] = e;
  }
  return {
    schema: 1, createdAt: new Date().toISOString(),
    profile: { name: "Trial", dueDate: daysAgo(-100), birthDate: "", postpartum: false, supportPerson: "", providerName: "Dr. Trial",
               lastVisit: opts.lastVisit, nextAppointment: "", baseline: null },
    checkins, questions: [], puzzle: {}, favorites: [], assistant: [], settings: { theme: "auto", sampleData: false }
  };
}

/* ------------------------------------------------------------------ D1 */
async function D1() {
  const probe = await loadPage("html/summary.html", null);
  const hist = makeHistory(probe.window.HM, { span: 42, pLog: 0.8, pUrgent: 0.05, lastVisit: daysAgo(21) });
  probe.window.close();
  const { window: w, errors } = await loadPage("html/summary.html", hist);
  await sleep(50);
  const doc = w.document, HM = w.HM;
  const btn = [...doc.querySelectorAll("#rangeSwitch button")].find((b) => /since last visit/i.test(b.textContent));
  if (btn) btn.click();
  const sheet = doc.getElementById("sheet").innerHTML;
  const st = HM.store.load();
  const range = HM.summary.resolveRange(st, "sinceVisit");
  const logged = Object.keys(hist.checkins).filter((k) => k >= hist.profile.lastVisit).length;
  results.D1 = {
    lastVisit: hist.profile.lastVisit, rangeStart: range.start, intervalStartsAtLastVisit: range.start === hist.profile.lastVisit,
    sheetRendered: sheet.length > 500, averagesShown: sheet.includes("Averages for this interval"),
    dayCountShown: sheet.includes(logged + " of "), expectedLoggedDays: logged,
    labelled: /Patient-generated/.test(sheet) && /non-diagnostic/.test(sheet),
    controls: ["copyBtn", "downloadBtn", "printBtn"].every((id) => !!doc.getElementById(id)),
    generatedBy: HM.summary.generatedBy(), aiServiceCalls: HM.externalAIService.calls, scriptErrors: errors.length
  };
  w.close();
}


/* ------------------------------------------------------------------ E1 */
async function E1() {
  const { window: w } = await loadPage("html/summary.html", null);
  const HM = w.HM, checkins = {};
  for (let i = 6; i <= 20; i++) {
    const k = daysAgo(i);
    checkins[k] = { date: k, mood: 3, energy: 3, sleepHours: 7, sleepQuality: 3, nausea: 2, water: 8, activity: 30,
                    symptoms: ["backPain"], urgent: i === 10 ? ["severeHeadache"] : [], note: "pre-visit note" };
  }
  const st = { schema: 1, profile: { name: "Empty", lastVisit: daysAgo(5) }, checkins, questions: [] };
  const range = HM.summary.resolveRange(st, "sinceVisit");
  const text = HM.summary.buildText(st, range, HM.summary.statsFor(st, range));
  results.E1 = {
    zeroDaysLogged: /Days logged: 0 of /.test(text),
    whatChangedPresent: text.includes("WHAT CHANGED"),
    preVisitContentPresent: /headache|Back pain|pre-visit note|cups|Movement/i.test(text)
  };
  results.E1.pass = results.E1.zeroDaysLogged && !results.E1.whatChangedPresent && !results.E1.preVisitContentPresent;
  w.close();
}

/* ------------------------------------------------------------------ A1 */
async function A1() {
  const { window: w } = await loadPage("html/summary.html", null);
  const HM = w.HM;
  const N = 500, trials = [];
  const fmtLong = (k) => HM.dates.formatDate(k, "long");
  const today = HM.dates.todayKey();
  const r1 = (x) => Math.round(x * 10) / 10;
  for (let t = 0; t < N; t++) {
    const lv = ri(3, 60);
    const st = makeHistory(HM, { span: ri(lv + 1, 120), pLog: 0.3 + 0.7 * rnd(), pUrgent: 0.04, lastVisit: daysAgo(lv) });
    const range = HM.summary.resolveRange(st, "sinceVisit");
    const data = HM.summary.statsFor(st, range);
    const text = HM.summary.buildText(st, range, data);
    const lines = text.split("\n");
    const inInt = Object.values(st.checkins).filter((e) => e.date >= st.profile.lastVisit && e.date <= today);
    const before = Object.values(st.checkins).filter((e) => e.date < st.profile.lastVisit);
    const fails = [], leaks = [];

    /* Days logged */
    const dl = lines.find((l) => l.startsWith("Days logged:"));
    if (!dl || Number(dl.split(":")[1].split(" of ")[0]) !== inInt.length) fails.push("daysLogged");

    /* Averages: mean, range, count per metric */
    HM.insights.metrics.forEach((m) => {
      const vals = inInt.map((e) => e[m.id]).filter((v) => typeof v === "number");
      const line = lines.find((l) => l.startsWith("  - " + m.label + ": average"));
      if (!vals.length) { if (line) fails.push(m.id + ":unexpected"); return; }
      if (!line) { fails.push(m.id + ":missing"); return; }
      const g = line.match(/average ([\d.]+).*\(range ([\d.]+) to ([\d.]+), (\d+) days? logged\)/);
      const mean = r1(vals.reduce((a, b) => a + b, 0) / vals.length);
      if (!g || Number(g[1]) !== mean || Number(g[2]) !== r1(Math.min(...vals)) || Number(g[3]) !== r1(Math.max(...vals)) || Number(g[4]) !== vals.length)
        fails.push(m.id + ":value");
    });

    /* Symptom counts */
    const sc = {}; inInt.forEach((e) => (e.symptoms || []).forEach((s) => (sc[s] = (sc[s] || 0) + 1)));
    const start = lines.indexOf("SYMPTOMS LOGGED");
    const stated = {};
    if (start >= 0) for (let i = start + 1; lines[i] && lines[i].startsWith("  - "); i++) { const g = lines[i].match(/^  - (.+) on (\d+) days?$/); if (g) stated[g[1]] = Number(g[2]); }
    const expectS = {}; Object.keys(sc).forEach((k) => (expectS[HM.content.symptomLabels[k] || k] = sc[k]));
    if (JSON.stringify(Object.entries(stated).sort()) !== JSON.stringify(Object.entries(expectS).sort())) fails.push("symptoms");

    /* Urgent flags: every in-interval urgent day listed, none outside */
    const uExpect = inInt.filter((e) => e.urgent.length).map((e) => fmtLong(e.date)).sort();
    const uStart = lines.indexOf("FLAGGED FOR DISCUSSION"), uStated = [];
    if (uStart >= 0) for (let i = uStart + 1; lines[i] && lines[i].startsWith("  - "); i++) uStated.push(lines[i].slice(4).split(": ")[0]);
    if (JSON.stringify(uStated.sort()) !== JSON.stringify(uExpect)) fails.push("urgent");

    /* Notes */
    const nExpect = inInt.filter((e) => e.note).length;
    const nStart = lines.indexOf("NOTES I WROTE"); let nStated = 0;
    if (nStart >= 0) for (let i = nStart + 1; lines[i] && lines[i].startsWith("  - "); i++) nStated++;
    if (nStated !== nExpect) fails.push("notes");

    /* WHAT CHANGED: does any line draw on entries logged before lastVisit? */
    const wStart = lines.indexOf("WHAT CHANGED");
    if (wStart >= 0) {
      const beforeIn = (n) => before.filter((e) => e.date >= daysAgo(n - 1));
      for (let i = wStart + 1; lines[i] && lines[i].startsWith("  - "); i++) {
        const l = lines[i];
        if (/^  - You marked/.test(l)) { if (before.some((e) => e.urgent.length && l.includes(fmtLong(e.date)))) leaks.push("urgent-before-visit"); }
        else if (/over the last 7 days/.test(l)) { if (beforeIn(14).length) leaks.push("weekly-delta"); }
        else if (/of the last 14 days/.test(l)) { if (beforeIn(14).length) leaks.push("symptom-14d"); }
        else if (/this week|Movement averaged/.test(l)) { if (beforeIn(7).length) leaks.push("7d-average"); }
        else if (/days of check-ins in a row/.test(l)) { const n = Number(l.match(/(\d+) days/)[1]); if (beforeIn(n).length) leaks.push("streak"); }
      }
    }
    trials.push({ lv, nIn: inInt.length, fails, leaks: [...new Set(leaks)] });
  }
  const nf = trials.filter((t) => t.fails.length).length, nl = trials.filter((t) => t.leaks.length).length;
  const nAny = trials.filter((t) => t.fails.length || t.leaks.length).length;
  const byType = {}; trials.forEach((t) => t.leaks.forEach((k) => (byType[k] = (byType[k] || 0) + 1)));
  const leakLv = trials.filter((t) => t.leaks.length).map((t) => t.lv);
  const bucket = (a, b) => { const s = trials.filter((t) => t.lv >= a && t.lv <= b); return { n: s.length, withLeak: s.filter((t) => t.leaks.length).length }; };
  results.A1 = {
    N, valueDisagreements: nf, valueCI95: clopper(nf, N), outOfIntervalSummaries: nl, outOfIntervalCI95: clopper(nl, N),
    failingEitherCheck: nAny, failingCI95: clopper(nAny, N), leakTypes: byType,
    byDaysSinceVisit: { "3-7": bucket(3, 7), "8-14": bucket(8, 14), "15-30": bucket(15, 30), "31-60": bucket(31, 60) },
    leakLastVisitDaysMax: leakLv.length ? Math.max(...leakLv) : null,
    valueFailTypes: trials.flatMap((t) => t.fails).reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), {})
  };
  w.close();
}

(async () => {
  await T1(); await D1(); await E1(); await A1();
  results.ranAt = new Date().toISOString();
  console.log(JSON.stringify(results, null, 2));
})();
