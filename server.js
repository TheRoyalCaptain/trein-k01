const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 3000;
const NS_API_KEY = process.env.NS_API_KEY || "";
const DEFAULT_STATION = (process.env.DEFAULT_STATION || "UT").toUpperCase();
const NS_BASE = "https://gateway.apiportal.ns.nl/reisinformatie-api/api";
const VT_BASE = "https://gateway.apiportal.ns.nl/virtual-train-api/api/v1";
const DETAIL_LIMIT = 15;
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

const cache = new Map();

async function nsGet(pathAndQuery, ttlMs, base = NS_BASE) {
  const key = base + pathAndQuery;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.data;
  const res = await fetch(key, {
    headers: { "Ocp-Apim-Subscription-Key": NS_API_KEY },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const err = new Error(`NS API answered ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  cache.set(key, { data, expires: Date.now() + ttlMs });
  return data;
}

async function getStations() {
  const data = await nsGet("/v2/stations", 24 * 60 * 60 * 1000);
  return (data.payload || [])
    .filter((s) => s.land === "NL")
    .map((s) => ({
      code: s.code,
      name: s.namen?.lang || s.code,
      synonyms: s.synoniemen || [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "nl"));
}

function mapDeparture(d) {
  const planned = d.plannedDateTime;
  const actual = d.actualDateTime || planned;
  const delayMin = Math.max(0, Math.round((Date.parse(fixTz(actual)) - Date.parse(fixTz(planned))) / 60000));
  return {
    time: planned,
    delay: Number.isFinite(delayMin) ? delayMin : 0,
    destination: d.direction,
    track: d.actualTrack || d.plannedTrack || "",
    trackChanged: Boolean(d.actualTrack && d.plannedTrack && d.actualTrack !== d.plannedTrack),
    type: d.product?.longCategoryName || d.trainCategory || "",
    typeShort: d.product?.shortCategoryName || d.trainCategory || "",
    operator: d.product?.operatorName || "",
    number: d.product?.number || d.name || "",
    line: d.product?.lineNumber || "",
    cancelled: Boolean(d.cancelled),
    via: (d.routeStations || []).map((s) => s.mediumName).filter(Boolean),
    messages: (d.messages || []).map((m) => m.message).filter(Boolean),
  };
}

async function getComposition(number, station) {
  if (!/^\d+$/.test(number)) return null;
  try {
    const t = await nsGet(`/trein/${number}?stationscode=${station}&features=zitplaats`, 2 * 60 * 1000, VT_BASE);
    const units = (t.materieeldelen || []).map((m) => ({
      type: m.type || "",
      image: /^https:\/\/[\w.-]+\.ns-mlab\.nl\//.test(m.afbeelding || "") ? m.afbeelding : "",
      width: m.breedte || 0,
      height: m.hoogte || 0,
      carriages: (m.bakken || []).length,
      seats1: (m.zitplaatsen?.zitplaatsEersteKlas || 0) + (m.zitplaatsen?.klapstoelEersteKlas || 0),
      seats2: (m.zitplaatsen?.zitplaatsTweedeKlas || 0) + (m.zitplaatsen?.klapstoelTweedeKlas || 0),
      bikes: m.zitplaatsen?.fietsplekken || 0,
      facilities: m.faciliteiten || [],
    }));
    if (!units.length) return null;
    const sum = (k) => units.reduce((n, u) => n + u[k], 0);
    return {
      units,
      carriages: t.lengte || sum("carriages"),
      meters: t.lengteInMeters || 0,
      seats1: sum("seats1"),
      seats2: sum("seats2"),
      bikes: sum("bikes"),
      facilities: [...new Set(units.flatMap((u) => u.facilities))],
      shortened: Boolean(t.ingekort),
    };
  } catch {
    return null;
  }
}

function fixTz(s) {
  return typeof s === "string" ? s.replace(/([+-]\d{2})(\d{2})$/, "$1:$2") : s;
}

function sendJson(res, status, body, maxAge = 0) {
  res.writeHead(status, {
    "Content-Type": MIME[".json"],
    "Cache-Control": maxAge ? `public, max-age=${maxAge}` : "no-store",
  });
  res.end(JSON.stringify(body));
}

function serveStatic(req, res, pathname) {
  const rel = pathname === "/" ? "/index.html" : pathname;
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Niet gevonden");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "public, max-age=300",
    });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname === "/api/config") {
      return sendJson(res, 200, { defaultStation: DEFAULT_STATION });
    }
    if (url.pathname.startsWith("/api/") && !NS_API_KEY) {
      return sendJson(res, 503, { error: "NS_API_KEY is niet ingesteld op de server." });
    }
    if (url.pathname === "/api/stations") {
      return sendJson(res, 200, await getStations(), 3600);
    }
    if (url.pathname === "/api/departures") {
      const station = (url.searchParams.get("station") || DEFAULT_STATION).toUpperCase();
      if (!/^[A-Z0-9]{1,8}$/.test(station)) {
        return sendJson(res, 400, { error: "Ongeldige stationscode." });
      }
      const data = await nsGet(`/v2/departures?station=${station}&maxJourneys=30`, 30000);
      const departures = (data.payload?.departures || []).map(mapDeparture);
      await Promise.all(
        departures.slice(0, DETAIL_LIMIT).map(async (d) => {
          d.composition = d.cancelled ? null : await getComposition(d.number, station);
        }),
      );
      return sendJson(res, 200, { station, updated: new Date().toISOString(), departures });
    }
    if (url.pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "Onbekend endpoint." });
    }
    serveStatic(req, res, url.pathname);
  } catch (err) {
    console.error(err);
    sendJson(res, err.status === 400 || err.status === 404 ? 404 : 502, {
      error: "Kon geen gegevens ophalen bij NS. Probeer het zo opnieuw.",
    });
  }
});

server.listen(PORT, () => console.log(`trein-k01 listening on :${PORT}`));
