// UAE Daily: builds the topic pages (gold, currencies, petrol, prayer times, holidays, Ramadan)
// from the saved figures in index.html, plus sitemap.xml. Runs on GitHub Actions after update-data.mjs.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const SITE = "https://uaedaily.net";
const TZ = "Asia/Dubai";
const CONTACT_EMAIL = "uaedaily.net@gmail.com"; // public address for the Contact page
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// ---- today in Dubai
const now = new Date();
const part = o => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o }).format(now);
const Y = +part({ year: "numeric" }), M = MONTHS.indexOf(part({ month: "long" })) + 1, Dd = +part({ day: "numeric" });
const ymd = `${Y}-${String(M).padStart(2, "0")}-${String(Dd).padStart(2, "0")}`;
const todayLong = `${part({ weekday: "long" })}, ${Dd} ${MONTHS[M - 1]} ${Y}`;
const todayShort = `${Dd} ${MONTHS[M - 1].slice(0, 3)} ${Y}`;

// ---- saved figures from index.html
const html = readFileSync("index.html", "utf8");
const s = html.indexOf("const D = {"), e = html.indexOf("\n};", s) + 3;
const D = new Function("return " + html.slice(s + "const D = ".length, e - 1))();

// ---- currency rates (saved market rate, or the once-a-day rate from open.er-api.com if that is too old)
const fxFresh = at => { const n = new Date(), a = (n - Date.parse(at)) / 36e5, d = n.getUTCDay(); return a < (d === 0 || d === 6 || (d === 1 && n.getUTCHours() < 12) ? 66 : 14); };
const CUR = {
  INR: ["Indian rupee", "₹", "India", "🇮🇳"], PKR: ["Pakistani rupee", "Rs ", "Pakistan", "🇵🇰"], PHP: ["Philippine peso", "₱", "the Philippines", "🇵🇭"],
  BDT: ["Bangladeshi taka", "Tk ", "Bangladesh", "🇧🇩"], NPR: ["Nepalese rupee", "Rs ", "Nepal", "🇳🇵"], LKR: ["Sri Lankan rupee", "Rs ", "Sri Lanka", "🇱🇰"],
  EGP: ["Egyptian pound", "E£", "Egypt", "🇪🇬"]
};
let FX = { ...D.fx.perAED }, fxAsOf = D.fx.asOf.replace(/^Rates as of /, "").split(",")[0];
if (!D.fx.live || !fxFresh(D.fx.at)) try {
  const r = await fetch("https://open.er-api.com/v6/latest/AED", { signal: AbortSignal.timeout(20000) });
  const j = await r.json();
  if (j.result === "success") {
    const ok = Object.keys(CUR).every(c => j.rates[c] > 0) && (!D.fx.perAED.INR || Math.abs(j.rates.INR - D.fx.perAED.INR) / D.fx.perAED.INR < 0.03);
    if (ok) {
      for (const c of Object.keys(CUR)) FX[c] = j.rates[c];
      const t = new Date(j.time_last_update_unix * 1000), p = o => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o }).format(t);
      fxAsOf = `${+p({ day: "numeric" })} ${p({ month: "short" })} ${p({ year: "numeric" })}`;
    }
  }
} catch (err) { console.log("fx: " + err.message); }

// ---- prayer times (same UAE method and adjustments as the main page)
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function julian(y, m, d) { if (m <= 2) { y -= 1; m += 12; } const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4); return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5; }
function sun(jd) {
  const D = jd - 2451545.0, g = (357.529 + 0.98560028 * D) % 360, q = (280.459 + 0.98564736 * D) % 360;
  const L = (q + 1.915 * Math.sin(rad(g)) + 0.020 * Math.sin(rad(2 * g))) % 360, ee = 23.439 - 0.00000036 * D;
  let RA = deg(Math.atan2(Math.cos(rad(ee)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15; RA = (RA + 24) % 24;
  let eqt = q / 15 - RA; if (eqt > 12) eqt -= 24; if (eqt < -12) eqt += 24;
  return { decl: deg(Math.asin(Math.sin(rad(ee)) * Math.sin(rad(L)))), eqt };
}
const ADJ = { Fajr: -1, Sunrise: -4, Dhuhr: 3, Asr: 1, Maghrib: 3, Isha: 0 };
function prayerTimes(y, m, d, lat, lng, tz = 4) {
  const jd = julian(y, m, d) - lng / (15 * 24);
  const mid = t => 12 - sun(jd + t).eqt;
  const ang = (a, t, ccw) => { const s = sun(jd + t); const v = (-Math.sin(rad(a)) - Math.sin(rad(s.decl)) * Math.sin(rad(lat))) / (Math.cos(rad(s.decl)) * Math.cos(rad(lat))); const T = deg(Math.acos(Math.max(-1, Math.min(1, v)))) / 15; return mid(t) + (ccw ? -T : T); };
  const asr = t => { const s = sun(jd + t); const a = -deg(Math.atan(1 / (1 + Math.tan(rad(Math.abs(lat - s.decl)))))); return ang(a, t, false); };
  let t = { Fajr: 5, Sunrise: 6, Dhuhr: 12, Asr: 13, Maghrib: 18, Isha: 18 };
  for (let k = 0; k < 2; k++) { const f = {}; for (const n in t) f[n] = t[n] / 24; t = { Fajr: ang(18.2, f.Fajr, true), Sunrise: ang(0.833, f.Sunrise, true), Dhuhr: mid(f.Dhuhr), Asr: asr(f.Asr), Maghrib: ang(0.833, f.Maghrib, false), Isha: ang(18.2, f.Isha, false) }; }
  return Object.keys(ADJ).map(n => { const mm = Math.round((t[n] + tz - lng / 15) * 60) + ADJ[n]; return [n, String(Math.floor(mm / 60)).padStart(2, "0") + ":" + String(mm % 60).padStart(2, "0")]; });
}
const t12 = s => { let [h, m] = s.split(":").map(Number); const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return `${h}:${String(m).padStart(2, "0")} ${ap}`; };
const CITIES = [["Dubai", 25.2048, 55.2708], ["Abu Dhabi", 24.4539, 54.3773], ["Sharjah", 25.3463, 55.4209], ["Ajman", 25.4052, 55.5136], ["Umm Al Quwain", 25.5647, 55.5552], ["Ras Al Khaimah", 25.8007, 55.9762], ["Fujairah", 25.1288, 56.3265], ["Al Ain", 24.2075, 55.7447]];
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const dayAfter = (i) => { const dt = new Date(Date.UTC(Y, M - 1, Dd + i)); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), lab: dt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) }; };

// ---- helpers
const esc = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (n, d = 2) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const PAGES = [];

