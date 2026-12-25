// UAE Daily: refreshes the saved figures in index.html (the `const D = {...};` block).
// Runs on GitHub Actions 3 times a day. Any figure that can't be fetched or looks wrong keeps its old value.
import { readFileSync, writeFileSync } from "node:fs";

const FILE = "index.html";
const TZ = "Asia/Dubai";
const UA = { "user-agent": "Mozilla/5.0 (compatible; UAE-Daily-updater/1.0; +https://uaedaily.net/)", "accept-language": "en" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const log = (...a) => console.log(...a);

const now = new Date();
const part = (opts) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...opts }).format(now);
const dD = +part({ day: "numeric" }), dM = MONTHS.indexOf(part({ month: "long" })), dY = +part({ year: "numeric" }), dH = +part({ hour: "numeric", hourCycle: "h23" });
const mon3 = MONTHS[dM].slice(0, 3);
const todayLabel = `${dD} ${mon3}`;
const session = dH < 12 ? "morning" : dH < 17 ? "afternoon" : "evening";
const wday = part({ weekday: "short" });

async function get(url, type = "text") {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return type === "json" ? r.json() : r.text();
}
const f2 = (n) => Number(n).toFixed(2);
const near = (a, b, pct) => Math.abs(a - b) / b <= pct / 100;

// ---- read the current data block
const html = readFileSync(FILE, "utf8");
const start = html.indexOf("const D = {");
const end = html.indexOf("\n};", start) + 3;
if (start < 0 || end < 3) throw new Error("data block not found");
const D = new Function("return " + html.slice(start + "const D = ".length, end - 1))();
const report = [];

// ---- 1. Gold (Dubai Jewellery Group suggested retail, via alanchand.com)
try {
  const page = await get("https://alanchand.com/en/gold-price/dubai");
  const dm = page.match(/Gold rate in Dubai today \((\d{1,2}) ([A-Za-z]+) (\d{4})\)/);
  const k = ["24", "22", "21", "18"].map(c => { const m = page.match(new RegExp(`<th[^>]*>\\s*${c}K gold\\s*</th>\\s*<td>\\s*<b>\\s*([\\d.]+)\\s*</b>`)); return m ? +m[1] : NaN; });
  const srcToday = dm && +dm[1] === dD && dm[2] === MONTHS[dM] && +dm[3] === dY;
  const prev24 = D.gold.k[0][1];
  if (!srcToday) report.push(`gold: source not dated today (${dm ? dm.slice(1).join(" ") : "no date"}), kept`);
  else if (k.some(isNaN) || !(k[0] > k[1] && k[1] > k[2] && k[2] > k[3])) report.push(`gold: bad figures ${k}, kept`);
  else if (!near(k[0], prev24, 8)) report.push(`gold: 24K ${k[0]} too far from ${prev24}, kept`);
  else {
    D.gold.k = D.gold.k.map(([n], i) => [n, k[i]]);
    D.gold.asOf = `${dD} ${mon3} ${dY}, ${session}`;
    const tr = D.gold.trend;
    if (tr.length && tr[tr.length - 1][0] === todayLabel) tr[tr.length - 1][1] = k[0]; else tr.push([todayLabel, k[0]]);
    D.gold.trend = tr.slice(-7);
    report.push(`gold: 24K ${prev24} -> ${k[0]}`);
  }
} catch (e) { report.push("gold: " + e.message); }

// ---- 1b. Gold in India, rupees per gram (goldpricesindia.com), for the Dubai vs India comparison
try {
  const t = (await get("https://www.goldpricesindia.com/")).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const n = m => m ? +m[1].replace(/,/g, "") : NaN;
  const a = n(t.match(/Gold Price Today in India is\s*([\d,]+)\s*Indian Rupee/i));
  let b = n(t.match(/22K jewellery gold is\s*₹?\s*([\d,]+)\s*per 10 grams/i)) / 10;
  if (!(Math.abs(b / a - 22 / 24) < 0.01)) b = Math.round(a * 22 / 24);
  const m = t.match(/(?:Last update:|As of last update at)\s*\w+,\s*(\d{1,2}) ([A-Za-z]+) (\d{4})/i);
  const mi = m ? MONTHS.indexOf(m[2]) : -1;
  const age = mi < 0 ? NaN : Math.round((Date.UTC(dY, dM, dD) - Date.UTC(+m[3], mi, +m[1])) / 864e5);
  const old = D.india;
  if (!(a > 0)) report.push("india gold: price not found, kept");
  else if (!(age >= -1 && age <= 2)) report.push(`india gold: source date not recent (${m ? m[0] : "none"}), kept`);
  else if (old && !near(a, old.k[0], 8)) report.push(`india gold: ${a} too far from ${old.k[0]}, kept`);
  else { D.india = { day: `${+m[3]}-${String(mi + 1).padStart(2, "0")}-${String(+m[1]).padStart(2, "0")}`, k: [a, Math.round(b)] }; report.push(`india gold: 24K ${old ? old.k[0] : "-"} -> ${a}`); }
} catch (e) { report.push("india gold: " + e.message); }

