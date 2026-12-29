/**
 * Automatically archives non-major geopolitical timeline events older than 30 days
 * (in Asia/Taipei) from data/geopolitics.json to data/geopolitics-archive.json.
 *
 * Guarantees:
 * - Age > 30 days in Asia/Taipei AND major !== true -> moved to archive.
 * - Exactly 30 days old stays in main file.
 * - Major events (major === true) always stay in main file.
 * - Append & dedupe in archive; never deletes existing archived items.
 * - Writes archive BEFORE removing anything from main file.
 * - If either file fails to parse, leaves both untouched and returns { ok: false }.
 */
import fs from "node:fs";
import path from "node:path";

export function todayTaipeiDateStr(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return fmt.format(now); // YYYY-MM-DD
}

export function nowTaipeiISO(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  return fmt.format(now).replace(" ", "T") + "+08:00";
}

function daysBetween(todayYmd, eventYmd) {
  if (typeof eventYmd !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(eventYmd)) return NaN;
  const tMs = Date.parse(`${todayYmd}T00:00:00Z`);
  const eMs = Date.parse(`${eventYmd}T00:00:00Z`);
  if (!Number.isFinite(tMs) || !Number.isFinite(eMs)) return NaN;
  return Math.floor((tMs - eMs) / 86400000);
}

function eventDedupeKey(ev) {
  const d = String(ev?.date || "").trim();
  const t = String(ev?.title || "").trim();
  const u = String(ev?.sourceUrl || "").trim();
  return `${d}|${t}|${u}`;
}

export function archiveGeopolitics({
  mainPath,
  archivePath,
  maxAgeDays = 30,
  todayStr = todayTaipeiDateStr()
}) {
  // 1. Parse main file
  if (!fs.existsSync(mainPath)) {
    return { ok: false, changed: false, movedCount: 0, reason: "main file missing" };
  }
  let mainData;
  try {
    mainData = JSON.parse(fs.readFileSync(mainPath, "utf8"));
    if (!mainData || typeof mainData !== "object" || !mainData.regions || typeof mainData.regions !== "object") {
      throw new Error("missing regions object");
    }
  } catch (err) {
    console.warn(`[archive] Skipping: failed to parse ${mainPath}: ${err.message}`);
    return { ok: false, changed: false, movedCount: 0, reason: `main parse error: ${err.message}` };
  }

  // 2. Parse existing archive file (if present)
  let archiveData = {
    schemaVersion: "1.0",
    updatedAt: null,
    regions: {}
  };
  if (fs.existsSync(archivePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(archivePath, "utf8"));
      if (!parsed || typeof parsed !== "object" || !parsed.regions || typeof parsed.regions !== "object") {
        throw new Error("missing regions object");
      }
      archiveData = parsed;
    } catch (err) {
      console.warn(`[archive] Skipping: failed to parse ${archivePath}: ${err.message}`);
      return { ok: false, changed: false, movedCount: 0, reason: `archive parse error: ${err.message}` };
    }
  }

  // 3. Identify events to archive per region
  let movedCount = 0;
  const nextMainRegions = {};
  const nextArchiveRegions = { ...archiveData.regions };

  for (const [regionKey, regionObj] of Object.entries(mainData.regions)) {
    const timeline = Array.isArray(regionObj?.timeline) ? regionObj.timeline : [];
    const keep = [];
    const toArchive = [];

    for (const ev of timeline) {
      const age = daysBetween(todayStr, ev?.date);
      const isMajor = ev?.major === true;
      if (Number.isFinite(age) && age > maxAgeDays && !isMajor) {
        toArchive.push(ev);
      } else {
        keep.push(ev);
      }
    }

    if (toArchive.length > 0) {
      movedCount += toArchive.length;
      const existingArchived = Array.isArray(nextArchiveRegions[regionKey]) ? [...nextArchiveRegions[regionKey]] : [];
      const seen = new Set(existingArchived.map(eventDedupeKey));
      for (const ev of toArchive) {
        const key = eventDedupeKey(ev);
        if (!seen.has(key)) {
          seen.add(key);
          existingArchived.push(ev);
        }
      }
      existingArchived.sort((a, b) => String(b?.date || "").localeCompare(String(a?.date || "")));
      nextArchiveRegions[regionKey] = existingArchived;
    }

    nextMainRegions[regionKey] = {
      ...regionObj,
      timeline: keep
    };
  }

  if (movedCount === 0) {
    return { ok: true, changed: false, movedCount: 0 };
  }

  const ts = nowTaipeiISO();
  const nextArchiveData = {
    schemaVersion: archiveData.schemaVersion || "1.0",
    updatedAt: ts,
    regions: nextArchiveRegions
  };
  const nextMainData = {
    ...mainData,
    regions: nextMainRegions
  };

  // 4. Write archive FIRST, before removing anything from main file
  fs.mkdirSync(path.dirname(archivePath), { recursive: true });
  const tmpArchive = `${archivePath}.tmp`;
  fs.writeFileSync(tmpArchive, JSON.stringify(nextArchiveData, null, 2) + "\n", "utf8");
  fs.renameSync(tmpArchive, archivePath);

  // 5. Only after archive write succeeds, update main file
  const tmpMain = `${mainPath}.tmp`;
  fs.writeFileSync(tmpMain, JSON.stringify(nextMainData, null, 2) + "\n", "utf8");
  fs.renameSync(tmpMain, mainPath);

  console.log(`[archive] Moved ${movedCount} event(s) older than ${maxAgeDays} days to ${path.basename(archivePath)}`);
  return { ok: true, changed: true, movedCount };
}
