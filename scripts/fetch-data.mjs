#!/usr/bin/env node
/**
 * Daily data fetcher for Jimmy's Global Economic Dashboard.
 * Zero external npm dependencies (uses Node 20+ native fetch).
 * Preserves last good data per indicator and marks stale if a source fails
 * or returns a severely truncated series.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { archiveGeopolitics } from "./archive-geopolitics.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DATA_DIR = path.join(ROOT, "public", "data");
const INDICATORS_PATH = path.join(PUBLIC_DATA_DIR, "indicators.json");
const NEWS_PATH = path.join(PUBLIC_DATA_DIR, "geopolitics-news.json");
const GEO_SRC = path.join(ROOT, "data", "geopolitics.json");
const GEO_ARCHIVE = path.join(ROOT, "data", "geopolitics-archive.json");
const GEO_DST = path.join(PUBLIC_DATA_DIR, "geopolitics.json");
const CB_CAL_PATH = path.join(ROOT, "data", "central-bank-calendar.json");
const FRED_CACHE_PATH = path.join(ROOT, "data", "fred-cache.json");
const FRED_CACHE_SKIP_DIRECT_HOURS = 36;
const FRED_CACHE_STALE_HOURS = 72;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

fs.mkdirSync(PUBLIC_DATA_DIR, { recursive: true });

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function nowTaipeiISO() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false
  });
  return fmt.format(now).replace(" ", "T") + "+08:00";
}

function loadPrevIndicators() {
  try {
    if (fs.existsSync(INDICATORS_PATH)) {
      return JSON.parse(fs.readFileSync(INDICATORS_PATH, "utf8"));
    }
  } catch (e) {
    console.warn("Could not read previous indicators.json:", e.message);
  }
  return { indicators: {} };
}

async function fetchText(url, timeoutMs = 15000, headers = {}, retries = 0) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { "User-Agent": UA, ...headers }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
      }
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr;
}

async function fetchJson(url, timeoutMs = 15000, headers = {}, retries = 0) {
  const text = await fetchText(url, timeoutMs, headers, retries);
  return JSON.parse(text);
}

// --- Yahoo Finance daily series (3 years) ---
async function fetchYahoo(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3y&interval=1d`;
  const data = await fetchJson(url, 15000, {}, 1);
  const res = data?.chart?.result?.[0];
  if (!res) throw new Error("Empty Yahoo chart result");
  const ts = res.timestamp || [];
  const closes = res.indicators?.quote?.[0]?.close || [];
  const series = [];
  for (let i = 0; i < ts.length; i++) {
    const v = closes[i];
    if (v == null || !Number.isFinite(v)) continue;
    const d = new Date(ts[i] * 1000).toISOString().slice(0, 10);
    if (series.length && series[series.length - 1].date === d) {
      series[series.length - 1].value = Number(v.toFixed(4));
    } else {
      series.push({ date: d, value: Number(v.toFixed(4)) });
    }
  }
  if (!series.length) throw new Error("No valid prices");
  return {
    series,
    currency: res.meta?.currency || null,
    symbol: res.meta?.symbol || symbol
  };
}

// --- Tencent Finance daily kline for CSI 300 (sh000300) ---
async function fetchTencentCsi300(days = 620) {
  const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh000300,day,,,${days},`;
  const data = await fetchJson(url, 18000, {}, 1);
  const rows = data?.data?.sh000300?.day || [];
  const series = [];
  for (const r of rows) {
    // [date, open, close, high, low, volume]
    const date = String(r?.[0] || "").trim();
    const close = Number(r?.[2]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(close)) continue;
    if (series.length && series[series.length - 1].date === date) {
      series[series.length - 1].value = Number(close.toFixed(4));
    } else {
      series.push({ date, value: Number(close.toFixed(4)) });
    }
  }
  series.sort((a, b) => a.date.localeCompare(b.date));
  if (series.length < 30) throw new Error(`Tencent CSI300 returned too few rows (${series.length})`);
  return { series, currency: "CNY" };
}

// --- Sina Finance real offshore USD/CNH daily kline (fx_susdcnh) ---
async function fetchSinaUsdCnh() {
  const url = "https://vip.stock.finance.sina.com.cn/forex/api/jsonp.php/x/NewForexService.getDayKLine?symbol=fx_susdcnh";
  const raw = await fetchText(url, 18000, { Referer: "https://finance.sina.com.cn" }, 1);
  const m = raw.match(/x\("([^"]+)"\)/);
  if (!m) throw new Error("Unexpected Sina fx_susdcnh payload");
  const rows = m[1].split("|").filter(Boolean);
  const series = [];
  for (const row of rows) {
    // date,open,low,high,close
    const parts = row.split(",");
    const date = String(parts[0] || "").trim();
    const close = Number(parts[4]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(close) || close <= 0) continue;
    if (series.length && series[series.length - 1].date === date) {
      series[series.length - 1].value = Number(close.toFixed(4));
    } else {
      series.push({ date, value: Number(close.toFixed(4)) });
    }
  }
  series.sort((a, b) => a.date.localeCompare(b.date));
  // Keep last ~3 years (~800 trading days) for full 2Y chart + YTD
  const trimmed = series.slice(-800);
  if (trimmed.length < 30) throw new Error(`Sina USD/CNH returned too few rows (${trimmed.length})`);
  return { series: trimmed, currency: "CNH" };
}

// --- FRED CSV series (longer timeout, retries, sequentialized by caller) ---
async function fetchFred(seriesId, cosd = "2023-01-01") {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}&cosd=${cosd}`;
  const text = await fetchText(url, 15000, { Accept: "text/csv,*/*" }, 1);
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2 || !lines[0].includes(",")) throw new Error("Unexpected FRED CSV format");
  const series = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, raw] = lines[i].split(",");
    if (!date || !raw || raw === ".") continue;
    const val = Number(raw);
    if (!Number.isFinite(val)) continue;
    series.push({ date: date.trim(), value: Number(val.toFixed(4)) });
  }
  if (!series.length) throw new Error("No valid FRED observations");
  return series;
}