// ---- 1c. Silver, world spot price in dirhams per gram (metalcharts.org; free plan allows 200 calls a month, so at most one every 4 hours)
if (!process.env.METALCHARTS_KEY) report.push("silver: METALCHARTS_KEY secret not set, kept");
else if (D.silver && now - Date.parse(D.silver.checked) < 4 * 36e5 - 6e5) report.push("silver: checked recently, kept");
else try {
  const r = await fetch("https://api.metalcharts.org/v1/prices", { headers: { ...UA, authorization: "Bearer " + process.env.METALCHARTS_KEY.trim() }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const x = (await r.json())?.data?.XAG, ts = Date.parse(x?.timestamp), g = x?.price * 3.6725 / 31.1034768;
  if (!(x?.price > 0) || x.currency !== "USD" || x.unit !== "toz") report.push("silver: unexpected reply, kept");
  else if (!(now - ts < 4 * 864e5)) report.push(`silver: old price (${x.timestamp}), kept`);
  else if (D.silver && !near(g, D.silver.g, 15)) report.push(`silver: ${f2(g)} too far from ${f2(D.silver.g)}, kept`);
  else {
    const p = o => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o }).format(ts);
    const lab = `${+p({ day: "numeric" })} ${p({ month: "short" })}`, tr = D.silver?.trend || [];
    if (tr.length && tr[tr.length - 1][0] === lab) tr[tr.length - 1][1] = g; else tr.push([lab, g]);
    report.push(`silver: ${D.silver ? f2(D.silver.g) : "-"} -> ${f2(g)} AED per gram`);
    D.silver = { asOf: `${lab} ${p({ year: "numeric" })}`, time: new Date(ts).toISOString(), checked: now.toISOString(), g, trend: tr.slice(-7) };
  }
} catch (e) { report.push("silver: " + e.message); }

// ---- 2. Currency fallback (open.er-api.com)
try {
  const j = await get("https://open.er-api.com/v6/latest/AED", "json");
  if (j.result !== "success") throw new Error("fx result " + j.result);
  const upd = {}; let ok = true;
  for (const c of ["INR", "PKR", "PHP"]) { const v = j.rates[c]; if (!(v > 0) || !near(v, D.fx.perAED[c], 3)) ok = false; upd[c] = v; }
  if (!ok) report.push(`fx: rates look wrong ${JSON.stringify(upd)}, kept`);
  else {
    const prev = D.fx.perAED.INR;
    Object.assign(D.fx.perAED, upd);
    const t = new Date(j.time_last_update_unix * 1000);
    const p = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o }).format(t);
    D.fx.asOf = `Rates as of ${+p({ day: "numeric" })} ${p({ month: "short" })} ${p({ year: "numeric" })}, ${p({ hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?(am|pm)/i, (m, x) => " " + x.toUpperCase())}`;
    report.push(`fx: INR ${f2(prev)} -> ${f2(upd.INR)}`);
  }
} catch (e) { report.push("fx: " + e.message); }

// ---- 3. Weather fallback for Dubai (open-meteo.com)
try {
  const j = await get("https://api.open-meteo.com/v1/forecast?latitude=25.2048&longitude=55.2708&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FDubai&forecast_days=7", "json");
  const W = c => c === 0 ? "Clear" : c <= 2 ? "Partly cloudy" : c === 3 ? "Cloudy" : c <= 48 ? "Fog" : c <= 67 ? "Rain" : c <= 79 ? "Cloudy" : c <= 82 ? "Showers" : c <= 86 ? "Cloudy" : "Thunderstorm";
  const days = j.daily.time.map((t, i) => [new Date(t + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }), Math.round(j.daily.temperature_2m_max[i]), Math.round(j.daily.temperature_2m_min[i]), W(j.daily.weather_code[i])]);
  const nowT = Math.round(j.current.temperature_2m);
  if (days.length !== 7 || days.some(d => !(d[1] > -5 && d[1] < 55 && d[2] > -10 && d[2] <= d[1])) || !(nowT > -5 && nowT < 55)) report.push("weather: odd forecast, kept");
  else { D.weather = { asOf: `Saved Dubai forecast from ${wday} ${dD} ${mon3} ${dY}`, city: "Dubai", now: nowT, text: W(j.current.weather_code), days }; report.push(`weather: ${nowT}°C ${D.weather.text}`); }
} catch (e) { report.push("weather: " + e.message); }