const NAV = [["/gold-rate-dubai/", "Gold rate"], ["/aed-to-inr/", "AED to INR"], ["/prayer-times-dubai/", "Prayer times"], ["/petrol-price-uae/", "Petrol price"], ["/gratuity-calculator-uae/", "Gratuity"], ["/uae-public-holidays-2027/", "Holidays 2027"], ["/ramadan-2027-uae/", "Ramadan 2027"]];

function page({ path, title, desc, h1, lede, body, faq = [], updated = todayShort, modified = ymd }) {
  const url = SITE + path;
  const ld = [{ "@context": "https://schema.org", "@type": "WebPage", name: title, description: desc, url, dateModified: modified, isPartOf: { "@type": "WebSite", name: "UAE Daily", url: SITE + "/" } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "UAE Daily", item: SITE + "/" }, { "@type": "ListItem", position: 2, name: h1, item: url }] }];
  if (faq.length) ld.push({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
  const out = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#041214">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/img/hero-night-1600.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/img/icon-192.png">
<link rel="apple-touch-icon" href="/img/icon-180.png">
<link rel="manifest" href="/manifest.json">
<style>
:root{--bg:#041214;--card:#0b2023;--ink:#ece6da;--mut:#a9b5b1;--gold:#d4af6a;--line:rgba(212,175,106,.26)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--gold)}
header{border-bottom:1px solid var(--line);background:#030e10}
.top{max-width:980px;margin:0 auto;display:flex;align-items:center;gap:18px;padding:12px 18px;flex-wrap:wrap}
.logo{font-weight:800;font-size:20px;color:#fff;text-decoration:none}.logo b{color:var(--gold)}
.top nav{display:flex;gap:14px;overflow-x:auto;scrollbar-width:none;font-size:14px;flex:1}.top nav::-webkit-scrollbar{display:none}
.top nav a{color:#cfd8d4;text-decoration:none;white-space:nowrap}.top nav a:hover{color:var(--gold)}
main{max-width:980px;margin:0 auto;padding:24px 18px 48px}
h1{font-size:clamp(26px,4.4vw,40px);line-height:1.15;margin:8px 0 10px}
h2{font-size:22px;margin:34px 0 12px;color:var(--gold)}
.lede{font-size:18px;color:var(--mut);margin:0 0 18px}
.upd{display:inline-block;font-size:13px;color:var(--mut);border:1px solid var(--line);border-radius:999px;padding:4px 12px}
.big{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:18px 0}
.big div{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}
.big span{display:block;font-size:13px;color:var(--mut)}.big strong{display:block;font-size:26px;color:#fff;margin-top:4px}
.tw{overflow-x:auto;border:1px solid var(--line);border-radius:14px;margin:0 0 8px}
table{width:100%;border-collapse:collapse;background:var(--card);font-variant-numeric:tabular-nums}
@media(max-width:600px){th,td{padding:8px 10px;font-size:14px;white-space:nowrap}}
th,td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--line)}th{color:var(--gold);font-size:14px;font-weight:700}
tr.today td{background:rgba(212,175,106,.12);font-weight:700}
.note{font-size:14px;color:var(--mut)}
.cta{display:inline-block;margin-top:22px;background:var(--gold);color:#041214;font-weight:800;text-decoration:none;padding:12px 22px;border-radius:999px}
.faq h3{font-size:17px;margin:18px 0 4px;color:#fff}.faq p{margin:0;color:var(--mut)}
.more{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.more a{border:1px solid var(--line);border-radius:999px;padding:6px 14px;text-decoration:none;font-size:14px}
footer{border-top:1px solid var(--line);color:var(--mut);font-size:13px;text-align:center;padding:22px 18px}
</style>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body>
<header><div class="top"><a class="logo" href="/">UAE <b>Daily</b></a><nav>${NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join("")}</nav></div></header>
<main>
<span class="upd">Updated ${esc(updated)}</span>
<h1>${esc(h1)}</h1>
<p class="lede">${lede}</p>
${body.replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, "</table></div>")}
${faq.length ? `<h2>Questions people ask</h2><div class="faq">${faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("")}</div>` : ""}
<a class="cta" href="/">Open UAE Daily: all rates, prayer times and weather</a>
<h2>More from UAE Daily</h2>
<div class="more">${MORE()}</div>
</main>
<footer>UAE Daily is a free information site for people living in the UAE. Figures are for reference only; check with your exchange house, jeweller, mosque or the relevant authority before acting on them.<br>UAE Daily is an independent informational platform and is not affiliated with, endorsed by or operated by the UAE Government or any government authority. Users should verify important information directly with the relevant official authorities.<br><a href="/about/">About</a> · ${CONTACT_EMAIL ? '<a href="/contact/">Contact</a> · ' : ""}<a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a></footer>
<script data-goatcounter="https://uaedaily.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</body>
</html>
`;
  const dir = path.replace(/^\/|\/$/g, "");
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + "/index.html", out);
  PAGES.push(path);
}
const MORE = () => [...Object.keys(CUR).map(c => [`/aed-to-${c.toLowerCase()}/`, `AED to ${c}`]), ...CITIES.map(c => [`/prayer-times-${slug(c[0])}/`, `Prayer times ${c[0]}`]), ["/gold-rate-dubai/", "Gold rate Dubai"], ["/gold-dubai-vs-india/", "Gold: Dubai vs India"], ...(D.silver ? [["/silver-price-aed/", "Silver price"]] : []), ["/gratuity-calculator-uae/", "Gratuity calculator"], ["/petrol-price-uae/", "Petrol price UAE"], ["/uae-public-holidays-2027/", "UAE holidays 2027"], ["/ramadan-2027-uae/", "Ramadan 2027"]].map(([h, t]) => `<a href="${h}">${esc(t)}</a>`).join("");

// ================= GOLD =================
{
  const k = D.gold.k, d = D.gold.asOf.replace(/,.*$/, "");
  const tr = D.gold.trend, first = tr[0][1], last = tr[tr.length - 1][1], ch = last - first;
  page({
    path: "/gold-rate-dubai/",
    title: `Gold Rate in Dubai Today (${d}): 24K AED ${num(k[0][1])} per gram | UAE Daily`,
    desc: `Today's gold rate in Dubai: 24K AED ${num(k[0][1])}, 22K AED ${num(k[1][1])}, 21K AED ${num(k[2][1])} and 18K AED ${num(k[3][1])} per gram, with the last 7 days.`,
    h1: "Gold rate in Dubai today",
    updated: D.gold.asOf,
    lede: `24K gold is <strong>AED ${num(k[0][1])}</strong> per gram and 22K is <strong>AED ${num(k[1][1])}</strong> per gram in Dubai (${esc(D.gold.asOf)}).`,
    body: `<div class="big">${k.map(([n, v]) => `<div><span>${n} gold, 1 gram</span><strong>AED ${num(v)}</strong></div>`).join("")}</div>
<h2>Price for common weights</h2>
<table><tr><th>Weight</th>${k.map(([n]) => `<th>${n}</th>`).join("")}</tr>${[1, 4, 8, 10, 20, 50, 100].map(g => `<tr><td>${g} g</td>${k.map(([, v]) => `<td>AED ${num(v * g, 0)}</td>`).join("")}</tr>`).join("")}<tr><td>1 tola (11.66 g)</td>${k.map(([, v]) => `<td>AED ${num(v * 11.6638, 0)}</td>`).join("")}</tr></table>
<h2>24K gold in the last 7 days</h2>
<table><tr><th>Day</th><th>24K per gram</th></tr>${tr.slice().reverse().map(([dd, v], i) => `<tr${i === 0 ? ' class="today"' : ""}><td>${esc(dd)}</td><td>AED ${num(v)}</td></tr>`).join("")}</table>
<p class="note">Over these days 24K gold ${ch > 0 ? "rose" : ch < 0 ? "fell" : "stayed at the same price"}${ch ? ` by AED ${num(Math.abs(ch))} per gram` : ""}. Rates are the Dubai Jewellery Group's suggested retail prices and change during the day.</p>`,
    faq: [["What is the 24K gold rate in Dubai today?", `24K gold is AED ${num(k[0][1])} per gram in Dubai (${D.gold.asOf}).`],
      ["What is the 22K gold rate in Dubai today?", `22K gold is AED ${num(k[1][1])} per gram in Dubai (${D.gold.asOf}).`],
      ["Does the gold rate include VAT and making charges?", "No. The rate is for the gold only. Jewellers add making charges, and 5% VAT applies to jewellery. Tourists can claim back VAT on eligible purchases."],
      ["When does the Dubai gold rate change?", "The Dubai Jewellery Group publishes rates several times a day, following world gold prices. UAE Daily checks for new rates several times a day, starting before 7 AM."]]
  });
}

// ================= GOLD: DUBAI VS INDIA =================
if (FX.INR > 0) {
  const r = FX.INR, dub = [D.gold.k[0][1], D.gold.k[1][1]], ind = D.india.k, [iy, im, id] = D.india.day.split("-").map(Number);
  const iDay = `${id} ${MONTHS[im - 1].slice(0, 3)} ${iy}`, gDay = D.gold.asOf.replace(/,.*$/, "");
  const diff = i => ind[i] - dub[i] * r, low = diff(0) >= 0, w = low ? "lower" : "higher";
  const inr = n => "₹" + num(n, 0), pc = i => num(Math.abs(diff(i)) / ind[i] * 100, 1);
  const rows = i => [1, 8, 10, 20, 40].map(g => `<tr><td>${g} g</td><td>AED ${num(dub[i] * g, 0)}</td><td>${inr(dub[i] * r * g)}</td><td>${inr(ind[i] * g)}</td><td>${inr(Math.abs(diff(i)) * g)}</td></tr>`).join("");
  const head = `<tr><th>Weight</th><th>Dubai (AED)</th><th>Dubai in rupees</th><th>India</th><th>Difference</th></tr>`;
  page({
    path: "/gold-dubai-vs-india/",
    title: `Gold Price Dubai vs India Today (${gDay}): Difference per Gram | UAE Daily`,
    desc: `24K gold is AED ${num(dub[0])} (${inr(dub[0] * r)}) per gram in Dubai and ${inr(ind[0])} in India. See the difference for 22K and 24K, by weight, before making charges.`,
    h1: "Gold price: Dubai vs India today",
    updated: D.gold.asOf,
    lede: `1 gram of 24K gold is <strong>AED ${num(dub[0])}</strong> (${inr(dub[0] * r)}) in Dubai and <strong>${inr(ind[0])}</strong> in India. Dubai is <strong>${inr(Math.abs(diff(0)))} ${w}</strong> per gram, or ${pc(0)}%.`,
    body: `<div class="big"><div><span>Dubai, 24K, 1 gram</span><strong>AED ${num(dub[0])}</strong><span>${inr(dub[0] * r)}</span></div><div><span>India, 24K, 1 gram</span><strong>${inr(ind[0])}</strong><span>AED ${num(ind[0] / r)}</span></div><div><span>Difference, 1 gram</span><strong>${inr(Math.abs(diff(0)))}</strong><span>AED ${num(Math.abs(diff(0)) / r)}, Dubai ${w}</span></div></div>
<h2>24K gold by weight</h2>
<table>${head}${rows(0)}</table>
<h2>22K gold by weight</h2>
<table>${head}${rows(1)}</table>
<p class="note">Dubai rate: ${esc(D.gold.asOf)}. India rate: ${esc(iDay)}. Exchange rate: 1 AED = ₹${num(r)} (${esc(fxAsOf)}).</p>
<h2>What this comparison leaves out</h2>
<p>The Dubai rate does not include 5% VAT. The India rate is a market rate that its source says already includes import duty and GST. Neither includes making charges, which can be larger than the price difference. City rates in India also vary, so compare final bills.</p>
<h2>Taking gold to India</h2>
<p>Under India's Baggage Rules 2026, a resident or tourist of Indian origin who has lived abroad for more than one year can bring gold jewellery free of duty: up to 40 grams for a woman and 20 grams for any other passenger. Coins and bars are not covered. Declare anything above the limit, and check the current rules with <a href="https://www.cbic.gov.in" rel="noopener">Indian Customs</a> before you travel.</p>`,
    faq: [["Is gold cheaper in Dubai than in India today?", `${low ? "Yes" : "No"}, before VAT and making charges. 24K gold is ${inr(Math.abs(diff(0)))} per gram ${w} in Dubai, about ${pc(0)}%.`],
      ["What is the difference for 22K gold?", `22K gold is AED ${num(dub[1])} (${inr(dub[1] * r)}) per gram in Dubai and ${inr(ind[1])} in India, a difference of ${inr(Math.abs(diff(1)))}.`]]
  });
}

// ================= SILVER =================
if (D.silver) {
  const v = D.silver, g = v.g, ws = [["1 gram", 1], ["10 grams", 10], ["1 tola (11.66 g)", 11.6638], ["1 troy ounce (31.10 g)", 31.1034768], ["50 grams", 50], ["100 grams", 100], ["500 grams", 500], ["1 kilogram", 1000]];
  const cell = (n, w) => `AED ${num(n * w, w >= 500 ? 0 : 2)}`;
  page({
    path: "/silver-price-aed/",
    title: `Silver Price in AED Today (${v.asOf}): AED ${num(g)} per gram | UAE Daily`,
    desc: `Silver is AED ${num(g)} per gram and about AED ${num(g * 1000, 0)} per kilogram at the world spot price. See pure and 925 silver by weight in UAE dirhams.`,
    h1: "Silver price in AED today",
    updated: v.asOf,
    lede: `Pure silver is <strong>AED ${num(g)}</strong> per gram, or about <strong>AED ${num(g * 1000, 0)}</strong> per kilogram, at the world spot price (${esc(v.asOf)}).`,
    body: `<div class="big"><div><span>Pure silver, 1 gram</span><strong>AED ${num(g)}</strong></div><div><span>925 silver, 1 gram</span><strong>AED ${num(g * 0.925)}</strong></div><div><span>Pure silver, 1 kilogram</span><strong>AED ${num(g * 1000, 0)}</strong></div></div>
<p class="note"><a href="https://metalcharts.org" rel="noopener">Metal prices by MetalCharts</a>, converted at the fixed rate of 1 USD = AED 3.6725.</p>
<h2>Silver by weight</h2>
<table><tr><th>Weight</th><th>Pure silver</th><th>925 silver</th></tr>${ws.map(([n, w]) => `<tr><td>${n}</td><td>${cell(g, w)}</td><td>${cell(g * 0.925, w)}</td></tr>`).join("")}</table>
${v.trend.length > 1 ? `<h2>Recent days</h2>\n<table><tr><th>Day</th><th>Pure silver, 1 gram</th></tr>${v.trend.slice().reverse().map(([d, n], i) => `<tr${i ? "" : ' class="today"'}><td>${esc(d)}</td><td>AED ${num(n)}</td></tr>`).join("")}</table>` : ""}
<h2>Why shops charge more</h2>
<p>This is the world market price of the metal, not a Dubai shop rate. Shops add their own margin, making charges on jewellery, and VAT where it applies. Ask for the price per gram and the making charge separately.</p>`,
    faq: [["What is the silver price per gram in AED today?", `Pure silver is AED ${num(g)} per gram at the world spot price (${v.asOf}). Shops charge more.`],
      ["What is 925 silver?", "925 or sterling silver is 92.5% silver mixed with another metal to make it harder. Most silver jewellery is 925."]]
  });
}

// ================= GRATUITY CALCULATOR =================
{
  const calc = (b, y) => Math.min(b / 30 * (21 * Math.min(y, 5) + 30 * Math.max(y - 5, 0)), b * 24);
  const ys = [1, 2, 3, 5, 7, 10];
  page({
    path: "/gratuity-calculator-uae/", updated: "25 Dec 2026", modified: "2026-12-25",
    title: "UAE Gratuity Calculator: End of Service Benefits | UAE Daily",
    desc: "Free UAE gratuity calculator for private-sector workers. Enter your basic salary and dates to estimate your end-of-service amount under the UAE Labour Law.",
    h1: "UAE gratuity calculator",
    lede: "Enter your basic salary and work dates to estimate your end-of-service gratuity in the private sector.",
    body: `<style>.gc{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}.gf{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px}.gc label{display:block;font-size:14px;color:var(--mut);margin-bottom:4px}.gc input{width:100%;font:inherit;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:#081c1e;color:var(--ink);color-scheme:dark}.gr{margin-top:18px;border-top:1px solid var(--line);padding-top:14px}.gr strong{display:block;font-size:34px;color:#fff}.gr p{margin:4px 0;color:var(--mut)}</style>
<div class="gc"><div class="gf">
<div><label for="gb">Basic salary per month (AED)</label><input id="gb" type="number" inputmode="decimal" min="0" value="5000"></div>
<div><label for="gs">First day of work</label><input id="gs" type="date"></div>
<div><label for="ge">Last day of work</label><input id="ge" type="date"></div>
<div><label for="gu">Unpaid leave days (if any)</label><input id="gu" type="number" inputmode="numeric" min="0" value="0"></div>
</div><div class="gr" id="gr" aria-live="polite"><p>Enter your first and last day of work to see the amount.</p></div></div>
<p class="note">Use basic salary only, not housing, transport or other allowances. Nothing you enter is sent or saved.</p>
<script>
(function(){var $=function(i){return document.getElementById(i)},f=function(n){return n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})},DAY=864e5;
function add(t,y){var d=new Date(t),m=d.getUTCMonth();d.setUTCFullYear(d.getUTCFullYear()+y);if(d.getUTCMonth()!==m)d.setUTCDate(0);return d.getTime()}
function run(){var b=parseFloat($("gb").value),s=Date.parse($("gs").value),e=Date.parse($("ge").value)+DAY,u=Math.max(0,Math.round(parseFloat($("gu").value)||0)),o=$("gr");
if(!(b>0)||isNaN(s)||isNaN(e)){o.innerHTML="<p>Enter your basic salary and your first and last day of work to see the amount.</p>";return}
s+=u*DAY;if(e<=s){o.innerHTML="<p>The last day must be after the first day.</p>";return}
var n=0;while(add(s,n+1)<=e)n++;var a=add(s,n),days=Math.round((e-a)/DAY),y=n+(e-a)/(add(s,n+1)-a),t=n+(n===1?" year":" years")+(days?" and "+days+(days===1?" day":" days"):"");
if(n<1){o.innerHTML="<p>Service counted: "+t+"</p><strong>AED 0.00</strong><p>Gratuity is due only after one full year of service.</p>";return}
var d=b/30,p=d*21*Math.min(y,5),q=d*30*Math.max(y-5,0),g=p+q,c=b*24;
o.innerHTML="<p>Estimated gratuity</p><strong>AED "+f(Math.min(g,c))+"</strong><p>Service counted: "+t+"</p><p>First 5 years, 21 days a year: AED "+f(p)+"</p>"+(q?"<p>After 5 years, 30 days a year: AED "+f(q)+"</p>":"")+(g>c?"<p>Limited here to 24 months of basic salary. The law caps the total at two years' wage, so ask MOHRE how your allowances are treated.</p>":"")}
["gb","gs","ge","gu"].forEach(function(i){$(i).addEventListener("input",run)});run()})();
</script>
<h2>How gratuity is worked out</h2>
<ul><li>You need at least one full year of continuous service.</li><li>For each of the first five years: 21 days of basic salary.</li><li>For each year after that: 30 days of basic salary.</li><li>Part years count in proportion once you pass one year.</li><li>Unpaid absence is not counted as service.</li><li>The total cannot be more than two years' wage.</li></ul>
<p>One day of basic salary is taken as the monthly basic salary divided by 30. Some employers use a slightly different daily rate.</p>
<h2>Examples</h2>
<table><tr><th>Basic salary</th>${ys.map(y => `<th>${y} year${y > 1 ? "s" : ""}</th>`).join("")}</tr>${[2000, 3000, 5000, 8000, 12000].map(b => `<tr><td>AED ${num(b, 0)}</td>${ys.map(y => `<td>AED ${num(calc(b, y), 0)}</td>`).join("")}</tr>`).join("")}</table>
<h2>When this estimate does not apply</h2>
<p>This is for full-time foreign workers in the private sector. UAE nationals come under pension rules. Part-time workers get a proportion. Employers in DIFC and ADGM, domestic workers and people in a workplace savings scheme follow different rules. Your employer can also deduct money you owe.</p>
<p class="note">This is an estimate, not legal advice. Confirm your amount with your employer or <a href="https://www.mohre.gov.ae" rel="noopener">MOHRE</a>. Rules: Federal Decree-Law No. 33 of 2021, Article 51.</p>`,
    faq: [["Is gratuity based on basic or total salary?", "It is based on your last basic salary. Housing, transport and other allowances are not included."],
      ["Do I get gratuity if I leave before one year?", "No. Gratuity is due after one full year of continuous service."],
      ["When must my employer pay it?", "All end-of-service dues must be paid within 14 days of the end of your contract."]]
  });
}

// ================= CURRENCIES =================
for (const [c, [name, sym, country, flag]] of Object.entries(CUR)) {
  const r = FX[c]; if (!(r > 0)) continue;
  const amounts = [1, 10, 50, 100, 500, 1000, 2000, 5000, 10000];
  const back = [100, 1000, 5000, 10000, 50000, 100000].map(n => n * (c === "INR" || c === "PKR" || c === "LKR" || c === "NPR" || c === "BDT" ? 1 : 0.1));
  const others = Object.keys(CUR).filter(x => x !== c);
  page({
    path: `/aed-to-${c.toLowerCase()}/`,
    title: `AED to ${c} Today (${fxAsOf}): 1 Dirham = ${sym.trim()} ${num(r)} | UAE Daily`,
    desc: `1 UAE dirham = ${num(r)} ${name}s today. Convert AED to ${c} for 100, 1,000 and 10,000 dirhams, and ${c} back to AED, at the mid-market rate.`,
    h1: `AED to ${c}: dirham to ${name} today`,
    updated: fxAsOf,
    lede: `${flag} <strong>1 AED = ${esc(sym)}${num(r)}</strong> and <strong>1,000 AED = ${esc(sym)}${num(r * 1000, 0)}</strong> at today's mid-market rate (${esc(fxAsOf)}).`,
    body: `<div class="big"><div><span>1 AED</span><strong>${esc(sym)}${num(r)}</strong></div><div><span>1,000 AED</span><strong>${esc(sym)}${num(r * 1000, 0)}</strong></div><div><span>1 ${c}</span><strong>AED ${num(1 / r, 4)}</strong></div></div>
<h2>UAE dirham to ${esc(name)}</h2>
<table><tr><th>AED</th><th>${c}</th></tr>${amounts.map(a => `<tr><td>AED ${num(a, 0)}</td><td>${esc(sym)}${num(a * r, a < 100 ? 2 : 0)}</td></tr>`).join("")}</table>
<h2>${esc(name)} to UAE dirham</h2>
<table><tr><th>${c}</th><th>AED</th></tr>${back.map(a => `<tr><td>${esc(sym)}${num(a, 0)}</td><td>AED ${num(a / r)}</td></tr>`).join("")}</table>
<p class="note">This is the mid-market rate, the one banks use between themselves. Exchange houses and apps in the UAE give a slightly lower rate and may add a fee, so compare the final amount ${esc(country === "the Philippines" ? "your family in the Philippines" : "your family in " + country)} will receive before sending.</p>
<h2>Other currencies from AED</h2>
<div class="more">${others.map(x => `<a href="/aed-to-${x.toLowerCase()}/">1 AED = ${esc(CUR[x][1])}${num(FX[x])} ${x}</a>`).join("")}</div>`,
    faq: [[`What is 1 AED in ${c} today?`, `1 UAE dirham is ${num(r)} ${name}s at today's mid-market rate (${fxAsOf}).`],
      [`How much is 1,000 AED in ${c}?`, `1,000 dirhams is about ${sym.trim()} ${num(r * 1000, 0)} at the mid-market rate. Exchange houses usually give a little less.`],
      ["Why is my exchange house rate different?", "Exchange houses add a margin to the mid-market rate and sometimes a fixed fee. Compare the total your family receives, not just the rate."]]
  });
}

// ================= PETROL =================
{
  const f = D.fuel, p = f.p, mon = f.month;
  page({
    path: "/petrol-price-uae/",
    title: `UAE Petrol Price ${mon}: Super 98 AED ${num(p[0][1])}, Special 95 AED ${num(p[1][1])} | UAE Daily`,
    desc: `UAE fuel prices for ${mon}: Super 98 AED ${num(p[0][1])}, Special 95 AED ${num(p[1][1])}, E-Plus 91 AED ${num(p[2][1])} and diesel AED ${num(p[3][1])} per litre.`,
    h1: `UAE petrol and diesel prices, ${mon}`,
    updated: mon,
    lede: `Super 98 costs <strong>AED ${num(p[0][1])}</strong> a litre and Special 95 costs <strong>AED ${num(p[1][1])}</strong> a litre in ${esc(mon)}. ${esc(f.next)}.`,
    body: `<div class="big">${p.map(([n, v]) => `<div><span>${esc(n)}, per litre</span><strong>AED ${num(v)}</strong></div>`).join("")}</div>
<h2>Change from last month</h2>
<table><tr><th>Fuel</th><th>${esc(mon)}</th><th>Last month</th><th>Change</th></tr>${p.map(([n, v, was]) => { const d = v - was; return `<tr><td>${esc(n)}</td><td>AED ${num(v)}</td><td>AED ${num(was)}</td><td>${d > 0 ? "▲" : d < 0 ? "▼" : "="} ${num(Math.abs(d))}</td></tr>`; }).join("")}</table>
<h2>Cost to fill up</h2>
<table><tr><th>Tank</th>${p.slice(0, 3).map(([n]) => `<th>${esc(n)}</th>`).join("")}</tr>${[40, 50, 60, 70].map(l => `<tr><td>${l} litres</td>${p.slice(0, 3).map(([, v]) => `<td>AED ${num(v * l)}</td>`).join("")}</tr>`).join("")}</table>
<p class="note">Prices are set by the UAE Fuel Price Committee and apply from the 1st of each month.</p>`,
    faq: [[`What is the petrol price in UAE in ${mon}?`, `Super 98 is AED ${num(p[0][1])}, Special 95 is AED ${num(p[1][1])} and E-Plus 91 is AED ${num(p[2][1])} per litre in ${mon}.`],
      [`What is the diesel price in UAE in ${mon}?`, `Diesel is AED ${num(p[3][1])} per litre in ${mon}.`],
      ["When are new UAE petrol prices announced?", "The UAE Fuel Price Committee announces the next month's prices on the last days of each month. They apply from the 1st."]]
  });
}

// ================= PRAYER TIMES =================
for (const [cname, lat, lng] of CITIES) {
  const T = prayerTimes(Y, M, Dd, lat, lng), tt = Object.fromEntries(T);
  const week = Array.from({ length: 7 }, (_, i) => { const x = dayAfter(i); return [x.lab, prayerTimes(x.y, x.m, x.d, lat, lng)]; });
  page({
    path: `/prayer-times-${slug(cname)}/`,
    title: `Prayer Times in ${cname} Today (${todayShort}): Fajr ${t12(tt.Fajr)}, Maghrib ${t12(tt.Maghrib)} | UAE Daily`,
    desc: `${cname} prayer times today, ${todayLong}: Fajr ${t12(tt.Fajr)}, Dhuhr ${t12(tt.Dhuhr)}, Asr ${t12(tt.Asr)}, Maghrib ${t12(tt.Maghrib)}, Isha ${t12(tt.Isha)}, plus the next 7 days.`,
    h1: `Prayer times in ${cname} today`,
    lede: `${esc(todayLong)}: Fajr <strong>${t12(tt.Fajr)}</strong>, Dhuhr <strong>${t12(tt.Dhuhr)}</strong>, Asr <strong>${t12(tt.Asr)}</strong>, Maghrib <strong>${t12(tt.Maghrib)}</strong> and Isha <strong>${t12(tt.Isha)}</strong>.`,
    body: `<div class="big">${T.map(([n, v]) => `<div><span>${n}</span><strong>${t12(v)}</strong></div>`).join("")}</div>
<h2>${esc(cname)} prayer times for the next 7 days</h2>
<table><tr><th>Day</th><th>Fajr</th><th>Sunrise</th><th>Dhuhr</th><th>Asr</th><th>Maghrib</th><th>Isha</th></tr>${week.map(([lab, w], i) => `<tr${i === 0 ? ' class="today"' : ""}><td>${esc(lab)}</td>${w.map(([, v]) => `<td>${t12(v)}</td>`).join("")}</tr>`).join("")}</table>
<p class="note">Calculated with the UAE method (Fajr and Isha at 18.2°, Shafi'i Asr) and the small adjustments used in published UAE timetables. Times can differ by a minute or two from your local mosque. Confirm on the official <a href="https://www.awqaf.gov.ae" rel="noopener">Awqaf</a> website.</p>
<h2>Other emirates</h2>
<div class="more">${CITIES.filter(x => x[0] !== cname).map(x => `<a href="/prayer-times-${slug(x[0])}/">${esc(x[0])}</a>`).join("")}</div>`,
    faq: [[`What time is Fajr in ${cname} today?`, `Fajr is at ${t12(tt.Fajr)} in ${cname} today (${todayShort}). Sunrise is at ${t12(tt.Sunrise)}.`],
      [`What time is Maghrib in ${cname} today?`, `Maghrib is at ${t12(tt.Maghrib)} in ${cname} today (${todayShort}).`],
      [`What time is Isha in ${cname} today?`, `Isha is at ${t12(tt.Isha)} in ${cname} today (${todayShort}).`]]
  });
}

// ================= HOLIDAYS 2027 =================
{
  const HOL = [["1 Jan", "Friday", "New Year's Day", "Fixed date. With the weekend it makes a 3-day break."],
    ["9–11 Mar (expected)", "Tuesday–Thursday", "Eid Al Fitr", "Depends on the moon sighting at the end of Ramadan."],
    ["15–18 May (expected)", "Saturday–Tuesday", "Arafah Day and Eid Al Adha", "Depends on the moon sighting for Dhul Hijjah."],
    ["6 Jun (expected)", "Sunday", "Islamic New Year (Hijri New Year)", "Depends on the moon sighting."],
    ["14 Aug (expected)", "Saturday", "Prophet Muhammad's Birthday", "Depends on the moon sighting."],
    ["2–3 Dec", "Thursday–Friday", "UAE National Day (Eid Al Etihad)", "Fixed dates. With the weekend it makes a 4-day break."]];
  page({
    path: "/uae-public-holidays-2027/",
    title: "UAE Public Holidays 2027: Full List with Expected Eid Dates | UAE Daily",
    desc: "All UAE public holidays in 2027: New Year, Eid Al Fitr, Arafah Day and Eid Al Adha, Islamic New Year, the Prophet's Birthday and National Day, with long weekends.",
    h1: "UAE public holidays 2027",
    lede: "The full list of public holidays in the UAE for 2027, with the long weekends. Islamic holidays depend on the moon sighting, so their dates are expected and may move by a day.",
    body: `<table><tr><th>Date</th><th>Day</th><th>Holiday</th><th>Note</th></tr>${HOL.map(h => `<tr><td>${esc(h[0])}</td><td>${esc(h[1])}</td><td><strong>${esc(h[2])}</strong></td><td>${esc(h[3])}</td></tr>`).join("")}</table>
<p class="note">The UAE Cabinet confirms each holiday, usually a few days before. Private-sector holidays normally match the public sector. Some holidays may be moved to Friday to create a long weekend.</p>`,
    faq: [["When is Eid Al Fitr 2027 in the UAE?", "Eid Al Fitr is expected on Tuesday 9 March 2027, with the holiday expected from 9 to 11 March. The exact date depends on the moon sighting."],
      ["When is Eid Al Adha 2027 in the UAE?", "Arafah Day is expected on 15 May 2027 and Eid Al Adha on 16 May, with the break expected from 15 to 18 May."],
      ["When is UAE National Day 2027?", "UAE National Day (Eid Al Etihad) holidays are on 2 and 3 December 2027, Thursday and Friday, making a 4-day weekend."],
      ["How many public holidays does the UAE have in 2027?", "The UAE has six public holiday occasions in 2027, adding up to around 12 days off depending on the moon sighting."]]
  });
}

// ================= RAMADAN 2027 =================
{
  const RS = Date.UTC(2027, 1, 8), dub = CITIES[0];
  const rows = Array.from({ length: 30 }, (_, i) => { const dt = new Date(RS + i * 864e5), y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate(); const T = Object.fromEntries(prayerTimes(y, m, d, dub[1], dub[2])); return [i + 1, dt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }), T.Fajr, T.Maghrib, `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`]; });
  const daysTo = Math.round((RS - Date.UTC(Y, M - 1, Dd)) / 864e5);
  page({
    path: "/ramadan-2027-uae/",
    title: "Ramadan 2027 UAE: Start Date, Suhoor and Iftar Times for Dubai | UAE Daily",
    desc: "Ramadan 2027 in the UAE is expected to start on Monday 8 February 2027. Full 30-day Suhoor (Fajr) and Iftar (Maghrib) timetable for Dubai, and Eid Al Fitr dates.",
    h1: "Ramadan 2027 in the UAE",
    lede: `Ramadan 2027 is expected to begin on <strong>Monday 8 February 2027</strong>${daysTo > 0 ? `, ${daysTo} days from today` : ""}, depending on the moon sighting. Eid Al Fitr is expected on 9 or 10 March.`,
    body: `<h2>Dubai Suhoor and Iftar timetable</h2>
<table><tr><th>Day</th><th>Date</th><th>Suhoor ends (Fajr)</th><th>Iftar (Maghrib)</th></tr>${rows.map(([i, lab, f, m, d]) => `<tr${d === ymd ? ' class="today"' : ""}><td>${i}</td><td>${esc(lab)}</td><td>${t12(f)}</td><td>${t12(m)}</td></tr>`).join("")}</table>
<p class="note">Times are calculated for Dubai with the UAE method. Other emirates differ by a few minutes: Abu Dhabi is up to 5 minutes later and Fujairah about 4 minutes earlier. The UAE Daily home page shows the timetable for each emirate during Ramadan. Confirm with <a href="https://www.awqaf.gov.ae" rel="noopener">Awqaf</a>.</p>`,
    faq: [["When does Ramadan 2027 start in the UAE?", "Ramadan 2027 is expected to start on Monday 8 February 2027. The UAE moon-sighting committee confirms the date the evening before."],
      ["When is Eid Al Fitr 2027?", "Eid Al Fitr 2027 is expected on Tuesday 9 March or Wednesday 10 March, depending on whether Ramadan lasts 29 or 30 days."],
      ["What are the working hours during Ramadan in the UAE?", "Working hours are usually reduced by two hours a day for private-sector employees during Ramadan. Government offices announce their own reduced hours."]]
  });
}

// ================= ABOUT, CONTACT, PRIVACY =================
// The Contact page and its links appear once CONTACT_EMAIL (top of this file) is filled in.
// The footer in index.html has its own Contact link.
// Change INFO_DATE when the wording of these pages changes.
const INFO_DATE = { updated: "27 Dec 2026", modified: "2026-12-27" };
const mail = `<a href="mailto:${esc(CONTACT_EMAIL)}">${esc(CONTACT_EMAIL)}</a>`;
page({
  path: "/about/", ...INFO_DATE,
  title: "About UAE Daily: Who It Is For and Where the Figures Come From",
  desc: "UAE Daily is a free, independent page with gold rates, currency, prayer times, petrol prices and weather for people living in the UAE. See where each figure comes from.",
  h1: "About UAE Daily",
  lede: "UAE Daily puts the figures people in the UAE check every day on one free page: gold, currency, prayer times, petrol prices and weather.",
  body: `<p>There is no account to create and nothing to pay. The main page can be read in English, Malayalam, Hindi, Urdu and Arabic.</p>
<h2>Where the figures come from</h2>
<table><tr><th>Figure</th><th>Source</th></tr>
<tr><td>Gold</td><td>Dubai Jewellery Group retail rates, as published on alanchand.com</td></tr>
<tr><td>Gold in India</td><td>Market rate from <a href="https://www.goldpricesindia.com" rel="noopener">GoldPricesIndia.com</a></td></tr>
<tr><td>Silver</td><td>World spot price from <a href="https://metalcharts.org" rel="noopener">MetalCharts</a>, converted to dirhams</td></tr>
<tr><td>Currency</td><td>Mid-market rates from <a href="https://exchangerates.dev" rel="noopener">exchangerates.dev</a>, refreshed about every hour, with <a href="https://www.exchangerate-api.com" rel="noopener">ExchangeRate-API</a> as a backup</td></tr>
<tr><td>Petrol</td><td>UAE Fuel Price Committee prices, as reported by Khaleej Times</td></tr>
<tr><td>Prayer times</td><td>Calculated for each city with the UAE method</td></tr>
<tr><td>Weather</td><td><a href="https://open-meteo.com" rel="noopener">Open-Meteo</a></td></tr></table>
<h2>How often it is updated</h2>
<p>Saved figures are checked automatically several times a day, starting early in the morning. If a source is unavailable or a new figure looks wrong, the last saved figure stays in place, so check the date shown beside it.</p>
<h2>Please check before you act</h2>
<p>Figures are for reference only. Exchange houses and jewellers set their own prices, and jewellers add making charges and VAT. Confirm prayer times with <a href="https://www.awqaf.gov.ae" rel="noopener">Awqaf</a> or your mosque.</p>
<h2>Who runs this site</h2>
<p>UAE Daily is run by an individual based in Dubai. It is not a news site or a company. It is not connected to UAE Daily Magazine or to any government entity, bank, exchange house or jeweller.${CONTACT_EMAIL ? ' Found a mistake? <a href="/contact/">Tell us</a>.' : ""}</p>
<h2>Your safety</h2>
<p>We never ask for passwords, Emirates ID numbers or bank details. The site has no logins and takes no payments. If a message or page using our name asks for any of these, it is not from us.</p>`
});
if (CONTACT_EMAIL) page({
  path: "/contact/", ...INFO_DATE,
  title: "Contact UAE Daily: Corrections, Suggestions and Questions",
  desc: "How to contact UAE Daily to report a wrong figure, suggest a feature or ask a question about the site.",
  h1: "Contact UAE Daily",
  lede: `Email us at ${mail}.`,
  body: `<h2>Reporting a wrong figure</h2>
<p>Please tell us which figure is wrong, the date and time you saw it, and the correct figure with its source if you have it.</p>
<h2>Suggestions</h2>
<p>Ideas for another currency, a new page or a better translation are welcome.</p>
<h2>What we cannot help with</h2>
<p>UAE Daily is an information site. We cannot handle visa, Emirates ID, fine or licence cases, and we do not buy, sell or exchange gold or currency. Please contact the relevant authority or business.</p>
<p class="note">Please do not send passport, Emirates ID, bank or card details by email.</p>`
});
page({
  path: "/privacy/", ...INFO_DATE,
  title: "Privacy Policy | UAE Daily",
  desc: "What UAE Daily does and does not collect: no accounts, a cookie-free visitor counter, settings saved only in your own browser, and how advertising would work.",
  h1: "Privacy policy",
  lede: "UAE Daily has no accounts and does not ask for your name, phone number or location. This page explains what happens when you visit.",
  body: `<h2>Saved in your own browser</h2>
<p>Your chosen city, language, currency rate alert and whether you closed the install message are saved in your browser, on your device. They are not sent to us. An offline copy of the page may also be saved. The “Clear my saved settings” button at the bottom of the main page removes all of it, and so does clearing this site's data in your browser.</p>
<h2>Expiry reminders</h2>
<p>The document type and date you enter are not sent to UAE Daily or stored by us. If you choose Google Calendar or Outlook, the reminder details are passed to that service when you open its link.</p>
<h2>Gratuity calculator</h2>
<p>The salary and dates you enter are worked out in your browser. They are not sent to us or saved.</p>
<h2>Notifications</h2>
<p>If you set a rate alert, your browser may ask to show notifications. You can refuse, or turn them off later in your browser settings.</p>
<h2>Visitor counter</h2>
<p>We use GoatCounter to count visits. It does not use cookies. It reports things such as the page viewed, the site you came from, browser type, screen size and country. It says it does not store IP addresses. See the <a href="https://www.goatcounter.com/privacy" rel="noopener">GoatCounter privacy policy</a>.</p>
<h2>Other services that help run the site</h2>
<p>Your browser connects directly to these services, so they receive your IP address and basic browser details, as with any website:</p>
<ul>
<li><strong>GitHub Pages</strong> hosts the site and logs visitor IP addresses for security. See the <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" rel="noopener">GitHub privacy statement</a>.</li>
<li><strong>Google Fonts</strong> supplies lettering on the main page.</li>
<li><strong>ExchangeRate-API</strong> supplies currency rates on the main page when our saved rate is out of date.</li>
<li><strong>Open-Meteo</strong> supplies the weather on the main page. It receives the coordinates of the city you pick from the list, not your actual location.</li>
</ul>
<h2>Links and sharing</h2>
<p>Links to WhatsApp, government sites and other websites open services with their own privacy policies.</p>
<h2>Advertising</h2>
<p>UAE Daily does not show advertising at present. We may add it later, for example through Google AdSense, to help cover the cost of running the site. This page will be updated when that happens.</p>
<p>If ads are added:</p>
<ul>
<li>Third-party vendors, including Google, may use cookies to show ads based on your earlier visits to this site or other websites.</li>
<li>You can turn off personalised ads from Google in <a href="https://adssettings.google.com" rel="noopener">Google Ads Settings</a>. For some other vendors, you can opt out at <a href="https://www.aboutads.info" rel="noopener">aboutads.info</a>.</li>
<li>Google explains how it uses data from sites like this one in <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">its partner sites policy</a>.</li>
</ul>
${CONTACT_EMAIL ? `<h2>If you email us</h2>
<p>We use your email address and message only to reply and to fix the problem you report. You can ask us to delete your message at any time.</p>
` : ""}<h2>Changes</h2>
<p>${CONTACT_EMAIL ? 'Ask anything through the <a href="/contact/">contact page</a>. ' : ""}When this policy changes, the date at the top changes too.</p>`
});

page({
  path: "/terms/", ...INFO_DATE,
  title: "Terms and Disclaimer | UAE Daily",
  desc: "What you can expect from UAE Daily: reference figures only, no financial advice, no link to the UAE Government, and how to report a mistake.",
  h1: "Terms and disclaimer",
  lede: "Please read this before you rely on a figure from this site. By using UAE Daily you accept these terms.",
  body: `<h2>Not a government website</h2>
<p>UAE Daily is an independent informational platform and is not affiliated with, endorsed by or operated by the UAE Government or any government authority. Users should verify important information directly with the relevant official authorities.</p>
<p>Links to government websites are there to help you reach the official service. We cannot see or handle your visa, Emirates ID, fine or labour case.</p>
<h2>Figures are for reference only</h2>
<p>We take care to show correct figures, but they can be late, incomplete or wrong. Each section shows its own date or time. If a new figure cannot be collected, the last saved one stays in place, and the main page shows a warning when gold, currency, petrol or weather figures become old.</p>
<ul>
<li><strong>Gold and silver:</strong> jewellers set their own prices and add making charges and VAT. The silver price is a world market price, not a shop price.</li>
<li><strong>Currency:</strong> we show mid-market rates. Banks and exchange houses use their own rates and fees, so you will normally receive less.</li>
<li><strong>Prayer times:</strong> these are calculated and can differ by a minute or more. Follow your mosque or the official Awqaf timings.</li>
<li><strong>Parking, Salik and metro:</strong> we show the usual timings. They can change for holidays, Ramadan and events, so check the sign or the operator.</li>
<li><strong>Holidays and Ramadan:</strong> Islamic dates depend on the moon and are expected dates until they are announced.</li>
<li><strong>Gratuity calculator:</strong> the result is an estimate, not legal advice. Your contract and MOHRE decide the final amount.</li>
</ul>
<h2>No financial advice</h2>
<p>Nothing on this site is investment, financial, legal or tax advice, or a suggestion to buy, sell or exchange gold or currency. Please check with a licensed professional before making a decision about money.</p>
<h2>Our responsibility</h2>
<p>The site is free and provided as it is. As far as the law allows, we are not responsible for a loss that comes from relying on its figures, or from the site being unavailable.</p>
<h2>Copyright and sources</h2>
<p>You may share our images and messages with family, friends and groups. Please do not copy the site or collect its figures automatically for another service. Figures and names that belong to other organisations remain theirs, and the <a href="/about/">About page</a> lists where each figure comes from. If you believe something here uses your work without permission, please ${CONTACT_EMAIL ? '<a href="/contact/">contact us</a>' : "tell us"} and we will look into it.</p>
<h2>Report a mistake</h2>
<p>${CONTACT_EMAIL ? 'Tell us through the <a href="/contact/">contact page</a>. ' : ""}Please include the figure, the time you saw it and the correct figure if you have it.</p>
<h2>Changes</h2>
<p>We may change these terms. The date at the top shows the latest version. See also our <a href="/privacy/">privacy policy</a>.</p>`
});

// ================= SITEMAP =================
// keep pages built on earlier runs (e.g. a currency whose live rate failed today) in the sitemap
const ALL = ["/gold-rate-dubai/", ...Object.keys(CUR).map(c => `/aed-to-${c.toLowerCase()}/`), "/petrol-price-uae/", ...CITIES.map(c => `/prayer-times-${slug(c[0])}/`), "/uae-public-holidays-2027/", "/ramadan-2027-uae/", "/gold-dubai-vs-india/", "/silver-price-aed/", "/gratuity-calculator-uae/", "/about/", "/contact/", "/privacy/", "/terms/"];
const urls = ["/", ...ALL.filter(u => PAGES.includes(u) || existsSync(u.replace(/^\/|\/$/g, "") + "/index.html"))];
writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${SITE}${u}</loc>
    <lastmod>${ymd}</lastmod>
    <changefreq>daily</changefreq>
    <priority>${u === "/" ? "1.0" : "0.8"}</priority>
  </url>`).join("\n")}
</urlset>
`);
console.log(`built ${PAGES.length} pages`);
