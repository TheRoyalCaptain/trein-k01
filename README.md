# trein-k01

Live NS departure board for [trein.k01.nl](https://trein.k01.nl).

A dependency-free Node.js server that proxies the NS Reisinformatie API (so the
API key stays on the server) and serves a departure-board page with live
delays, track changes, cancellations and train composition (Virtual Train API:
units, carriages, length, seats and facilities). It refreshes every 30 seconds and
remembers the chosen station. Link to a station with `?station=ASD`.

## Run

```bash
NS_API_KEY=... PORT=3000 npm start
```

| Variable | Default | |
|---|---|---|
| `NS_API_KEY` | – | Subscription key from [apiportal.ns.nl](https://apiportal.ns.nl) (Ns-App product) |
| `PORT` | `3000` | Port to listen on |
| `DEFAULT_STATION` | `UT` | NS station code shown when none is chosen |

## Deploy

Hosted on OpenPlex as a Node.js website (start command `npm start`), deployed
from the `main` branch through the website's Git tab. `NS_API_KEY` and
`DEFAULT_STATION` are set as the website's environment variables.
