// Frostline risk model.
//
// Pure functions only: no network, no DOM, no storage. The same file runs in
// the browser, in the local dev server, and inside the Lambda handler, so what
// you see in the demo is the code that scores the forecast.
//
// Everything here is an approximation of a road surface, built from an hourly
// air forecast. It is a heads-up, not a road report. The limits are spelled out
// in README.md.

export const MODEL_VERSION = "frostline-1.0";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Radiative cooling of a road surface.
 *
 * At night a road loses heat to the sky. Clear skies let it radiate away, cloud
 * traps some of it back, and moving air mixes warmer air down onto the surface.
 * Sunlight reverses the whole thing, so in daylight we keep only a quarter of
 * the drop.
 *
 * @returns {number} degrees Celsius the surface sits below the air temperature
 */
export function surfaceDrop({ cloud, wind, isDay }) {
  const clearSky = 1 - clamp(cloud, 0, 100) / 100;
  const mixing = clamp(1 - wind / 30, 0, 1);
  const drop = 4.5 * clearSky * mixing;
  return isDay ? drop * 0.25 : drop;
}

/** Modelled road surface temperature in Celsius. */
export function roadTemperature(hour) {
  return hour.temp - surfaceDrop(hour);
}

/**
 * Ice risk, 0-100.
 *
 * Water on a surface at or below zero freezes. Without rain, frost still forms
 * when the air's dew point reaches down to the cold surface.
 */
export function iceRisk(hour) {
  const road = roadTemperature(hour);
  const wet = hour.precip > 0.1;
  const dewReachesSurface = hour.dewPoint >= road - 1;

  if (road <= 0 && wet) return { score: Math.round(clamp(70 + -road * 12, 70, 100)), reason: "rain on a freezing surface" };
  if (road <= 0 && dewReachesSurface) return { score: Math.round(clamp(40 + -road * 10, 40, 95)), reason: "frost forming on the surface" };
  if (road <= 1.5 && wet) return { score: 35, reason: "wet surface close to freezing" };
  if (road <= 1 && dewReachesSurface) return { score: 20, reason: "damp surface, frost possible" };
  return { score: 0, reason: "" };
}

/**
 * Fog risk, 0-100.
 *
 * Fog needs the air to be close to saturated (a small dew-point spread) and
 * the wind light enough that it is not mixed away.
 */
export function fogRisk(hour) {
  const spread = hour.temp - hour.dewPoint;
  const calm = clamp(1 - hour.wind / 12, 0, 1);
  const saturated = clamp((3 - spread) / 3, 0, 1);
  const score = Math.round(100 * saturated * calm);
  return { score: clamp(score, 0, 100), reason: score >= 30 ? "dew point close to the air temperature" : "" };
}

export const BANDS = [
  { id: "severe", min: 70, label: "Severe" },
  { id: "high", min: 50, label: "High" },
  { id: "moderate", min: 30, label: "Moderate" },
  { id: "low", min: 12, label: "Low" },
  { id: "clear", min: 0, label: "Clear" },
];

export function band(score) {
  return BANDS.find((b) => score >= b.min);
}

/** Score one hourly record into a hazard reading. */
export function scoreHour(hour) {
  const ice = iceRisk(hour);
  const fog = fogRisk(hour);
  const road = roadTemperature(hour);

  const dominant = ice.score >= fog.score ? "ice" : "fog";
  const score = Math.max(ice.score, fog.score);

  return {
    time: hour.time,
    temp: hour.temp,
    dewPoint: hour.dewPoint,
    spread: Math.round((hour.temp - hour.dewPoint) * 10) / 10,
    wind: hour.wind,
    cloud: hour.cloud,
    precip: hour.precip,
    road: Math.round(road * 10) / 10,
    drop: Math.round(surfaceDrop(hour) * 10) / 10,
    ice: ice.score,
    fog: fog.score,
    score,
    band: band(score).id,
    dominant,
    reason: score === 0 ? "" : dominant === "ice" ? ice.reason : fog.reason,
  };
}