// ---- 4. Petrol (UAE Fuel Price Committee, via Khaleej Times' monthly announcement)
async function fuelFor(mi, y) {
  const slug = `uae-petrol-diesel-prices-${MONTHS[mi].toLowerCase()}-${y}-announced`;
  for (const u of [`https://www.khaleejtimes.com/business/energy/${slug}`, `https://www.khaleejtimes.com/energy/${slug}`, `https://www.khaleejtimes.com/uae/${slug}`]) {
    try {
      const t = (await get(u)).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
      const pick = re => { const m = t.match(re); return m ? +m[1] : NaN; };
      const v = [pick(/Super 98[^.]{0,80}?Dh\s?(\d\.\d{2})/i), pick(/Special 95[^.]{0,80}?Dh\s?(\d\.\d{2})/i), pick(/E-Plus 91?[^.]{0,80}?Dh\s?(\d\.\d{2})/i), pick(/Diesel[^.]{0,80}?Dh\s?(\d\.\d{2})/i)];
      if (v.every(x => x >= 2 && x <= 5) && v[0] > v[1] && v[1] > v[2]) return v;
    } catch (e) { /* try next */ }
  }
  return null;
}
try {
  const cur = `${MONTHS[dM]} ${dY}`;
  if (D.fuel.month !== cur) {
    const v = await fuelFor(dM, dY);
    if (!v) report.push(`fuel: ${cur} prices not found yet, kept ${D.fuel.month}`);
    else {
      D.fuel.p = D.fuel.p.map(([n, now, was, col], i) => [n, v[i], now, col]);
      D.fuel.month = cur;
      const nm = (dM + 1) % 12;
      D.fuel.next = `${MONTHS[nm]} prices are announced at the end of ${MONTHS[dM]}`;
      report.push(`fuel: new ${cur} prices, Super 98 ${f2(v[0])}`);
    }
  } else if (dD >= 25) {
    const nm = (dM + 1) % 12, ny = nm === 0 ? dY + 1 : dY;
    const v = await fuelFor(nm, ny);
    if (v) { D.fuel.next = `${MONTHS[nm]} prices announced: Super 98 AED ${f2(v[0])} a litre from 1 ${MONTHS[nm]}`; report.push(`fuel: ${MONTHS[nm]} announced, Super 98 ${f2(v[0])}`); }
    else report.push(`fuel: ${MONTHS[nm]} not announced yet`);
  } else report.push("fuel: no change this month");
} catch (e) { report.push("fuel: " + e.message); }

// ---- write the block back in the same format
const q = s => JSON.stringify(s);
const block = `const D = {
  gold: { asOf: ${q(D.gold.asOf)}, k: [${D.gold.k.map(([n, v]) => `[${q(n)}, ${f2(v)}]`).join(", ")}],
    trend: [${D.gold.trend.map(([n, v]) => `[${q(n)}, ${f2(v)}]`).join(", ")}] },
  // Gold in India, rupees per gram [24K, 22K]
  india: { day: ${q(D.india.day)}, k: [${D.india.k.join(", ")}] },${D.silver ? `
  // Silver, world spot price, AED per gram
  silver: { asOf: ${q(D.silver.asOf)}, time: ${q(D.silver.time)}, checked: ${q(D.silver.checked)}, g: ${D.silver.g.toFixed(4)}, trend: [${D.silver.trend.map(([n, v]) => `[${q(n)}, ${f2(v)}]`).join(", ")}] },` : ""}
  fuel: { month: ${q(D.fuel.month)}, next: ${q(D.fuel.next)}, p: [${D.fuel.p.map(([n, a, b, c]) => `[${q(n)}, ${f2(a)}, ${f2(b)}, ${q(c)}]`).join(", ")}] },
  // Saved figures, shown only when live data can't load
  fx: { asOf: ${q(D.fx.asOf)}, perAED: { INR: ${f2(D.fx.perAED.INR)}, PKR: ${f2(D.fx.perAED.PKR)}, PHP: ${f2(D.fx.perAED.PHP)}, USD: 1 / 3.6725 } },
  weather: { asOf: ${q(D.weather.asOf)}, city: ${q(D.weather.city)}, now: ${D.weather.now}, text: ${q(D.weather.text)}, days: [${D.weather.days.map(([a, b, c, d]) => `[${q(a)}, ${b}, ${c}, ${q(d)}]`).join(", ")}] }
};`;
const out = html.slice(0, start) + block + html.slice(end);
new Function(block.replace("const D =", "return"))(); // must still parse
if (out !== html) writeFileSync(FILE, out);
log(report.join("\n"));
log(out !== html ? "CHANGED" : "NO CHANGE");
