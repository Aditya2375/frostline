import { scoreForecast, firstIndexFrom, verdict, clock, band } from "../core/risk.mjs";

// If the app is served next to a deployed Frostline API (the Lambda in
// lambda/api.mjs), point at it here or pass ?api=https://... on the URL.
// With no API the page reads the public forecast directly, which is what the
// hosted demo does.
const API = new URLSearchParams(location.search).get("api") || window.FROSTLINE_API || "";

const HOURLY = "temperature_2m,dew_point_2m,precipitation,wind_speed_10m,cloud_cover,is_day";

const el = (id) => document.getElementById(id);

const state = {
  place: null,
  hours: [],
  selected: 0,
  utcOffsetSeconds: 0,
  source: API ? "lambda" : "open-meteo",
};

const DEFAULT_PLACE = { name: "Delhi", admin1: "Delhi", lat: 28.6519, lon: 77.2315 };

/* ---------- data ---------- */

async function geocode(name) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("lookup failed");
  const data = await res.json();
  const hit = data.results && data.results[0];
  if (!hit) throw new Error(`no place called "${name}"`);
  return {
    name: hit.name,
    admin1: hit.admin1 || "",
    country: hit.country_code || "",
    lat: hit.latitude,
    lon: hit.longitude,
  };
}

async function fetchForecast(place) {
  if (API) {
    const url = `${API.replace(/\/$/, "")}/forecast?lat=${place.lat}&lon=${place.lon}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("forecast service unavailable");
    const data = await res.json();
    state.source = data.source || "lambda";
    state.utcOffsetSeconds = data.utc_offset_seconds ?? 0;
    const hours = data.hours.map((h) => ({ ...h, band: band(h.score).id }));
    return hours;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
    `&hourly=${HOURLY}&forecast_days=2&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("forecast unavailable");
  const data = await res.json();
  state.utcOffsetSeconds = data.utc_offset_seconds ?? 0;

  const nowLocal = new Date(Date.now() + state.utcOffsetSeconds * 1000).toISOString().slice(0, 16);
  const start = firstIndexFrom(data, nowLocal);
  return scoreForecast(data, { fromIndex: start, count: 18 });
}

/* ---------- render ---------- */

function localNow(iso) {
  const d = new Date(Date.now() + state.utcOffsetSeconds * 1000);
  const hh = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const suffix = hh < 12 ? "AM" : "PM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${mm} ${suffix}`;
}

function render() {
  const { place, hours, selected } = state;
  const v = verdict(hours);

  el("stamp").textContent = `${place.name} · as of ${localNow()} local`;
  el("where").textContent = `${place.name}${place.admin1 && place.admin1 !== place.name ? ", " + place.admin1 : ""} · ${Math.abs(place.lat).toFixed(2)}°${place.lat >= 0 ? "N" : "S"} ${Math.abs(place.lon).toFixed(2)}°${place.lon >= 0 ? "E" : "W"} · next ${hours.length} hours`;
  el("headline").textContent = v.headline;
  el("detail").textContent = v.detail;
  el("coords").textContent = `model ${hours[0] ? "frostline-1.0" : "—"} · ${state.source}`;
  el("source").textContent = state.source === "lambda" ? "source: frostline api · lambda + dynamodb" : "source: open-meteo forecast";

  const strip = el("strip");
  strip.innerHTML = "";
  hours.forEach((h, i) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cell";
    cell.setAttribute("role", "tab");
    cell.setAttribute("aria-selected", String(i === selected));
    cell.title = `${clock(h.time)} · hazard ${h.score}`;

    const hour = document.createElement("span");
    hour.className = "cell-hour";
    hour.textContent = clock(h.time).replace(" ", "").toLowerCase();

    const bar = document.createElement("span");
    bar.className = `cell-bar bar-${h.band}`;
    bar.style.height = `${Math.max(3, Math.round((h.score / 100) * 92))}px`;

    const temp = document.createElement("span");
    temp.className = "cell-temp";
    temp.textContent = `${Math.round(h.temp)}°`;

    cell.append(hour, bar, temp);
    cell.addEventListener("click", () => select(i));
    strip.append(cell);
  });

  renderHour(selected);
}