/**
 * The headline: when is the bad stretch, and when should you leave.
 *
 * A departure window is two or more consecutive hours under `safeBelow`.
 * If nothing qualifies in the outlook, the advice says so rather than guessing.
 */
export function verdict(hours, { safeBelow = 25, dangerAbove = 30 } = {}) {
  const top = hours.reduce((a, b) => (b.score > a.score ? b : a));
  const risky = hours.filter((h) => h.score >= dangerAbove);

  const clearFrom = (from) => {
    for (let i = from; i + 1 < hours.length; i += 1) {
      if (hours[i].score < safeBelow && hours[i + 1].score < safeBelow) {
        return { start: hours[i].time, end: hours[i + 2] ? hours[i + 2].time : hours[i + 1].time };
      }
    }
    return null;
  };
  let window = clearFrom(0);

  if (!risky.length) {
    const edge = top.score >= 12;
    return {
      level: band(top.score).id,
      headline: edge ? "Nothing worth changing plans for." : "Clear road ahead.",
      detail: edge
        ? `The highest reading is ${top.score}/100 at ${clock(top.time)}, from ${
            top.dominant === "ice" ? "a surface close to freezing" : "damp morning air"
          }. That is below the level this tool flags.`
        : `Nothing in the next ${hours.length} hours reaches a low hazard reading. Check again before you leave.`,
      window,
      peak: top,
    };
  }

  const ice = top.dominant === "ice";
  const peak = risky.reduce((a, b) => (b.score > a.score ? b : a));
  const label =
    peak.score >= 70
      ? ice ? "Icy" : "Fogged in"
      : peak.score >= 50
        ? ice ? "Ice risk" : "Fog building"
        : ice ? "Slippery patches" : "Patchy fog";

  const first = risky[0];
  const last = risky[risky.length - 1];
  // A clear stretch only helps if it comes after the bad hours.
  window = clearFrom(hours.indexOf(last) + 1);
  const span =
    first.time === last.time
      ? `The worst of it is the single hour at ${clock(first.time)}.`
      : `It runs from ${clock(first.time)} to ${clock(last.time)}.`;

  return {
    level: band(peak.score).id,
    headline: `${label} around ${clock(peak.time)}.`,
    detail:
      span +
      (window ? ` The first clear stretch is from ${clock(window.start)}.` : " No clear stretch inside this outlook, so go earlier or later."),
    window,
    peak,
  };
}

/** "05:00" -> "5 AM", "13:00" -> "1 PM". Local clock of the forecast, not UTC. */
export function clock(iso) {
  const hh = Number(iso.slice(11, 13));
  const mm = iso.slice(14, 16);
  const suffix = hh < 12 ? "AM" : "PM";
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return mm === "00" ? `${hour12} ${suffix}` : `${hour12}:${mm} ${suffix}`;
}

/** Turn an Open-Meteo hourly payload into scored hours, starting at `fromIndex`. */
export function scoreForecast(payload, { fromIndex = 0, count = 18 } = {}) {
  const h = payload.hourly;
  const out = [];
  for (let i = fromIndex; i < h.time.length && out.length < count; i += 1) {
    out.push(
      scoreHour({
        time: h.time[i],
        temp: h.temperature_2m[i],
        dewPoint: h.dew_point_2m[i],
        precip: h.precipitation[i] ?? 0,
        wind: h.wind_speed_10m[i] ?? 0,
        cloud: h.cloud_cover[i] ?? 0,
        isDay: (h.is_day ? h.is_day[i] : 0) === 1,
      }),
    );
  }
  return out;
}

/** Index of the first forecast hour at or after `now` (ISO, same clock as the payload). */
export function firstIndexFrom(payload, nowIso) {
  const target = nowIso.slice(0, 13);
  const i = payload.hourly.time.findIndex((t) => t.slice(0, 13) >= target);
  return i < 0 ? 0 : i;
}
