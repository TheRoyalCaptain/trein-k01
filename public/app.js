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
    if (d.operator) train.append(el("small", null, d.operator));

    li.append(time, dest, track, train);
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
