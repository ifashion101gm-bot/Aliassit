# Dashboard and exchange connectivity check

## Current implementation

This repository now includes a runnable exchange-status dashboard plus a reusable connection/sync service for Binance and MEXC. The dashboard is intentionally lightweight and uses only Python standard-library server code with static HTML, CSS, and JavaScript.

## What the dashboard checks

The dashboard and CLI verify public REST reachability for the Binance and MEXC spot APIs that a trading dashboard commonly depends on:

- `GET https://api.binance.com/api/v3/ping`
- `GET https://api.binance.com/api/v3/time`
- `GET https://api.binance.com/api/v3/exchangeInfo?symbol=BTCUSDT`
- `GET https://api.mexc.com/api/v3/ping`
- `GET https://api.mexc.com/api/v3/time`
- `GET https://api.mexc.com/api/v3/exchangeInfo?symbol=BTCUSDT`

The connection condition is derived per exchange:

- `connected`: all required public endpoints return valid responses within warning thresholds.
- `degraded`: at least one endpoint is reachable but another endpoint fails, responds slowly, or has a validation problem.
- `offline`: all checked endpoints for that exchange fail.

The sync condition is derived per exchange:

- `synced`: the exchange is connected, the tracked symbol is present in market metadata, and server clock skew is within 5 seconds.
- `out_of_sync`: the exchange is reachable but clock or symbol checks are not healthy.
- `unknown`: the exchange is offline, so sync cannot be determined.

The overall dashboard condition is `synced` only when all selected exchanges are connected and synced for the tracked symbol.

## Run the dashboard

```bash
python3 -m dashboard.server --host 127.0.0.1 --port 8080
```

Open <http://127.0.0.1:8080> and use the refresh button to re-check Binance and MEXC. The browser calls:

```text
GET /api/exchanges/health?symbol=BTCUSDT
```

## Run the CLI check

```bash
python3 scripts/exchange_health_check.py
```

Useful variants:

```bash
python3 scripts/exchange_health_check.py --exchange binance
python3 scripts/exchange_health_check.py --exchange mexc
python3 scripts/exchange_health_check.py --symbol ETHUSDT
python3 scripts/exchange_health_check.py --json
python3 scripts/exchange_health_check.py --list-endpoints
```

## Troubleshooting

If all exchange checks fail from CI or a hosted environment but pass locally, verify network egress rules, proxy configuration, regional exchange restrictions, and DNS resolution before changing dashboard code. The checks are public-only and do not read private API credentials.

When private account or order endpoints are introduced later, route those calls through a server-side proxy, never expose API keys in browser JavaScript, and keep polling/retry behavior within exchange rate limits.
