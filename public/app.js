const REFRESH_MS = 30000;
const els = {
  name: document.getElementById("station-name"),
  clock: document.getElementById("clock"),
  board: document.getElementById("board"),
  status: document.getElementById("status"),
  form: document.getElementById("picker"),
  input: document.getElementById("station-input"),
  list: document.getElementById("stations"),
};

let stations = [];
let current = null;
let timer = null;

const fmtTime = (iso) => {
  const d = new Date(String(iso).replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
};

function tick() {
  els.clock.textContent = new Date().toLocaleTimeString("nl-NL", {
    hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam",
  });
}

function setStatus(text, isError = false) {
  els.status.textContent = text;
  els.status.className = "status" + (isError ? " error" : "");
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function stationName(code) {
  return stations.find((s) => s.code === code)?.name || code;
}

const ICONS = {
  WIFI: ["Wifi", "M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3c-1.65-1.66-4.34-1.66-6 0zm-4-4l2 2c2.76-2.76 7.24-2.76 10 0l2-2C15.14 9.14 8.87 9.14 5 13z"],
  STROOM: ["Stopcontacten", "M16.01 7L16 3h-2v4h-4V3H8v4h-.01C7 6.99 6 7.99 6 8.99v5.49L9.5 18v3h5v-3l3.5-3.51v-5.5c0-1-1-2-1.99-1.99z"],
  FIETS: ["Fietsplekken", "M15.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM5 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5zm0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5zm5.8-10l2.4-2.4.8.8c1.3 1.3 3 2.1 5.1 2.1V9c-1.5 0-2.7-.6-3.6-1.5l-1.9-1.9c-.5-.4-1-.6-1.6-.6s-1.1.2-1.4.6L7.8 8.4c-.4.4-.6.9-.6 1.4 0 .6.2 1.1.6 1.4L11 14v5h2v-6.2l-2.2-2.3zM19 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5zm0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5z"],
  TOEGANKELIJK: ["Toegankelijk", "M12 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 13v-2c-1.54.02-3.09-.75-4.07-1.83l-1.29-1.43c-.17-.19-.38-.34-.61-.45-.01 0-.01-.01-.02-.01H13c-.35-.2-.75-.3-1.19-.26C10.76 9.11 10 10.04 10 11.09V17c0 1.1.9 2 2 2h5v5h2v-5.5c0-1.1-.9-2-2-2h-3v-3.45c1.29 1.07 3.25 1.94 5 1.95zm-6.17 5c-.41 1.16-1.52 2-2.83 2-1.66 0-3-1.34-3-3 0-1.31.84-2.41 2-2.83V12.1c-2.28.46-4 2.48-4 4.9 0 2.76 2.24 5 5 5 2.42 0 4.44-1.72 4.9-4h-2.07z"],
};
const TEXT_ICONS = { TOILET: ["Toilet", "WC"], STILTE: ["Stiltecoupé", "Stil"] };
const SVG_NS = "http://www.w3.org/2000/svg";

function facilityIcon(key) {
  if (ICONS[key]) {
    const [title, d] = ICONS[key];
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "fac");
    const t = document.createElementNS(SVG_NS, "title");
    t.textContent = title;
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.append(t, p);
    return svg;
  }
  const [title, text] = TEXT_ICONS[key] || [key, key.charAt(0) + key.slice(1).toLowerCase()];
  const span = el("span", "fac fac-text", text);
  span.title = title;
  return span;
}

function details(c) {
  const box = el("div", "details");
  const strip = el("span", "strip");
  for (const u of c.units) {
    if (!u.image) continue;
    const img = el("img");
    img.src = u.image;
    img.alt = u.type;
    img.title = u.type;
    img.loading = "lazy";
    if (u.width && u.height) img.style.aspectRatio = `${u.width} / ${u.height}`;
    strip.append(img);
  }
  if (strip.childNodes.length) box.append(strip);

  const types = [...new Set(c.units.map((u) => u.type).filter(Boolean))].join(" + ");
  const n = c.units.length;
  const facts = [types, `${n} treinstel${n === 1 ? "" : "len"}`, `${c.carriages} bakken`];
  if (c.meters) facts.push(`${c.meters} m`);
  box.append(el("span", "facts", facts.join(" · ")));

  const seats = [];
  if (c.seats1) seats.push(`1e klas ${c.seats1}`);
  if (c.seats2) seats.push(`2e klas ${c.seats2}`);
  if (c.bikes) seats.push(`${c.bikes} fietsen`);
  if (seats.length) box.append(el("span", "facts", "Zitplaatsen: " + seats.join(" · ")));

  if (c.facilities.length) {
    const facs = el("span", "facs");
    for (const f of c.facilities) facs.append(facilityIcon(f));
    box.append(facs);
  }
  if (c.shortened) box.append(el("span", "badge", "Kortere trein"));
  return box;
}

function render(departures) {
  els.board.replaceChildren();
  if (!departures.length) {
    setStatus("Geen vertrekkende treinen gevonden.");
    return;
  }
  setStatus("");
  for (const d of departures) {
    const li = el("li", "row" + (d.cancelled ? " cancelled" : ""));

    const time = el("span", "time");
    time.append(el("span", "clock-time", fmtTime(d.time)));
    if (d.delay > 0 && !d.cancelled) time.append(el("span", "delay", `+${d.delay}`));

    const dest = el("span", "dest");
    dest.append(el("span", "dest-name", d.destination));
    if (d.via.length) dest.append(el("span", "via", "via " + d.via.join(", ")));
    if (d.cancelled) dest.append(el("span", "badge", "Rijdt niet"));
    if (d.trackChanged && !d.cancelled) dest.append(el("span", "msg", "Let op, gewijzigd vertrekspoor"));
    for (const m of d.messages) dest.append(el("span", "msg", m));

    const track = el("span", "track" + (d.trackChanged ? " changed" : ""), d.track || "–");
    if (d.trackChanged) track.title = "Gewijzigd spoor";

    const train = el("span", "train", d.type || d.typeShort);
    const sub = [d.line, d.number, d.operator].filter(Boolean).join(" · ");
    if (sub) train.append(el("small", null, sub));

    li.append(time, dest, track, train);
    if (d.composition) li.append(details(d.composition));
    els.board.append(li);
  }
}

async function load() {
  if (!current) return;
  try {
    const res = await fetch(`/api/departures?station=${encodeURIComponent(current)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Er ging iets mis.");
    render(data.departures);
  } catch (err) {
    setStatus(err.message, true);
  }
}

function show(code) {
  current = code.toUpperCase();
  localStorage.setItem("station", current);
  const url = new URL(location.href);
  url.searchParams.set("station", current);
  history.replaceState(null, "", url);
  els.name.textContent = stationName(current);
  document.title = `Vertrek ${stationName(current)} · trein.k01.nl`;
  els.board.replaceChildren();
  setStatus("Laden…");
  clearInterval(timer);
  load();
  timer = setInterval(load, REFRESH_MS);
}

function findStation(text) {
  const q = text.trim().toLowerCase();
  if (!q) return null;
  return (
    stations.find((s) => s.name.toLowerCase() === q || s.code.toLowerCase() === q) ||
    stations.find((s) => s.synonyms.some((x) => x.toLowerCase() === q)) ||
    stations.find((s) => s.name.toLowerCase().startsWith(q)) ||
    stations.find((s) => s.name.toLowerCase().includes(q))
  );
}

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const s = findStation(els.input.value);
  if (!s) {
    setStatus(`Station "${els.input.value}" niet gevonden.`, true);
    return;
  }
  els.input.value = "";
  els.input.blur();
  show(s.code);
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) load();
});

async function init() {
  tick();
  setInterval(tick, 1000);
  const [config, list] = await Promise.all([
    fetch("/api/config").then((r) => r.json()).catch(() => ({})),
    fetch("/api/stations").then((r) => (r.ok ? r.json() : [])).catch(() => []),
  ]);
  stations = list;
  for (const s of stations) {
    const opt = document.createElement("option");
    opt.value = s.name;
    els.list.append(opt);
  }
  const fromUrl = new URLSearchParams(location.search).get("station");
  show(fromUrl || localStorage.getItem("station") || config.defaultStation || "UT");
}

init();
