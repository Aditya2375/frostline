# Frostline

An hourly ice and fog outlook for a cold-morning drive, built from the public
weather forecast.

You have a 5 AM bus out of a hill town, or a dawn drive down a highway that
fogs over every December. Frostline reads the next eighteen hours for your
coordinates and turns them into one number per hour: how likely the road
surface is to be frozen, or the air to be fogged in, and what that means for
the time you were planning to leave.

![Frostline](docs/screenshot.png)

## What it does

- **One verdict, not a dashboard.** "Icy around 5 AM. It runs from 3 AM to
  8 AM. The first clear stretch is from 9 AM."
- **Eighteen hours, one bar each.** Colour and height are the hazard index;
  hover or click an hour to see what drove it.
- **The numbers are on the page.** Air temperature, dew point, spread, modelled
  road surface, radiative drop, wind, cloud and rain for the selected hour, so
  the score is never a black box.
- **Any place.** Type a town or use your location. Open-Meteo's geocoder and
  forecast API are free and need no key.

## The model

`core/risk.mjs` is a pure module: no DOM, no network, no storage. It is the same
file the browser loads, the local server runs and the Lambda handler calls.

1. **Surface temperature.** A road radiates heat to a clear sky. The model takes
   up to 4.5 °C off the air temperature, scaled by cloud cover and by wind
   (moving air mixes warmer air down), and keeps a quarter of that in daylight.
2. **Ice.** Rain on a surface at or below 0 °C scores 70–100. With no rain,
   frost forms when the dew point reaches down to the cold surface, scoring
   40–95. A wet surface within 1.5 °C of freezing scores 35.
3. **Fog.** A small dew-point spread plus light wind scores high; either one
   alone does not.
4. **Hazard index.** The worse of the two, 0–100, with the dominant factor named.

The limits are real and are printed on the page: this is a forecast-derived
estimate, not a measurement. It knows nothing about shade, bridges, gritting or
the road you actually take.

## Where AWS fits

The scoring engine is the Lambda function in `lambda/api.mjs`, deployed by the
SAM template in `template.yaml`:

- **Lambda** behind a **Function URL** takes `lat`/`lon`, pulls the forecast,
  scores it and returns the same JSON shape the page already understands.
- **DynamoDB** holds a fifteen-minute read-through cache keyed by rounded
  coordinates and the current hour, with TTL expiry, so a second visitor for
  the same valley does not re-hit the forecast service.
- **EventBridge** pings the function at 06:15 IST, half an hour before the first
  dawn drives, so the first request of the morning is a cache hit.

Everything in the template fits inside the AWS free tier: Lambda on arm64,
on-demand DynamoDB, a scheduled invoke every 24 hours.

Live demo: <https://frostline-winter.surge.sh/>
Demo video (72 s): <https://frostline-winter.surge.sh/frostline-demo.mp4>

```bash
sam build
sam deploy --guided          # prints a FunctionUrl
# then: https://adityar2375.github.io/frostline/?api=<FunctionUrl>
```

## Run it locally

No account, no credentials, no Docker.

```bash
node local/dev-server.mjs        # http://localhost:3000
```

That serves the static files and mounts the Lambda handler at `/forecast`, so
the page runs against the same code path the deployed function uses:

```
http://localhost:3000/?api=http://localhost:3000
```

Check the API on its own, the way API Gateway would call it:

```bash
node scripts/smoke.mjs 28.65 77.23     # Delhi
node scripts/smoke.mjs 34.08 74.80     # Srinagar
```

To exercise the DynamoDB branch, run DynamoDB Local and point the handler at it:

```bash
java -Djava.library.path=./DynamoDBLocal_lib -jar DynamoDBLocal.jar -inMemory -port 8000 &
CACHE_TABLE=frostline-cache AWS_REGION=ap-south-1 AWS_ACCESS_KEY_ID=local \
  AWS_SECRET_ACCESS_KEY=local node local/dev-server.mjs
```

## Layout

```
core/risk.mjs        the model: pure functions, shared by every runtime
lambda/api.mjs       the Lambda handler: forecast fetch, DynamoDB cache, JSON out
template.yaml        SAM: function, function URL, table, dawn schedule
local/dev-server.mjs static files + the same handler over plain HTTP
scripts/smoke.mjs    calls the handler with a fake API Gateway event
assets/              the page: hand-written CSS, one ES module
```

## Data

Forecast and geocoding from [Open-Meteo](https://open-meteo.com), which is free
for non-commercial use and needs no API key. Nothing about you is stored
server-side; the last place you looked at sits in `localStorage`.

## Licence

MIT.
