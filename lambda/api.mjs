// Frostline API — the AWS half of the project.
//
// One Lambda function behind a Function URL. It takes a latitude and
// longitude, reads the hourly forecast, scores it with the same core/risk.mjs
// the browser uses, and caches the scored answer in DynamoDB for fifteen
// minutes so a second visitor for the same valley does not hit the forecast
// service again.
//
// Deploy:  sam build && sam deploy --guided
// Local:   node local/dev-server.mjs   (same handler, no AWS account needed)

import { scoreForecast, firstIndexFrom, verdict } from "../core/risk.mjs";

const HOURLY = "temperature_2m,dew_point_2m,precipitation,wind_speed_10m,cloud_cover,is_day";
const CACHE_SECONDS = 900;

const json = (statusCode, body) => ({
  statusCode,
  headers: {
    "content-type": "application/json",
    "cache-control": "public, max-age=300",
    "access-control-allow-origin": "*",
  },
  body: JSON.stringify(body),
});

export async function forecast({ lat, lon }) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=${HOURLY}&forecast_days=2&timezone=auto`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`forecast service said ${res.status}`);
  const payload = await res.json();

  const offset = payload.utc_offset_seconds ?? 0;
  const nowLocal = new Date(Date.now() + offset * 1000).toISOString().slice(0, 16);
  const start = firstIndexFrom(payload, nowLocal);
  const hours = scoreForecast(payload, { fromIndex: start, count: 18 });

  return {
    lat: Number(lat),
    lon: Number(lon),
    utc_offset_seconds: offset,
    hours,
    verdict: verdict(hours),
    source: "lambda",
    model: "frostline-1.0",
    generated_at: new Date().toISOString(),
  };
}

/* ---------- DynamoDB cache ---------- */

// Loaded only when a table is configured, so the handler also runs on a laptop
// with no AWS credentials and no SDK installed.
let ddb = null;
async function table() {
  if (!process.env.CACHE_TABLE) return null;
  if (!ddb) {
    const { DynamoDBClient } = await import("@aws-sdk/client-dynamodb");
    const { DynamoDBDocumentClient, GetCommand, PutCommand } = await import("@aws-sdk/lib-dynamodb");
    const endpoint = process.env.DYNAMODB_ENDPOINT;
    const client = DynamoDBDocumentClient.from(new DynamoDBClient(endpoint ? { endpoint } : {}));
    ddb = { client, GetCommand, PutCommand };
  }
  return ddb;
}

function cacheKey(lat, lon) {
  const hour = new Date().toISOString().slice(0, 13);
  return { pk: `f#${Number(lat).toFixed(2)}#${Number(lon).toFixed(2)}#${hour}` };
}

async function readCache(lat, lon) {
  const store = await table();
  if (!store) return null;
  try {
    const out = await store.client.send(new store.GetCommand({ TableName: process.env.CACHE_TABLE, Key: cacheKey(lat, lon) }));
    return out.Item ? JSON.parse(out.Item.body) : null;
  } catch (err) {
    console.error("cache read failed", err.message);
    return null;
  }
}

async function writeCache(lat, lon, body) {
  const store = await table();
  if (!store) return;
  try {
    await store.client.send(
      new store.PutCommand({
        TableName: process.env.CACHE_TABLE,
        Item: {
          ...cacheKey(lat, lon),
          body: JSON.stringify(body),
          expires_at: Math.floor(Date.now() / 1000) + CACHE_SECONDS,
        },
      }),
    );
  } catch (err) {
    console.error("cache write failed", err.message);
  }
}

/* ---------- handler ---------- */

export async function handler(event) {
  const path = event.rawPath || event.path || "/";
  const qs = event.queryStringParameters || {};
  const lat = Number(qs.lat);
  const lon = Number(qs.lon);

  if (path === "/" || path === "/health") {
    return json(200, { ok: true, model: "frostline-1.0", cache: Boolean(process.env.CACHE_TABLE) });
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return json(400, { error: "give me lat and lon" });
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json(400, { error: "lat and lon are out of range" });
  }

  const cached = await readCache(lat, lon);
  if (cached) return json(200, { ...cached, cached: true });

  try {
    const body = await forecast({ lat, lon });
    await writeCache(lat, lon, body);
    return json(200, body);
  } catch (err) {
    return json(502, { error: err.message });
  }
}