// --- NY Fed Official EFFR & Target Range API ---
async function fetchNyFedTargetRange() {
  const url = "https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=2023-01-01";
  const data = await fetchJson(url, 20000, { Accept: "application/json" }, 1);
  const rows = (data?.refRates || [])
    .filter(r => r.effectiveDate && r.targetRateTo != null && r.targetRateFrom != null)
    .map(r => ({
      date: String(r.effectiveDate).slice(0, 10),
      upper: Number(r.targetRateTo),
      lower: Number(r.targetRateFrom)
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) throw new Error("Empty NY Fed EFFR response");
  const upperSeries = rows.map(r => ({ date: r.date, value: r.upper }));
  const info = detectPolicyLastChange(upperSeries);
  const latestRow = rows[rows.length - 1];
  return {
    source: "NY Fed Official API (EFFR Target Range)",
    latest: latestRow.upper,
    rangeText: `${latestRow.lower.toFixed(2)}% – ${latestRow.upper.toFixed(2)}%`,
    date: latestRow.date,
    lastChangeBp: info.lastChangeBp,
    lastChangeDate: info.lastChangeDate,
    series: upperSeries
  };
}

// --- US Treasury Official Daily Par Yield Curve CSV ---
async function fetchUsTreasuryYields() {
  const currYear = new Date().getUTCFullYear();
  const years = [];
  for (let y = 2023; y <= currYear; y++) years.push(y);

  const texts = await Promise.all(
    years.map(y =>
      fetchText(
        `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${y}&page&_format=csv`,
        20000,
        { Accept: "text/csv,*/*" },
        1
      )
    )
  );

  const y2 = [];
  const y10 = [];
  const spread = [];
  for (const text of texts) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) continue;
    const hdr = lines[0].split(",").map(s => s.replace(/^"|"$/g, "").trim());
    const dIdx = hdr.indexOf("Date");
    const i2 = hdr.indexOf("2 Yr");
    const i10 = hdr.indexOf("10 Yr");
    if (dIdx < 0 || i2 < 0 || i10 < 0) continue;
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map(s => s.replace(/^"|"$/g, "").trim());
      const m = (cols[dIdx] || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (!m) continue;
      const date = `${m[3]}-${m[1]}-${m[2]}`;
      const v2 = Number(cols[i2]);
      const v10 = Number(cols[i10]);
      if (Number.isFinite(v2)) y2.push({ date, value: Number(v2.toFixed(4)) });
      if (Number.isFinite(v10)) y10.push({ date, value: Number(v10.toFixed(4)) });
      if (Number.isFinite(v2) && Number.isFinite(v10)) {
        spread.push({ date, value: Number((v10 - v2).toFixed(4)) });
      }
    }
  }
  const dedupSort = (arr) => {
    arr.sort((a, b) => a.date.localeCompare(b.date));
    const out = [];
    for (const p of arr) {
      if (out.length && out[out.length - 1].date === p.date) out[out.length - 1] = p;
      else out.push(p);
    }
    return out;
  };
  const s2 = dedupSort(y2);
  const s10 = dedupSort(y10);
  const sp = dedupSort(spread);
  if (s2.length < 30 || s10.length < 30) throw new Error("US Treasury CSV returned too few rows");
  return { s2, s10, sp };
}

// --- BLS Official Public API v1 (no key; CPI, NFP, Unemployment in one POST) ---
async function fetchBlsBatch() {
  const currYear = String(new Date().getUTCFullYear());
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
  let data;
  try {
    const res = await fetch("https://api.bls.gov/publicAPI/v1/timeseries/data/", {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "User-Agent": UA },
      body: JSON.stringify({
        seriesid: ["CUSR0000SA0", "CES0000000001", "LNS14000000"],
        startyear: "2022",
        endyear: currYear
      })
    });
    if (!res.ok) throw new Error(`BLS HTTP ${res.status}`);
    data = await res.json();
  } finally {
    clearTimeout(t);
  }
  if (data?.status !== "REQUEST_SUCCEEDED") {
    throw new Error(`BLS status: ${data?.status || "unknown"}`);
  }
  const map = {};
  for (const s of data?.Results?.series || []) {
    const pts = (s.data || [])
      .filter(p => /^M(0[1-9]|1[0-2])$/.test(p.period))
      .map(p => ({
        date: `${p.year}-${p.period.slice(1)}-01`,
        value: Number(p.value)
      }))
      .filter(p => Number.isFinite(p.value))
      .sort((a, b) => a.date.localeCompare(b.date));
    map[s.seriesID] = pts;
  }
  return map;
}

// --- DBnomics BEA Core PCE Index fallback ---
async function fetchDbnomicsCorePce() {
  const url = "https://api.db.nomics.world/v22/series/BEA/NIPA-T20804/DPCCRG-M?observations=1";
  const d = await fetchJson(url, 20000, {}, 1);
  const doc = d?.series?.docs?.[0];
  if (!doc) throw new Error("Empty DBnomics BEA Core PCE");
  const periods = doc.period || [];
  const values = doc.value || [];
  const series = [];
  for (let i = 0; i < periods.length; i++) {
    const p = String(periods[i] || "");
    const v = Number(values[i]);
    if (/^\d{4}-\d{2}$/.test(p) && p >= "2022-01" && Number.isFinite(v)) {
      series.push({ date: `${p}-01`, value: Number(v.toFixed(4)) });
    }
  }
  if (series.length < 24) throw new Error("Too few DBnomics Core PCE observations");
  return series;
}

// --- ECB Data Portal CSV ---
async function fetchEcbCsv(flowRef, key, startPeriod = "2023-01") {
  const url = `https://data-api.ecb.europa.eu/service/data/${flowRef}/${key}?startPeriod=${startPeriod}&format=csvdata`;
  const text = await fetchText(url, 20000, {}, 1);
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) throw new Error("Empty ECB CSV");
  const headers = lines[0].split(",");
  const tpIdx = headers.indexOf("TIME_PERIOD");
  const valIdx = headers.indexOf("OBS_VALUE");
  if (tpIdx < 0 || valIdx < 0) throw new Error("Missing ECB CSV columns");
  const series = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",");
    const tp = cols[tpIdx]?.trim();
    const raw = cols[valIdx]?.trim();
    if (!tp || !raw) continue;
    const val = Number(raw);
    if (!Number.isFinite(val)) continue;
    const date = tp.length === 7 ? `${tp}-01` : tp;
    series.push({ date, value: Number(val.toFixed(4)) });
  }
  series.sort((a, b) => a.date.localeCompare(b.date));
  if (!series.length) throw new Error("No valid ECB observations");
  return series;
}

