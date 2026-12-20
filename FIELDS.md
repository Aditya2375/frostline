# Winter Hacks — submit form field pack

Form: https://www.wemakedevs.org/aws/winter/submit
Gate first: three checkboxes, then "Continue to the form".
Signed in as Aditya Kulkarni, WeMakeDevs username `@adityaaakulkarni`, and the site itself says
"You are registered for Winter Hacks, and it closes in 3 hours with nothing entered yet."

## Part 1 — Team details

- Team leader's WeMakeDevs username: `adityaaakulkarni`
- Team leader's GitHub: `https://github.com/Aditya2375`
- Team leader's LinkedIn: `https://www.linkedin.com/in/adityaaakulkarni/`
- Resume: optional. Leave blank unless a public resume link is wanted for the Amazon fast track.

## Part 2 — Project details

- Project title: `Frostline`
- GitHub link to project: `https://github.com/Aditya2375/frostline`
- Deployed link to project: `https://frostline-winter.surge.sh/`
- YouTube video demo link: see the video note at the bottom.

### What does your project do?

Frostline tells you whether the road ahead is going to be icy or fogged in before you leave.

It is for two people. The one leaving a hill town at 5 AM, and the one driving the flat highway
that fogs over every December in north India. Both have the same decision to make before sunrise:
leave now, leave later, or take the longer road that stays low. A normal weather app answers a
different question. It gives the air temperature at the nearest airport, which is not what puts a
car in a ditch. What matters is the surface of the road: whether it is below freezing, and whether
it is wet.

Frostline reads the hourly forecast for your coordinates and models a road surface from it. It
takes up to 4.5 C off the air temperature, scaled by cloud cover (a clear sky lets the road radiate
heat away) and by wind (moving air mixes warmer air back down), and keeps a quarter of that in
daylight. Rain on a surface at or below zero scores 70 to 100. Without rain, frost still forms when
the dew point reaches down to the cold surface. Fog is scored separately from the dew-point spread
and the wind, because fog needs air close to saturation and light wind. The hazard index is
whichever of the two is worse.

The page gives one verdict in a sentence ("Icy around 5 AM. It runs from 3 AM to 8 AM. The first
clear stretch is from 9 AM"), then eighteen hours as one bar each. Clicking an hour shows every
number behind its score: air temperature, dew point, the spread, the modelled road surface, how far
the surface dropped below the air, wind, cloud, rain, plus separate ice and fog meters. Any place
can be searched by name or taken from the device location. The page also states what it does not
know, because a wrong confidence here is dangerous: it says nothing about shade, bridges, gritting,
or the road you actually take. It is a heads-up before you leave, not a road report.

Live: https://frostline-winter.surge.sh/
Code: https://github.com/Aditya2375/frostline
Demo: https://frostline-winter.surge.sh/frostline-demo.mp4

### How did you use AWS in your project?

The scoring engine is a Lambda function, and the page talks to it as an API.

AWS services:
- **Lambda**, behind a **Lambda Function URL** with CORS. The handler takes `lat` and `lon` from the
  URL event, fetches the hourly forecast, scores it with `core/risk.mjs` — the exact module the
  browser imports, so the demo and the function cannot drift apart — and returns the verdict and
  the hours as JSON.
- **DynamoDB** as a fifteen-minute read-through cache, keyed by rounded coordinates plus the
  current hour, with TTL expiry on `expires_at`. A second visitor for the same valley at the same
  hour gets a cache hit instead of a second forecast call.
- **EventBridge** (a scheduled rule in the SAM template) invokes the function at 06:15 IST, half an
  hour before the first dawn drives, so the first request of the morning is warm.
- **AWS SAM** (`template.yaml`) defines the whole stack: one arm64 Node function, its Function URL,
  the table, the schedule and a least-privilege policy scoped to that one table. It fits in the free
  tier: on-demand DynamoDB, one scheduled invoke a day, a function that runs for a few hundred
  milliseconds.

AWS open source:
- **AWS SAM CLI** for `sam build` / `sam deploy`, and `sam local` for the same handler on a laptop.
- **DynamoDB Local**, AWS's own local DynamoDB, to exercise the cache path with no AWS account.
  Verified tonight: first request `cached: false`, second identical request `cached: true`, through
  the real AWS SDK v3 against DynamoDB Local.
- **AWS SDK for JavaScript v3** (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`) in the handler.

Honest scope: the stack is not deployed to a live AWS account, because this was built on an account
with no payment method attached. The SAM template is complete and the same handler runs locally
(`node local/dev-server.mjs`) against DynamoDB Local, which is what the demo shows. The hosted page
runs the same engine in the browser so the tool works for anyone who opens the link.

### Team leader's contributions

Solo entry. Aditya Kulkarni did all of it: the road-surface and hazard model, the page and its
design, the Lambda handler, the DynamoDB cache, the SAM template, the local dev server and smoke
script, the README and writeup, and the demo recording.

## Part 3 — Feedback

### Your feedback on the AWS services you used

- **Lambda Function URLs**: the fastest path from an idea to a callable endpoint, but CORS is
  configured per URL and the console gives no preview of the headers it will actually send, so the
  first browser call fails with an opaque CORS error and there is nothing in the function logs
  about it. A "test from a browser origin" button would save that hour.
- **SAM CLI**: `sam build` is reliable, but `sam local` needs Docker, which is a heavy prerequisite
  for a student on a laptop. Running the handler under plain Node with a fake API Gateway event did
  the same job in one file, and it would be worth documenting that path officially.
- **DynamoDB Local**: excellent once running, but the current release needs Java 17 and the download
  page does not say so, so it fails with a class-version error on the Java 11 most machines ship
  with. One line on the download page fixes that.
- **DynamoDB TTL**: the field name is fixed to a Unix timestamp and the deletion is best-effort with
  no visibility into when a row actually expires, which makes it hard to reason about cache
  correctness from the console.
- **Onboarding generally**: the free tier explanation is clear, but the path from "no AWS account" to
  "one working endpoint" needs a payment method before anything else, which is a hard stop for a
  student building a weekend project.

## Video note

The form labels the field "YouTube video demo link" and asks for a video that is published or
unlisted. The recorded demo exists and is public at
`https://frostline-winter.surge.sh/frostline-demo.mp4` (72 seconds, 1280x800, mp4). Uploading it to
YouTube needs a channel created on the Google account the browser is signed into; the account
currently has no channel, so studio.youtube.com redirects to youtube.com and shows a "Create
channel" dialog. Either create that channel and upload the file as unlisted, or paste the direct
link above if the form accepts a non-YouTube URL.
