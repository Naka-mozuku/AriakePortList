import fs from "node:fs";
import path from "node:path";

const STATION_INFO_URL =
  "https://api-public.odpt.org/api/v4/gbfs/docomo-cycle/station_information.json";

const STATION_STATUS_URL =
  "https://api-public.odpt.org/api/v4/gbfs/docomo-cycle/station_status.json";

const OUTPUT_PATH = path.join("data", "snapshot.json");

/* index.html と同じ除外ID・対象エリアにする */
const EXCLUDED_STATION_IDS = new Set(
  ["4936", "10109", "10434"].map((id) => String(id).trim())
);

function coverage(lat, lon) {
  if (
    35.62705 < lat &&
    lat < 35.64383 &&
    139.78184 < lon &&
    lon < 139.79506
  ) {
    return true;
  }

  if (
    35.63628 < lat &&
    lat < 35.63865 &&
    139.77887 < lon &&
    lon < 139.78187
  ) {
    return true;
  }

  return false;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "docomo-cycle-ariake-snapshot/1.0" },
    signal: AbortSignal.timeout(15000)
  });

  if (!res.ok) {
    throw new Error(`Fetch failed (${res.status}): ${url}`);
  }

  return res.json();
}

async function main() {
  const [infoJson, statusJson] = await Promise.all([
    fetchJson(STATION_INFO_URL),
    fetchJson(STATION_STATUS_URL)
  ]);

  if (!Array.isArray(infoJson?.data?.stations)) {
    throw new Error("station_information の形式が不正です");
  }

  if (!Array.isArray(statusJson?.data?.stations)) {
    throw new Error("station_status の形式が不正です");
  }

  const targetIds = new Set();

  for (const st of infoJson.data.stations) {
    if (st.station_id == null) continue;
    const stationId = String(st.station_id).trim();

    if (
      st.lat != null &&
      st.lon != null &&
      coverage(st.lat, st.lon) &&
      !EXCLUDED_STATION_IDS.has(stationId)
    ) {
      targetIds.add(stationId);
    }
  }

  const entries = [];
  let totalBikes = 0;

  for (const st of statusJson.data.stations) {
    if (st.station_id == null) continue;
    const stationId = String(st.station_id).trim();
    if (!targetIds.has(stationId)) continue;

    const bikes =
      typeof st.num_bikes_available === "number" ? st.num_bikes_available : 0;

    entries.push([stationId, bikes]);
    totalBikes += bikes;
  }

  entries.sort(([a], [b]) => a.localeCompare(b));

  const snapshot = {
    fetched_at: new Date().toISOString(),
    last_updated:
      typeof statusJson.last_updated === "number"
        ? statusJson.last_updated
        : null,
    total_bikes: totalBikes,
    bikes: Object.fromEntries(entries)
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(
    OUTPUT_PATH,
    `${JSON.stringify(snapshot, null, 2)}\n`,
    "utf8"
  );

  console.log(
    `Saved ${entries.length} stations (${totalBikes} bikes) to ${OUTPUT_PATH}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
