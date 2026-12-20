// Calls the Lambda handler the way API Gateway would, and prints what it did.
// Used to check the API without deploying it.
//
//   node scripts/smoke.mjs             # Delhi
//   node scripts/smoke.mjs 31.10 77.17 # Shimla

import { handler } from "../lambda/api.mjs";

const lat = process.argv[2] || "28.65";
const lon = process.argv[3] || "77.23";

const res = await handler({
  rawPath: "/forecast",
  queryStringParameters: { lat, lon },
});

if (res.statusCode !== 200) {
  console.error(res.statusCode, res.body);
  process.exit(1);
}

const body = JSON.parse(res.body);
console.log(`${lat},${lon}  source=${body.source}  model=${body.model}`);
console.log(body.verdict.headline);
console.log(body.verdict.detail);
console.log("");
for (const h of body.hours) {
  const bar = "█".repeat(Math.round(h.score / 5)).padEnd(20, "·");
  console.log(
    `${h.time.slice(11, 16)}  ${bar} ${String(h.score).padStart(3)}  road ${String(h.road).padStart(5)}°C  air ${String(h.temp).padStart(5)}°C  ${h.band}`,
  );
}