function renderHour(i) {
  const h = state.hours[i];
  if (!h) return;
  const b = band(h.score);
  el("hour-title").textContent = `${clock(h.time)} — ${b.label.toLowerCase()} (${h.score}/100)`;
  el("hour-reason").textContent = h.reason ? `${h.dominant === "ice" ? "Ice" : "Fog"}: ${h.reason}.` : "Nothing building at this hour.";

  el("n-temp").textContent = `${h.temp.toFixed(1)} °C`;
  el("n-dew").textContent = `${h.dewPoint.toFixed(1)} °C`;
  el("n-spread").textContent = `${h.spread.toFixed(1)} °C`;
  el("n-road").textContent = `${h.road.toFixed(1)} °C`;
  el("n-drop").textContent = `−${h.drop.toFixed(1)} °C`;
  el("n-wind").textContent = `${Math.round(h.wind)} km/h`;
  el("n-cloud").textContent = `${Math.round(h.cloud)} %`;
  el("n-rain").textContent = h.precip > 0 ? `${h.precip.toFixed(1)} mm` : "none";

  el("m-ice").style.width = `${h.ice}%`;
  el("m-fog").style.width = `${h.fog}%`;
  el("m-ice-val").textContent = String(h.ice);
  el("m-fog-val").textContent = String(h.fog);
  el("meter-note").textContent =
    h.road <= 0
      ? "The modelled surface is at or below freezing."
      : h.road <= 2
        ? "The modelled surface is close to freezing."
        : "The modelled surface stays above freezing.";
}

function select(i) {
  state.selected = Math.max(0, Math.min(state.hours.length - 1, i));
  [...el("strip").children].forEach((c, idx) => c.setAttribute("aria-selected", String(idx === state.selected)));
  renderHour(state.selected);
}

/* ---------- flow ---------- */

async function load(place, { remember = true } = {}) {
  document.body.classList.add("is-loading");
  el("headline").textContent = `Reading the forecast for ${place.name}.`;
  el("detail").textContent = "One moment.";
  el("detail").classList.remove("error");
  try {
    const hours = await fetchForecast(place);
    if (!hours.length) throw new Error("no hours came back");
    state.place = place;
    state.hours = hours;
    state.selected = 0;
    render();
    if (remember) localStorage.setItem("frostline.place", JSON.stringify(place));
  } catch (err) {
    el("headline").textContent = "That did not work.";
    el("detail").textContent = `${err.message}. Try another place.`;
    el("detail").classList.add("error");
  } finally {
    document.body.classList.remove("is-loading");
  }
}

function markChip(name) {
  [...el("chips").children].forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.place === name)));
}

el("search-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = el("place-input").value.trim();
  if (!name) return;
  try {
    const place = await geocode(name);
    markChip(place.name);
    await load(place);
  } catch (err) {
    el("headline").textContent = "That did not work.";
    el("detail").textContent = `${err.message}.`;
    el("detail").classList.add("error");
  }
});

el("chips").addEventListener("click", async (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  markChip(chip.dataset.place);
  el("place-input").value = chip.dataset.place;
  try {
    const place = await geocode(chip.dataset.place);
    await load(place);
  } catch (err) {
    el("detail").textContent = `${err.message}.`;
  }
});

el("here-btn").addEventListener("click", () => {
  if (!navigator.geolocation) {
    el("detail").textContent = "This browser will not share a location.";
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => load({ name: "your location", admin1: "", lat: pos.coords.latitude, lon: pos.coords.longitude }, { remember: false }),
    () => {
      el("detail").textContent = "Location was not shared. Search for a place instead.";
    },
    { timeout: 8000 },
  );
});

document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") { select(state.selected + 1); e.preventDefault(); }
  if (e.key === "ArrowLeft") { select(state.selected - 1); e.preventDefault(); }
});

/* ---------- boot ---------- */

(function boot() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem("frostline.place") || "null");
  } catch { /* ignore */ }
  const place = saved || DEFAULT_PLACE;
  markChip(place.name);
  el("place-input").value = saved ? place.name : "";
  load(place, { remember: false });
})();
