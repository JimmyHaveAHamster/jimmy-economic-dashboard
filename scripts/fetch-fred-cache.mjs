#!/usr/bin/env node
/**
 * Fetches FRED CSV series locally (from a host that can reach fred.stlouisfed.org)
 * and writes them to data/fred-cache.json for GitHub Actions to consume.
 * Zero external npm dependencies, no API key required (Node 20+ native fetch).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
export const DEFAULT_CACHE_PATH = path.join(ROOT, "data", "fred-cache.json");

export const FRED_CACHE_SERIES = [
  { id: "PCEPILFE", cosd: "2022-01-01", minObs: 24 },
  { id: "CP0000EZ19M086NEST", cosd: "2022-01-01", minObs: 24 },
  { id: "ICSA", cosd: "2023-01-01", minObs: 50 },
  { id: "IC4WSA", cosd: "2023-01-01", minObs: 50 },
  { id: "BAMLH0A0HYM2", cosd: "2023-01-01", minObs: 100 }
];

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function nowTaipeiISO() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false
  });
  return fmt.format(now).replace(" ", "T") + "+08:00";
}

export function parseFredCsv(text) {
  const lines = String(text || "").trim().split(/\r?\n/);
  if (lines.length < 2 || !lines[0].includes(",")) {
    throw new Error("Unexpected FRED CSV format");
  }
  const byDate = new Map();
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(",");
    if (parts.length < 2) continue;
    const date = parts[0].trim();
    const raw = parts[1].trim();
    if (!ISO_DATE_RE.test(date) || !raw || raw === ".") continue;
    const val = Number(raw);
    if (!Number.isFinite(val)) continue;
    byDate.set(date, Number(val.toFixed(4)));
  }
  const observations = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, value]) => ({ date, value }));
  if (!observations.length) throw new Error("No valid FRED observations");
  return observations;
}

async function fetchFredSeries(seriesId, cosd, timeoutMs = 20000, retries = 1) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}&cosd=${encodeURIComponent(cosd)}`;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          "User-Agent": UA,
          Accept: "text/csv,*/*"
        }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return parseFredCsv(text);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

function isValidObservations(obs) {
  return Array.isArray(obs) && obs.length > 0 && obs.every(
    p => p && typeof p.date === "string" && ISO_DATE_RE.test(p.date) && typeof p.value === "number" && Number.isFinite(p.value)
  );
}

function loadPreviousCache(cachePath) {
  try {
    if (!fs.existsSync(cachePath)) return { series: {} };
    const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    if (parsed && typeof parsed === "object" && parsed.series && typeof parsed.series === "object") {
      return parsed;
    }
  } catch (err) {
    console.warn(`[fred-cache] Could not parse existing cache (${err.message}); starting fresh.`);
  }
  return { series: {} };
}

export async function updateFredCache({
  cachePath = DEFAULT_CACHE_PATH,
  seriesSpecs = FRED_CACHE_SERIES,
  fetcher = fetchFredSeries
} = {}) {
  const runAt = nowTaipeiISO();
  const prev = loadPreviousCache(cachePath);
  const nextSeries = {};
  const failed = [];

  for (const spec of seriesSpecs) {
    const prevEntry = prev.series?.[spec.id];
    const prevObs = isValidObservations(prevEntry?.observations) ? prevEntry.observations : null;
    try {
      const obs = await fetcher(spec.id, spec.cosd);
      if (!isValidObservations(obs)) {
        throw new Error("Empty or invalid observations");
      }
      if (obs.length < (spec.minObs || 1)) {
        throw new Error(`Too few observations (${obs.length} < ${spec.minObs})`);
      }
      if (prevObs && prevObs.length >= 10) {
        const minAllowed = Math.max(5, Math.floor(prevObs.length * 0.5));
        if (obs.length < minAllowed) {
          throw new Error(`Truncated series (${obs.length} vs previous ${prevObs.length})`);
        }
        const prevLatest = prevObs[prevObs.length - 1].date;
        const nextLatest = obs[obs.length - 1].date;
        if (nextLatest < prevLatest) {
          throw new Error(`Older latest date (${nextLatest} < previous ${prevLatest})`);
        }
      }
      const latestDate = obs[obs.length - 1].date;
      nextSeries[spec.id] = {
        cosd: spec.cosd,
        fetchedAt: runAt,
        latestDate,
        observations: obs
      };
      console.log(`[OK]   ${spec.id} (latest=${latestDate}, n=${obs.length})`);
    } catch (err) {
      failed.push({ id: spec.id, error: err.message });
      console.error(`[FAIL] ${spec.id}: ${err.message}`);
      if (prevObs) {
        nextSeries[spec.id] = {
          cosd: prevEntry.cosd || spec.cosd,
          fetchedAt: prevEntry.fetchedAt || prev.fetchedAt || null,
          latestDate: prevEntry.latestDate || prevObs[prevObs.length - 1].date,
          observations: prevObs
        };
        console.warn(`[KEEP] ${spec.id}: preserved previous cached data (latest=${nextSeries[spec.id].latestDate}, fetchedAt=${nextSeries[spec.id].fetchedAt})`);
      }
    }
  }

  if (Object.keys(nextSeries).length > 0) {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const out = {
      schemaVersion: "1.0",
      fetchedAt: failed.length === 0 ? runAt : (prev.fetchedAt || runAt),
      series: nextSeries
    };
    const tmpPath = `${cachePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(out, null, 2) + "\n", "utf8");
    fs.renameSync(tmpPath, cachePath);
  }

  return { runAt, failed, seriesCount: Object.keys(nextSeries).length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  updateFredCache()
    .then(res => {
      if (res.failed.length > 0) {
        const names = res.failed.map(f => `${f.id} (${f.error})`).join(", ");
        console.error(`FRED cache update completed with failures: ${names}`);
        process.exit(1);
      }
      console.log(`FRED cache updated successfully at ${res.runAt} (${res.seriesCount} series).`);
    })
    .catch(err => {
      console.error("Fatal error updating FRED cache:", err);
      process.exit(1);
    });
}
