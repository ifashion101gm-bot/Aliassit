# Aliassit Trade System Dashboard

A lightweight, dependency-free trade operations dashboard for monitoring portfolio health, ranking watchlist setups, and optimizing order size before execution.

## Features

- Portfolio summary cards for equity, open risk, win rate, and cash buffer.
- Watchlist ranking that blends trend, momentum, and volatility into a trade signal score.
- Risk guardrail alerts for portfolio risk, sector concentration, and daily loss stops.
- Order optimizer that sizes positions from account equity, entry price, stop price, and risk percentage.
- Separate continuous trade-cycle module for scan, risk validation, order sizing, routing, and monitoring stages.
- Responsive static UI that can run from any local static file server.

## Trade cycle module

The trade cycle lives in `src/tradeCycle.js` so it can be tested and handled separately from the dashboard rendering layer. It advances through each stage, records errors as events, and keeps moving to the next stage instead of stopping the workflow.

## Run locally

```bash
python3 -m http.server 4173
```

Open <http://127.0.0.1:4173> in a browser.

## Validate

```bash
npm test
npm run lint
```

> This project is for analytics and planning only. Verify market data, brokerage constraints, and suitability before placing real trades.
