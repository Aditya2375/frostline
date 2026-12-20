# Winter Hacks 2026 submission

**Project:** Frostline — an hourly ice and fog outlook for a cold-morning drive
**Repo:** https://github.com/Aditya2375/frostline
**Live:** https://frostline-winter.surge.sh/
**Demo:** https://frostline-winter.surge.sh/frostline-demo.mp4 (72 s, unlisted-equivalent: public link, not indexed)
**Team:** Aditya Kulkarni, solo

## Who it is for

The person leaving a hill town at 5 AM, and the person driving the flat
highway that fogs over every December in north India.

They have one decision to make before sunrise: leave now, leave later, or take
the longer road that stays low. Today they get that decision from a weather app
that tells them the air temperature at the nearest airport, which is not the
thing that puts a car in a ditch. The thing that matters is the surface of the
road: whether it is below freezing, and whether it is wet. Those are different
questions with different answers, and the gap between them is where a morning
goes wrong.

Frostline answers the surface question, hour by hour, for the next eighteen
hours, and says it in one sentence.

## What it does

Type a place, or let it use your location. The page reads the hourly forecast,
models a road surface from it, and prints a verdict:

> **Icy around 5 AM.** It runs from 3 AM to 8 AM. The first clear stretch is
> from 9 AM.

Under the verdict is the eighteen-hour strip: one bar per hour, height and
colour both the hazard index. Click an hour and the numbers behind it appear —
air temperature, dew point, the spread between them, the modelled road surface,
how much the surface dropped below the air, wind, cloud, rain — plus separate
ice and fog meters and a plain sentence about which one is driving the reading.

Three parts, all of them visible:

1. **Surface temperature.** A road loses heat to a clear sky; cloud traps some
   back and wind mixes warmer air down. The model takes up to 4.5 °C off the
   air temperature, scaled by cloud and wind, and a quarter of that in daylight.
2. **Ice.** Rain on a surface at or below zero scores 70–100. Without rain,
   frost still forms when the dew point reaches down to the cold surface
   (40–95). Wet and within 1.5 °C of freezing scores 35.
3. **Fog.** A small dew-point spread with light wind. Either alone does nothing.

The page also says what it does not know: shade, bridges, gritting, and the road
you actually take. It is a heads-up before you leave, not a road report.

## Where AWS fits

The scoring engine is a Lambda function, and the page talks to it as an API.

- **`lambda/api.mjs`** is the handler. It takes `lat`/`lon` from a Function URL
  event, fetches the forecast, scores it with `core/risk.mjs` — the exact module
  the browser imports — and returns the verdict and the hours.
- **DynamoDB** caches the scored answer for fifteen minutes, keyed by rounded
  coordinates and the current hour, with TTL expiry. A second person in the same
  valley at the same hour gets a cache hit instead of a second forecast call.
- **EventBridge** invokes the function at 06:15 IST, half an hour before the
  first dawn drives, so the morning's first request lands warm.
- **`template.yaml`** is the SAM stack: one arm64 Node function, its Function
  URL with CORS, the table, the schedule, and a least-privilege policy for the
  table only. It fits inside the free tier: on-demand DynamoDB, one scheduled
  invoke a day, a function that runs for a few hundred milliseconds.

The page runs in two modes with the same code. With `?api=<FunctionUrl>` it
calls the deployed function; without it, it reads the forecast directly in the
browser, which is how the hosted demo runs. `node local/dev-server.mjs` mounts
the same handler on localhost, so the whole API can be exercised — and was — with
no AWS account at all. `node scripts/smoke.mjs` calls the handler with the event
shape API Gateway sends.

## What works, and what is not finished

Working: the forecast fetch, the model, the verdict logic, the strip, the hour
detail, place search, geolocation, keyboard navigation, the Lambda handler, the
DynamoDB cache path (verified against DynamoDB Local), the SAM template.

Not done: the stack is not deployed to a live AWS account — this was built
without a payment method on the account, so the deployable stack and its local
twin are in the repo and the hosted page runs the static mode. No alerting
channel (SMS/email) yet, no saved routes, no multi-day outlook beyond the
18-hour window, and the model has not been validated against measured road
temperatures.