// --- Taiwan Central Bank Discount Rate ---
async function fetchTaiwanCbc() {
  const html = await fetchText("https://www.cbc.gov.tw/tw/lp-370-1.html", 15000, {}, 1);
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const parsed = [];
  for (const m of rows) {
    const cols = [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
      .map(c => c[1].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim());
    if (cols.length >= 2 && /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(cols[0])) {
      const [y, mo, d] = cols[0].split("/").map(s => s.padStart(2, "0"));
      const val = Number(cols[1]);
      if (Number.isFinite(val)) parsed.push({ date: `${y}-${mo}-${d}`, value: val });
    }
  }
  if (!parsed.length) throw new Error("Could not parse CBC table");
  parsed.sort((a, b) => a.date.localeCompare(b.date));
  const latest = parsed[parsed.length - 1];
  const prev = parsed.length >= 2 ? parsed[parsed.length - 2] : null;
  return {
    series: parsed.slice(-15),
    latest: latest.value,
    date: latest.date,
    lastChangeBp: prev ? Number(((latest.value - prev.value) * 100).toFixed(1)) : null,
    lastChangeDate: latest.date,
    prevValue: prev ? prev.value : null
  };
}

// --- TWSE Foreign Net Buying/Selling ---
async function fetchTwseForeign() {
  const data = await fetchJson("https://www.twse.com.tw/rwd/zh/fund/BFI82U?response=json", 15000, {}, 1);
  if (data?.stat !== "OK" || !Array.isArray(data.data)) throw new Error("TWSE BFI82U not OK");
  const dateRaw = String(data.date || "");
  const date = dateRaw.length === 8 ? `${dateRaw.slice(0,4)}-${dateRaw.slice(4,6)}-${dateRaw.slice(6,8)}` : dateRaw;
  const row = data.data.find(r => String(r[0]).includes("外資及陸資") && !String(r[0]).includes("外資自營商")) || data.data[3];
  if (!row) throw new Error("Foreign investor row not found");
  const netNtd = Number(String(row[3]).replace(/,/g, ""));
  if (!Number.isFinite(netNtd)) throw new Error("Invalid net amount");
  const netBillionNtd = Number((netNtd / 1e8).toFixed(2));
  return {
    date,
    latest: netBillionNtd,
    unit: "億新台幣",
    buyBillionNtd: Number((Number(String(row[1]).replace(/,/g, "")) / 1e8).toFixed(2)),
    sellBillionNtd: Number((Number(String(row[2]).replace(/,/g, "")) / 1e8).toFixed(2)),
    label: row[0]
  };
}

// --- NSYSU Taiwan Strait Monitor (last 4 months daily PLA aircraft & naval vessels) ---
async function fetchTaiwanStraitPla() {
  const now = new Date();
  const months = [];
  for (let i = 3; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  const monthNames = { Jan:"01", Feb:"02", Mar:"03", Apr:"04", May:"05", Jun:"06", Jul:"07", Aug:"08", Sep:"09", Oct:"10", Nov:"11", Dec:"12" };
  const rowsAll = [];
  for (const ym of months) {
    try {
      let html = "";
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 25000);
          try {
            const r = await fetch(`https://ips.nsysu.edu.tw/en/explore/strait/${ym}`, { signal: ctrl.signal });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            html = await r.text();
            break;
          } finally { clearTimeout(t); }
        } catch (err) {
          if (attempt === 1) throw err;
          await new Promise(res => setTimeout(res, 800));
        }
      }
      const trs = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
      for (const tr of trs) {
        const cols = [...tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
          .map(c => c[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim());
        if (cols.length >= 4) {
          const dm = cols[0].match(/^([A-Z][a-z]{2})\s+(\d{1,2}),\s+(\d{4})$/);
          if (dm && monthNames[dm[1]]) {
            const date = `${dm[3]}-${monthNames[dm[1]]}-${dm[2].padStart(2, "0")}`;
            const aircraft = Number(cols[1].replace(/,/g, ""));
            const adiz = Number(cols[2].replace(/,/g, ""));
            const vessels = Number(cols[3].replace(/,/g, ""));
            if (Number.isFinite(aircraft) && Number.isFinite(vessels)) {
              rowsAll.push({ date, aircraft, adiz: Number.isFinite(adiz) ? adiz : 0, vessels });
            }
          }
        }
      }
    } catch (e) {
      console.warn(`NSYSU ${ym} failed:`, e.message);
    }
  }
  if (!rowsAll.length) throw new Error("No NSYSU Taiwan Strait rows parsed");
  rowsAll.sort((a, b) => a.date.localeCompare(b.date));
  const dedup = [];
  for (const r of rowsAll) {
    if (dedup.length && dedup[dedup.length - 1].date === r.date) dedup[dedup.length - 1] = r;
    else dedup.push(r);
  }
  return dedup;
}

// --- EastMoney China Official Manufacturing PMI ---
async function fetchChinaNbsPmi() {
  const url = "https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_PMI&columns=REPORT_DATE,MAKE_INDEX,NMAKE_INDEX&pageSize=36&sortColumns=REPORT_DATE&sortTypes=-1";
  const d = await fetchJson(url, 20000, {}, 1);
  const rows = d?.result?.data || [];
  if (!rows.length) throw new Error("Empty EastMoney PMI");
  return rows
    .filter(r => r.REPORT_DATE && r.MAKE_INDEX != null)
    .map(r => ({ date: String(r.REPORT_DATE).slice(0, 10), value: Number(r.MAKE_INDEX) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// --- EastMoney China 70-City New Home Prices YoY ---
async function fetchChinaHousingPrices() {
  const byMonth = new Map();
  for (let page = 1; page <= 3; page++) {
    const url = `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_HOUSE_PRICE&columns=REPORT_DATE,CITY,FIRST_COMHOUSE_SAME&pageSize=500&pageNumber=${page}&sortColumns=REPORT_DATE&sortTypes=-1`;
    const d = await fetchJson(url, 25000, {}, 1);
    const rows = d?.result?.data || [];
    for (const r of rows) {
      if (!r.REPORT_DATE || r.FIRST_COMHOUSE_SAME == null) continue;
      const dt = String(r.REPORT_DATE).slice(0, 10);
      const yoy = Number(r.FIRST_COMHOUSE_SAME) - 100;
      if (!Number.isFinite(yoy)) continue;
      if (!byMonth.has(dt)) byMonth.set(dt, []);
      byMonth.get(dt).push(yoy);
    }
    if (rows.length < 500) break;
  }
  const series = [...byMonth.entries()]
    .filter(([, arr]) => arr.length >= 30)
    .map(([date, arr]) => ({
      date,
      value: Number((arr.reduce((s, x) => s + x, 0) / arr.length).toFixed(2))
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!series.length) throw new Error("No China 70-city housing price months");
  return series;
}

// --- China CPI (EastMoney) & Taiwan CPI (DGBAS official open data) ---
function cpiNumber(v) {
  if (v == null || (typeof v === "string" && v.trim() === "")) return null;
  if (typeof v !== "number" && typeof v !== "string") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function previousMonthDate(date) {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  return m === 1 ? String(y - 1) + "-12-01" : String(y) + "-" + String(m - 1).padStart(2, "0") + "-01";
}

function buildMonthlyCpi(source, yoyMap, momAt) {
  const yoySeries = [...yoyMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-60)
    .map(([date, value]) => ({ date, value }));
  if (yoySeries.length < 36) {
    throw new Error(source + ": 僅取得 " + yoySeries.length + " 筆月資料，少於 3 年");
  }
  const latest = yoySeries[yoySeries.length - 1];
  const prevDate = previousMonthDate(latest.date);
  return {
    source,
    yoySeries,
    latest: latest.value,
    prevYoY: yoyMap.get(prevDate) ?? null,
    latestMoM: momAt(latest.date),
    prevMoM: momAt(prevDate),
    date: latest.date,
    series: yoySeries
  };
}

async function fetchChinaCpi() {
  const url = "https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_CPI&columns=REPORT_DATE,NATIONAL_SAME,NATIONAL_BASE,NATIONAL_SEQUENTIAL&pageSize=60&sortColumns=REPORT_DATE&sortTypes=-1";
  const d = await fetchJson(url, 20000, {}, 2);
  const rows = d?.result?.data || [];
  if (!Array.isArray(rows) || !rows.length) throw new Error("Empty EastMoney China CPI");
  const yoy = new Map();
  const mom = new Map();
  for (const r of rows) {
    const m = String(r?.REPORT_DATE || "").match(/^(\d{4})-(\d{2})/);
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) continue;
    const date = m[1] + "-" + m[2] + "-01";
    // NATIONAL_SAME = YoY %, NATIONAL_SEQUENTIAL = MoM %. Zero is a valid value.
    const annual = cpiNumber(r.NATIONAL_SAME);
    if (annual != null) yoy.set(date, annual);
    mom.set(date, cpiNumber(r.NATIONAL_SEQUENTIAL));
  }
  return buildMonthlyCpi("中國國家統計局 / 東方財富 (官方 CPI)", yoy, date => mom.get(date) ?? null);
}

async function fetchTaiwanCpi() {
  // data.gov.tw dataset 6019: 消費者物價基本分類指數
  const url = "https://ws.dgbas.gov.tw/001/Upload/461/relfile/11525/230555/pr0101a1m.xml";
  const xml = await fetchText(url, 60000, { Accept: "application/xml,text/xml,*/*" }, 1);
  if (!xml.includes("</DataSet>")) throw new Error("Incomplete DGBAS Taiwan CPI XML");
  const index = new Map();
  const yoy = new Map();
  for (const obs of xml.matchAll(/<Obs>([\s\S]*?)<\/Obs>/g)) {
    const body = obs[1];
    if (!/<Item>\s*總指數/.test(body)) continue;
    const f = {};
    for (const field of body.matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) f[field[1]] = field[2].trim();
    const item = f.Item || "";
    if (!/^總指數(?:$|[（(])/.test(item) || f.FREQ !== "M") continue;
    const p = (f.TIME_PERIOD || "").match(/^(\d{4})M(\d{2})$/);
    if (!p || Number(p[2]) < 1 || Number(p[2]) > 12) continue;
    const date = p[1] + "-" + p[2] + "-01";
    const value = cpiNumber(f.Item_VALUE);
    if (value == null) continue;
    if (f.TYPE === "原始值") index.set(date, value);
    else if (f.TYPE === "年增率(%)") yoy.set(date, value);
  }
  // Official YoY; MoM is calculated from the official headline index.
  return buildMonthlyCpi("行政院主計總處 (消費者物價基本分類指數)", yoy,
    date => pctChange(index.get(date) ?? null, index.get(previousMonthDate(date)) ?? null));
}

// --- Helpers for metrics (exported for unit tests; never return false 0 when history is missing) ---
export function pctChange(curr, prev) {
  if (curr == null || prev == null || prev === 0) return null;
  return Number((((curr - prev) / prev) * 100).toFixed(2));
}

export function findValueDaysAgo(series, days) {
  if (!Array.isArray(series) || series.length < 2) return null;
  const lastDate = new Date(series[series.length - 1].date + "T00:00:00Z");
  const target = new Date(lastDate.getTime() - days * 86400000).toISOString().slice(0, 10);
  if (series[0].date > target) return null; // Not enough history for this lookback window
  for (let i = series.length - 1; i >= 0; i--) {
    if (series[i].date <= target) return series[i].value;
  }
  return null;
}

export function findYtdBase(series) {
  if (!Array.isArray(series) || series.length < 2) return null;
  const year = series[series.length - 1].date.slice(0, 4);
  const prevYearEnd = `${Number(year) - 1}-12-31`;
  if (series[0].date > prevYearEnd) return null; // No prior-year close available
  for (let i = series.length - 1; i >= 0; i--) {
    if (series[i].date <= prevYearEnd) return series[i].value;
  }
  return null;
}

export function computeMarketSummary(series) {
  const n = series.length;
  const latest = series[n - 1];
  const prev = n >= 2 ? series[n - 2] : null;
  return {
    latest: latest.value,
    date: latest.date,
    dailyPct: prev ? pctChange(latest.value, prev.value) : null,
    dailyDiff: prev ? Number((latest.value - prev.value).toFixed(4)) : null,
    weeklyPct: pctChange(latest.value, findValueDaysAgo(series, 7)),
    monthlyPct: pctChange(latest.value, findValueDaysAgo(series, 30)),
    ytdPct: pctChange(latest.value, findYtdBase(series))
  };
}

function computeYoYandMoM(indexSeries) {
  const byYM = new Map(indexSeries.map(p => [p.date.slice(0, 7), p.value]));
  const yoySeries = [];
  for (let i = 0; i < indexSeries.length; i++) {
    const p = indexSeries[i];
    const [y, m] = p.date.slice(0, 7).split("-").map(Number);
    const prevKey = `${y - 1}-${String(m).padStart(2, "0")}`;
    const prevVal = byYM.get(prevKey);
    if (prevVal != null && prevVal !== 0) {
      yoySeries.push({ date: p.date, value: Number((((p.value - prevVal) / prevVal) * 100).toFixed(2)) });
    }
  }
  const n = indexSeries.length;
  const latestMoM = n >= 2 ? pctChange(indexSeries[n - 1].value, indexSeries[n - 2].value) : null;
  const prevMoM = n >= 3 ? pctChange(indexSeries[n - 2].value, indexSeries[n - 3].value) : null;
  const latestYoY = yoySeries.length ? yoySeries[yoySeries.length - 1].value : null;
  const prevYoY = yoySeries.length >= 2 ? yoySeries[yoySeries.length - 2].value : null;
  return {
    yoySeries,
    latest: latestYoY,
    prevYoY,
    latestMoM,
    prevMoM,
    date: indexSeries[n - 1]?.date || null
  };
}

function nextMeetingAfter(meetings, todayStr) {
  if (!Array.isArray(meetings)) return null;
  return meetings.find(d => d >= todayStr) || null;
}

function detectPolicyLastChange(series) {
  if (!series.length) return { latest: null, date: null, lastChangeBp: null, lastChangeDate: null };
  const latest = series[series.length - 1];
  let lastChangeDate = null;
  let lastChangeBp = null;
  for (let i = series.length - 1; i >= 1; i--) {
    if (Math.abs(series[i].value - series[i - 1].value) > 0.0001) {
      lastChangeDate = series[i].date;
      lastChangeBp = Number(((series[i].value - series[i - 1].value) * 100).toFixed(1));
      break;
    }
  }
  return { latest: latest.value, date: latest.date, lastChangeBp, lastChangeDate };
}

export function isTruncatedSeries(prevSeries, nextSeries) {
  if (!Array.isArray(prevSeries) || prevSeries.length < 10) return false;
  if (!Array.isArray(nextSeries)) return true;
  const minAllowed = Math.max(5, Math.floor(prevSeries.length * 0.5));
  return nextSeries.length < minAllowed;
}

export function getNewestObservationDate(item) {
  if (!item || typeof item !== "object") return null;
  let best = (typeof item.date === "string" && ISO_DATE_RE.test(item.date)) ? item.date : null;
  if (Array.isArray(item.series)) {
    for (const p of item.series) {
      if (p && typeof p.date === "string" && ISO_DATE_RE.test(p.date)) {
        if (!best || p.date > best) best = p.date;
      }
    }
  }
  return best;
}

export function isOlderObservation(prevItem, nextItem) {
  if (!prevItem || prevItem.status !== "live") return false;
  const prevDate = getNewestObservationDate(prevItem);
  const nextDate = getNewestObservationDate(nextItem);
  if (!prevDate || !nextDate) return false;
  return nextDate < prevDate;
}

export function loadFredCache(cachePath = FRED_CACHE_PATH) {
  try {
    if (!fs.existsSync(cachePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || !parsed.series || typeof parsed.series !== "object") {
      console.warn("[fred-cache] Malformed cache structure; ignoring cache.");
      return null;
    }
    return parsed;
  } catch (err) {
    console.warn(`[fred-cache] Could not load cache (${err.message}); ignoring cache.`);
    return null;
  }
}

export function getCachedFredSeries(cache, seriesId, nowMs = Date.now()) {
  const entry = cache?.series?.[seriesId];
  if (!entry || !Array.isArray(entry.observations) || entry.observations.length === 0) return null;
  const observations = [];
  for (const p of entry.observations) {
    if (!p || typeof p.date !== "string" || !ISO_DATE_RE.test(p.date)) return null;
    const val = Number(p.value);
    if (!Number.isFinite(val)) return null;
    observations.push({ date: p.date, value: val });
  }
  observations.sort((a, b) => a.date.localeCompare(b.date));
  const fetchedAt = (typeof entry.fetchedAt === "string" && entry.fetchedAt)
    ? entry.fetchedAt
    : (typeof cache?.fetchedAt === "string" && cache.fetchedAt ? cache.fetchedAt : null);
  const fetchedMs = fetchedAt ? Date.parse(fetchedAt) : NaN;
  const ageHours = Number.isFinite(fetchedMs) ? Math.max(0, (nowMs - fetchedMs) / 3600000) : Infinity;
  return {
    observations,
    fetchedAt,
    latestDate: observations[observations.length - 1].date,
    ageHours
  };
}

export async function resolveFredBackedIndicator({
  seriesSpecs,
  fredSource,
  buildFromFred,
  extraDirectSource = null,
  cache = null,
  nowMs = Date.now(),
  startedAt = nowTaipeiISO(),
  fredFetcher = fetchFred
}) {
  const candidates = [];

  // 1. Evaluate cached FRED series
  let cacheCandidate = null;
  const cachedEntries = seriesSpecs.map(s => ({ spec: s, entry: getCachedFredSeries(cache, s.id, nowMs) }));
  if (cachedEntries.every(x => x.entry !== null)) {
    const seriesMap = {};
    let maxAgeHours = 0;
    let oldestFetchedAt = null;
    let oldestFetchedMs = Infinity;
    for (const { spec, entry } of cachedEntries) {
      seriesMap[spec.id] = entry.observations;
      if (entry.ageHours > maxAgeHours) maxAgeHours = entry.ageHours;
      const ms = entry.fetchedAt ? Date.parse(entry.fetchedAt) : NaN;
      if (Number.isFinite(ms) && ms < oldestFetchedMs) {
        oldestFetchedMs = ms;
        oldestFetchedAt = entry.fetchedAt;
      } else if (!oldestFetchedAt && entry.fetchedAt) {
        oldestFetchedAt = entry.fetchedAt;
      }
    }
    const primaryDate = cachedEntries[0].entry.latestDate;
    cacheCandidate = {
      kind: "fred-cache",
      priority: 2,
      date: primaryDate,
      ageHours: maxAgeHours,
      fredFetchedAt: oldestFetchedAt,
      seriesMap
    };
    candidates.push(cacheCandidate);
  }

  // 2. Direct FRED attempt (skipped when cache was fetched within ~36 hours)
  let directFredErr = null;
  let directFredWorked = false;
  const skipDirectFred = Boolean(cacheCandidate && cacheCandidate.ageHours <= FRED_CACHE_SKIP_DIRECT_HOURS);
  if (!skipDirectFred) {
    try {
      const seriesMap = {};
      for (const spec of seriesSpecs) {
        seriesMap[spec.id] = await fredFetcher(spec.id, spec.cosd);
      }
      const primaryObs = seriesMap[seriesSpecs[0].id];
      candidates.push({
        kind: "fred-direct",
        priority: 1,
        date: primaryObs[primaryObs.length - 1].date,
        fredFetchedAt: startedAt,
        seriesMap
      });
      directFredWorked = true;
    } catch (err) {
      directFredErr = err;
    }
  }

  // 3. Optional non-FRED direct source (e.g. DBnomics BEA Core PCE)
  let extraDirectErr = null;
  let extraDirectWorked = false;
  if (extraDirectSource) {
    try {
      const res = await extraDirectSource.fetch();
      if (res && res.date && res.payload) {
        candidates.push({
          kind: "extra-direct",
          priority: 3,
          date: res.date,
          payload: res.payload
        });
        extraDirectWorked = true;
      }
    } catch (err) {
      extraDirectErr = err;
      console.warn(`${extraDirectSource.label} failed:`, err.message);
    }
  }

  if (!candidates.length) {
    throw directFredErr || extraDirectErr || new Error("No valid data source available");
  }

  // Pick whichever valid source has the newest observation date (tie-break: fred-direct > fred-cache > extra-direct)
  candidates.sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    return cmp !== 0 ? cmp : a.priority - b.priority;
  });

  const winner = candidates[0];
  const anyDirectWorked = directFredWorked || extraDirectWorked;

  if (winner.kind === "extra-direct") {
    return { ...winner.payload, stale: false };
  }

  const isOverdueCache = winner.kind === "fred-cache" && winner.ageHours > FRED_CACHE_STALE_HOURS && !anyDirectWorked;
  const meta = {
    source: fredSource,
    ...(winner.fredFetchedAt ? { fredFetchedAt: winner.fredFetchedAt } : {}),
    stale: isOverdueCache,
    ...(isOverdueCache ? {
      staleReason: `FRED 快取已超過 ${FRED_CACHE_STALE_HOURS} 小時（上次抓取：${winner.fredFetchedAt || "未知"}），且直接來源失敗（${directFredErr?.message || extraDirectErr?.message || "連線失敗"}）`,
      lastAttemptAt: startedAt
    } : {})
  };
  return buildFromFred(winner.seriesMap, meta);
}

// --- RSS automated geopolitical news ---
function parseRssItems(xml, sourceName) {
  const items = [];
  const matches = [...xml.matchAll(/<item[^>]*>([\s\S]*?)<\/item>/gi)];
  for (const m of matches) {
    const block = m[1];
    const getTag = (tag) => {
      const r = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      if (!r) return "";
      return r[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    };
    const title = getTag("title");
    const link = getTag("link");
    const pubDate = getTag("pubDate");
    if (title && link) {
      items.push({ title, url: link, pubDate, source: sourceName });
    }
  }
  return items;
}

async function fetchGeopoliticsNews() {
  const feeds = [
    { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
    { name: "CNA 國際", url: "https://feeds.feedburner.com/rsscna/intworld" },
    { name: "Focus Taiwan", url: "https://feeds.feedburner.com/rsscna/engnews" }
  ];
  const allItems = [];
  await Promise.all(feeds.map(async (f) => {
    try {
      const xml = await fetchText(f.url, 12000);
      allItems.push(...parseRssItems(xml, f.name));
    } catch (e) {
      console.warn(`RSS ${f.name} failed:`, e.message);
    }
  }));

  const matchRegion = (text, regex) => regex.test(text);
  const buckets = { russia_ukraine: [], iran: [], taiwan_strait: [] };
  const seen = new Set();
  for (const item of allItems) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    const t = item.title;
    if (matchRegion(t, /ukraine|russia|kremlin|zelensky|putin|烏克蘭|俄羅斯|俄烏/i)) buckets.russia_ukraine.push(item);
    if (matchRegion(t, /iran|hormuz|tehran|hezbollah|persian gulf|伊朗|荷莫茲|荷姆茲/i)) buckets.iran.push(item);
    if (matchRegion(t, /taiwan strait|pla |adiz|taiwan.*china|china.*taiwan|共機|共艦|台海|解放軍/i)) buckets.taiwan_strait.push(item);
  }
  for (const k of Object.keys(buckets)) buckets[k] = buckets[k].slice(0, 6);
  return { updatedAt: nowTaipeiISO(), items: buckets };
}

// --- Main orchestrator ---
async function main() {
  const startedAt = nowTaipeiISO();
  const todayStr = startedAt.slice(0, 10);
  const prevData = loadPrevIndicators();
  const prevMap = prevData.indicators || {};
  const cbCal = JSON.parse(fs.readFileSync(CB_CAL_PATH, "utf8"));
  const fredCache = loadFredCache();
  const nowMs = Date.now();

  const out = {
    updatedAt: startedAt,
    timezone: "Asia/Taipei",
    indicators: {}
  };

  async function runTask(id, fn) {
    try {
      const result = await fn();
      if (isTruncatedSeries(prevMap[id]?.series, result?.series)) {
        throw new Error(`回傳筆數異常偏少（${result?.series?.length ?? 0} 筆，原 ${prevMap[id].series.length} 筆）`);
      }
      if (isOlderObservation(prevMap[id], result)) {
        const prevDate = getNewestObservationDate(prevMap[id]);
        const nextDate = getNewestObservationDate(result);
        console.warn(`[KEEP] ${id}: fetched date ${nextDate} is older than saved ${prevDate}; preserving saved data`);
        out.indicators[id] = {
          ...prevMap[id],
          lastAttemptAt: startedAt
        };
        return;
      }
      out.indicators[id] = { status: "live", stale: false, ...result };
      console.log(`[OK]   ${id} (${result.date || "n/a"}, n=${result.series?.length ?? "-"}, stale=${out.indicators[id].stale})`);
    } catch (err) {
      console.warn(`[FAIL] ${id}: ${err.message}`);
      if (prevMap[id] && prevMap[id].status === "live") {
        out.indicators[id] = {
          ...prevMap[id],
          stale: true,
          staleReason: `更新失敗（${err.message}），暫時保留上次成功資料`,
          lastAttemptAt: startedAt
        };
      } else {
        out.indicators[id] = {
          status: "unavailable",
          stale: false,
          reason: `資料來源暫時無法連線（${err.message}）`,
          lastAttemptAt: startedAt
        };
      }
    }
  }

  // 1. Yahoo Finance market symbols (excluding csi300 & usdcnh which have dedicated full-history sources)
  const yahooDefs = [
    ["sp500", "^GSPC", "Yahoo Finance (^GSPC)"],
    ["qqq", "QQQ", "Yahoo Finance (QQQ)"],
    ["dow", "^DJI", "Yahoo Finance (^DJI)"],
    ["taiex", "^TWII", "Yahoo Finance (^TWII)"],
    ["tsmc", "2330.TW", "Yahoo Finance (2330.TW)"],
    ["hsi", "^HSI", "Yahoo Finance (^HSI)"],
    ["stoxx600", "^STOXX", "Yahoo Finance (^STOXX)"],
    ["dxy", "DX-Y.NYB", "Yahoo Finance (DX-Y.NYB)"],
    ["usdtwd", "TWD=X", "Yahoo Finance (TWD=X)"],
    ["eurusd", "EURUSD=X", "Yahoo Finance (EURUSD=X)"],
    ["brent", "BZ=F", "Yahoo Finance (BZ=F)"],
    ["gold", "GC=F", "Yahoo Finance (GC=F)"],
    ["wti", "CL=F", "Yahoo Finance (CL=F)"],
    ["copper", "HG=F", "Yahoo Finance (HG=F)"],
    ["ttf_gas", "TTF=F", "Yahoo Finance (TTF=F)"],
    ["wheat", "ZW=F", "Yahoo Finance (ZW=F)"],
    ["vix", "^VIX", "Yahoo Finance (^VIX)"]
  ];

  for (let i = 0; i < yahooDefs.length; i += 6) {
    const chunk = yahooDefs.slice(i, i + 6);
    await Promise.all(chunk.map(([id, sym, source]) =>
      runTask(id, async () => {
        const { series, currency } = await fetchYahoo(sym);
        return { source, currency, ...computeMarketSummary(series), series };
      })
    ));
  }

  // 1b. CSI 300 (Tencent full 2Y+ history with Yahoo fallback) & Offshore USD/CNH (Sina real CNH full history with Yahoo fallback)
  await Promise.all([
    runTask("csi300", async () => {
      try {
        const { series, currency } = await fetchTencentCsi300(620);
        return { source: "騰訊行情 (sh000300)", currency, ...computeMarketSummary(series), series };
      } catch (err) {
        console.warn("Tencent csi300 failed, falling back to Yahoo:", err.message);
        const { series, currency } = await fetchYahoo("000300.SS");
        return { source: "Yahoo Finance (000300.SS)", currency, ...computeMarketSummary(series), series };
      }
    }),
    runTask("usdcnh", async () => {
      try {
        const { series, currency } = await fetchSinaUsdCnh();
        return { source: "新浪財經離岸匯率 (fx_susdcnh)", currency, ...computeMarketSummary(series), series };
      } catch (err) {
        console.warn("Sina usdcnh failed, falling back to Yahoo:", err.message);
        const { series, currency } = await fetchYahoo("CNH=X");
        return { source: "Yahoo Finance (CNH=X)", currency, ...computeMarketSummary(series), series };
      }
    })
  ]);

  // 2. Official Central Bank, Treasury, BLS, ECB, Taiwan & China sources (non-FRED primary!)
  let treasuryCache = null;
  let blsCache = null;
  await Promise.all([
    fetchUsTreasuryYields().then(r => { treasuryCache = r; }).catch(e => console.warn("US Treasury CSV failed:", e.message)),
    fetchBlsBatch().then(r => { blsCache = r; }).catch(e => console.warn("BLS API v1 failed:", e.message))
  ]);

  await Promise.all([
    runTask("fed_funds", async () => {
      try {
        const ny = await fetchNyFedTargetRange();
        return {
          ...ny,
          nextMeeting: nextMeetingAfter(cbCal.fed.meetings2027, todayStr),
          nextMeetingNote: cbCal.fed.taipeiNote
        };
      } catch (err) {
        console.warn("NY Fed failed, falling back to FRED:", err.message);
        const [upper, lower] = await Promise.all([fetchFred("DFEDTARU"), fetchFred("DFEDTARL")]);
        const info = detectPolicyLastChange(upper);
        const lowLatest = lower[lower.length - 1]?.value;
        return {
          source: "FRED (DFEDTARL / DFEDTARU)",
          latest: info.latest,
          rangeText: lowLatest != null ? `${lowLatest.toFixed(2)}% – ${info.latest.toFixed(2)}%` : `${info.latest.toFixed(2)}%`,
          date: info.date,
          lastChangeBp: info.lastChangeBp,
          lastChangeDate: info.lastChangeDate,
          nextMeeting: nextMeetingAfter(cbCal.fed.meetings2027, todayStr),
          nextMeetingNote: cbCal.fed.taipeiNote,
          series: upper
        };
      }
    }),
    runTask("taiwan_cbc_rate", async () => {
      const cbc = await fetchTaiwanCbc();
      return {
        source: "台灣中央銀行 (cbc.gov.tw)",
        ...cbc,
        nextMeeting: nextMeetingAfter(cbCal.taiwan_cbc.meetings2027, todayStr),
        nextMeetingNote: cbCal.taiwan_cbc.taipeiNote
      };
    }),
    runTask("ecb_dfr", async () => {
      try {
        const series = await fetchEcbCsv("FM", "D.U2.EUR.4F.KR.DFR.LEV", "2023-01-01");
        const info = detectPolicyLastChange(series);
        return {
          source: "ECB Data Portal (Deposit Facility Rate)",
          ...info,
          nextMeeting: nextMeetingAfter(cbCal.ecb.meetings2027, todayStr),
          nextMeetingNote: cbCal.ecb.taipeiNote,
          series
        };
      } catch (err) {
        console.warn("ECB DFR failed, falling back to FRED:", err.message);
        const series = await fetchFred("ECBDFR");
        const info = detectPolicyLastChange(series);
        return {
          source: "FRED / ECB (ECBDFR)",
          ...info,
          nextMeeting: nextMeetingAfter(cbCal.ecb.meetings2027, todayStr),
          nextMeetingNote: cbCal.ecb.taipeiNote,
          series
        };
      }
    }),
    runTask("us_2y", async () => {
      const series = treasuryCache?.s2?.length ? treasuryCache.s2 : await fetchFred("DGS2");
      const src = treasuryCache?.s2?.length ? "U.S. Treasury (Daily Yield Curve)" : "FRED (DGS2)";
      const n = series.length;
      const latest = series[n - 1];
      const prev = n >= 2 ? series[n - 2] : null;
      const m1 = findValueDaysAgo(series, 30);
      return {
        source: src,
        latest: latest.value,
        date: latest.date,
        dailyBp: prev ? Math.round((latest.value - prev.value) * 100) : null,
        monthlyBp: m1 != null ? Math.round((latest.value - m1) * 100) : null,
        series
      };
    }),
    runTask("us_10y", async () => {
      const series = treasuryCache?.s10?.length ? treasuryCache.s10 : await fetchFred("DGS10");
      const src = treasuryCache?.s10?.length ? "U.S. Treasury (Daily Yield Curve)" : "FRED (DGS10)";
      const n = series.length;
      const latest = series[n - 1];
      const prev = n >= 2 ? series[n - 2] : null;
      const m1 = findValueDaysAgo(series, 30);
      return {
        source: src,
        latest: latest.value,
        date: latest.date,
        dailyBp: prev ? Math.round((latest.value - prev.value) * 100) : null,
        monthlyBp: m1 != null ? Math.round((latest.value - m1) * 100) : null,
        series
      };
    }),
    runTask("us_10y2y", async () => {
      const series = treasuryCache?.sp?.length ? treasuryCache.sp : await fetchFred("T10Y2Y");
      const src = treasuryCache?.sp?.length ? "U.S. Treasury (10Y - 2Y)" : "FRED (T10Y2Y)";
      const n = series.length;
      const latest = series[n - 1];
      const prev = n >= 2 ? series[n - 2] : null;
      return {
        source: src,
        latest: latest.value,
        latestBp: Math.round(latest.value * 100),
        date: latest.date,
        dailyBp: prev ? Math.round((latest.value - prev.value) * 100) : null,
        series
      };
    })
  ]);

  await Promise.all([
    runTask("de_10y", async () => {
      const series = await fetchEcbCsv("IRS", "M.DE.L.L40.CI.0000.EUR.N.Z", "2023-01");
      const n = series.length;
      const latest = series[n - 1];
      const prev = n >= 2 ? series[n - 2] : null;
      return {
        source: "ECB Data Portal (德國 10 年公債月度殖利率)",
        isProxy: true,
        proxyNote: "採用歐洲央行官方月度長期公債殖利率（無免費穩定日頻報價）",
        latest: latest.value,
        date: latest.date,
        monthlyBp: prev ? Math.round((latest.value - prev.value) * 100) : null,
        series
      };
    }),
    runTask("it_10y", async () => {
      const series = await fetchEcbCsv("IRS", "M.IT.L.L40.CI.0000.EUR.N.Z", "2023-01");
      const latest = series[series.length - 1];
      return {
        source: "ECB Data Portal (義大利 10 年公債月度殖利率)",
        isProxy: true,
        proxyNote: "採用歐洲央行官方月度長期公債殖利率",
        latest: latest.value,
        date: latest.date,
        series
      };
    }),
    runTask("us_cpi", async () => {
      const idx = blsCache?.CUSR0000SA0?.length >= 24 ? blsCache.CUSR0000SA0 : await fetchFred("CPIAUCSL", "2022-01-01");
      const src = blsCache?.CUSR0000SA0?.length >= 24 ? "U.S. BLS Official API (CUSR0000SA0)" : "FRED / BLS (CPIAUCSL)";
      const calc = computeYoYandMoM(idx);
      return { source: src, ...calc, series: calc.yoySeries };
    }),
    runTask("us_nfp", async () => {
      const raw = blsCache?.CES0000000001?.length >= 24 ? blsCache.CES0000000001 : await fetchFred("PAYEMS", "2022-06-01");
      const src = blsCache?.CES0000000001?.length >= 24 ? "U.S. BLS Official API (CES0000000001 月增千人)" : "FRED / BLS (PAYEMS 月增千人)";
      const additions = [];
      for (let i = 1; i < raw.length; i++) {
        additions.push({ date: raw[i].date, value: Math.round(raw[i].value - raw[i - 1].value) });
      }
      const ma3 = additions.map((p, idx) => {
        const slice = additions.slice(Math.max(0, idx - 2), idx + 1);
        const avg = Math.round(slice.reduce((s, x) => s + x.value, 0) / slice.length);
        return { date: p.date, value: avg };
      });
      const latest = additions[additions.length - 1];
      const prev = additions[additions.length - 2];
      return {
        source: src,
        latest: latest.value,
        prevValue: prev?.value ?? null,
        ma3Latest: ma3[ma3.length - 1]?.value ?? null,
        date: latest.date,
        series: additions,
        ma3Series: ma3
      };
    }),
    runTask("us_unemployment", async () => {
      const series = blsCache?.LNS14000000?.length >= 24 ? blsCache.LNS14000000 : await fetchFred("UNRATE", "2023-01-01");
      const src = blsCache?.LNS14000000?.length >= 24 ? "U.S. BLS Official API (LNS14000000)" : "FRED / BLS (UNRATE)";
      const latest = series[series.length - 1];
      const prev = series[series.length - 2];
      return {
        source: src,
        latest: latest.value,
        prevValue: prev?.value ?? null,
        date: latest.date,
        series
      };
    }),
    runTask("china_cpi", fetchChinaCpi),
    runTask("taiwan_cpi", fetchTaiwanCpi),
    runTask("china_nbs_pmi", async () => {
      const series = await fetchChinaNbsPmi();
      const latest = series[series.length - 1];
      const prev = series[series.length - 2];
      return {
        source: "中國國家統計局 / 東方財富 (官方製造業 PMI)",
        latest: latest.value,
        prevValue: prev?.value ?? null,
        date: latest.date,
        series
      };
    }),
    runTask("china_housing_prices", async () => {
      const series = await fetchChinaHousingPrices();
      const latest = series[series.length - 1];
      const prev = series[series.length - 2];
      return {
        source: "中國國家統計局 70 大中城市新建商品住宅價格年增率均值 (東方財富)",
        isProxy: true,
        proxyNote: "以 70 城新建商品住宅年增率簡單平均呈現整體房價走勢",
        latest: latest.value,
        prevValue: prev?.value ?? null,
        date: latest.date,
        series
      };
    }),
    runTask("twse_foreign_net", async () => {
      const tw = await fetchTwseForeign();
      return { source: "台灣證券交易所 (TWSE BFI82U)", ...tw };
    }),
    runTask("taiwan_strait_pla", async () => {
      const rows = await fetchTaiwanStraitPla();
      const last30 = rows.slice(-30);
      const latest = rows[rows.length - 1];
      return {
        source: "國立中山大學政治學研究所 Taiwan Strait Monitor (彙整國防部每日通報)",
        date: latest.date,
        latestAircraft: latest.aircraft,
        latestVessels: latest.vessels,
        last30AircraftSum: last30.reduce((s, r) => s + r.aircraft, 0),
        last30VesselsSum: last30.reduce((s, r) => s + r.vessels, 0),
        series: rows
      };
    })
  ]);

  // 3. Remaining FRED-dependent series: prefer newest valid source (FRED cache vs direct sources),
  //    skip direct FRED when cache <= 36h, mark stale only if cache > 72h and no direct source worked.
  await runTask("us_core_pce", async () => {
    return resolveFredBackedIndicator({
      seriesSpecs: [{ id: "PCEPILFE", cosd: "2022-01-01" }],
      fredSource: "FRED / BEA (PCEPILFE)",
      cache: fredCache,
      nowMs,
      startedAt,
      buildFromFred: (map, meta) => {
        const calc = computeYoYandMoM(map.PCEPILFE);
        return { ...meta, ...calc, series: calc.yoySeries };
      },
      extraDirectSource: {
        label: "DBnomics Core PCE",
        fetch: async () => {
          const idx = await fetchDbnomicsCorePce();
          const calc = computeYoYandMoM(idx);
          return {
            date: calc.date,
            payload: { source: "BEA / DBnomics (NIPA Core PCE)", ...calc, series: calc.yoySeries }
          };
        }
      }
    });
  });

  await runTask("ea_hicp", async () => {
    return resolveFredBackedIndicator({
      seriesSpecs: [{ id: "CP0000EZ19M086NEST", cosd: "2022-01-01" }],
      fredSource: "FRED / Eurostat (CP0000EZ19M086NEST)",
      cache: fredCache,
      nowMs,
      startedAt,
      buildFromFred: (map, meta) => {
        const calc = computeYoYandMoM(map.CP0000EZ19M086NEST);
        return { ...meta, ...calc, series: calc.yoySeries };
      }
    });
  });

  await runTask("us_jobless_claims", async () => {
    return resolveFredBackedIndicator({
      seriesSpecs: [
        { id: "ICSA", cosd: "2023-01-01" },
        { id: "IC4WSA", cosd: "2023-01-01" }
      ],
      fredSource: "FRED / DOL (ICSA & IC4WSA)",
      cache: fredCache,
      nowMs,
      startedAt,
      buildFromFred: (map, meta) => {
        const icsa = map.ICSA;
        const ic4 = map.IC4WSA;
        const latest = icsa[icsa.length - 1];
        const prev = icsa[icsa.length - 2];
        const avg4 = ic4[ic4.length - 1];
        return {
          ...meta,
          latest: latest.value,
          prevValue: prev?.value ?? null,
          avg4w: avg4?.value ?? null,
          date: latest.date,
          series: icsa,
          avg4wSeries: ic4
        };
      }
    });
  });

  await runTask("us_hy_spread", async () => {
    return resolveFredBackedIndicator({
      seriesSpecs: [{ id: "BAMLH0A0HYM2", cosd: "2023-01-01" }],
      fredSource: "FRED / ICE BofA (BAMLH0A0HYM2)",
      cache: fredCache,
      nowMs,
      startedAt,
      buildFromFred: (map, meta) => {
        const series = map.BAMLH0A0HYM2;
        const latest = series[series.length - 1];
        const prev = series[series.length - 2];
        const m1 = findValueDaysAgo(series, 30);
        return {
          ...meta,
          latest: latest.value,
          latestBp: Math.round(latest.value * 100),
          date: latest.date,
          dailyBp: prev ? Math.round((latest.value - prev.value) * 100) : null,
          monthlyBp: m1 != null ? Math.round((latest.value - m1) * 100) : null,
          series
        };
      }
    });
  });

  // Derived spreads
  if (out.indicators.it_10y?.status === "live" && out.indicators.de_10y?.status === "live") {
    const deMap = new Map(out.indicators.de_10y.series.map(p => [p.date, p.value]));
    const spreadSeries = out.indicators.it_10y.series
      .filter(p => deMap.has(p.date))
      .map(p => ({ date: p.date, value: Math.round((p.value - deMap.get(p.date)) * 100) }));
    if (spreadSeries.length) {
      const latest = spreadSeries[spreadSeries.length - 1];
      const prev = spreadSeries[spreadSeries.length - 2];
      const candidateItDe = {
        status: "live",
        stale: false,
        isProxy: true,
        proxyNote: "以 ECB 官方月度 10 年公債殖利率相減計算（基點）",
        source: "ECB Data Portal (IT 10Y - DE 10Y)",
        latest: latest.value,
        date: latest.date,
        monthlyBp: prev ? latest.value - prev.value : null,
        series: spreadSeries
      };
      if (isOlderObservation(prevMap.it_de_spread, candidateItDe)) {
        out.indicators.it_de_spread = { ...prevMap.it_de_spread, lastAttemptAt: startedAt };
      } else {
        out.indicators.it_de_spread = candidateItDe;
      }
    }
  }

  if (out.indicators.de_10y?.status === "live" && out.indicators.us_10y?.status === "live") {
    out.indicators.de_10y.spreadVsUsBp = Math.round((out.indicators.de_10y.latest - out.indicators.us_10y.latest) * 100);
  }

  if (out.indicators.wti?.status === "live" && out.indicators.brent?.status === "live") {
    out.indicators.wti.spreadVsBrent = Number((out.indicators.wti.latest - out.indicators.brent.latest).toFixed(2));
  }

  const unavailableDefs = {
    us_ism_pmi: {
      status: "unavailable",
      reason: "美國 ISM 製造業 PMI 受著作權授權限制，FRED 與 DBnomics 已停止提供即時更新，尚無免費穩定公開 API。"
    },
    ea_mfg_pmi: {
      status: "unavailable",
      reason: "歐元區 S&P Global / HCOB 製造業 PMI 屬付費授權數據，尚無免費穩定公開 API。"
    },
    china_caixin_pmi: {
      status: "unavailable",
      reason: "中國財新（S&P Global）製造業 PMI 屬付費授權數據，尚無免費穩定公開 API；目前以中國官方製造業 PMI 呈現。"
    },
    taiwan_export_orders: {
      status: "unavailable",
      reason: "經濟部統計處外銷訂單月度時間序列尚未提供免驗證結構化 JSON/CSV 開放 API。"
    },
    taiwan_exports: {
      status: "unavailable",
      reason: "財政部海關進出口貿易統計月度年增率尚未提供免驗證結構化 JSON/CSV 開放 API。"
    },
    china_tsf: {
      status: "unavailable",
      reason: "中國人民銀行社會融資規模增量（TSF）尚無穩定免費免金鑰 JSON/CSV API。"
    },
    china_new_home_sales: {
      status: "unavailable",
      reason: "中國國家統計局商品房銷售面積/金額月度介面封鎖海外雲端 IP（403），尚無穩定免費替代 API。"
    }
  };

  for (const [k, v] of Object.entries(unavailableDefs)) {
    out.indicators[k] = v;
  }

  const news = await fetchGeopoliticsNews();

  fs.writeFileSync(INDICATORS_PATH, JSON.stringify(out, null, 2), "utf8");
  fs.writeFileSync(NEWS_PATH, JSON.stringify(news, null, 2), "utf8");

  const archRes = archiveGeopolitics({ mainPath: GEO_SRC, archivePath: GEO_ARCHIVE, maxAgeDays: 30 });
  if (fs.existsSync(GEO_SRC) && archRes.ok) {
    fs.copyFileSync(GEO_SRC, GEO_DST);
  } else if (!archRes.ok) {
    console.warn(`[archive] Skipped copying ${GEO_SRC} to public/ due to: ${archRes.reason}`);
  }

  const counts = Object.values(out.indicators).reduce((acc, v) => {
    acc[v.status] = (acc[v.status] || 0) + 1;
    if (v.stale) acc.stale++;
    return acc;
  }, { live: 0, unavailable: 0, stale: 0 });

  console.log(`\nDone at ${startedAt}. Live: ${counts.live}, Stale: ${counts.stale}, Unavailable: ${counts.unavailable}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}
