import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildRiskAlerts,
  calculatePortfolioMetrics,
  dashboardState,
  optimizeOrder,
  scoreWatchlist,
  summarizeSectorExposure,
} from '../src/tradeSystem.js';

test('calculates portfolio metrics from current state', () => {
  const metrics = calculatePortfolioMetrics(dashboardState);

  assert.equal(metrics.openRisk, 1970);
  assert.equal(Number(metrics.winRate.toFixed(4)), 0.6333);
  assert.ok(metrics.cashBuffer > 0.25);
  assert.ok(metrics.healthScore >= 90);
});

test('scores watchlist from strongest to weakest trade signal', () => {
  const scored = scoreWatchlist(dashboardState.watchlist);

  assert.equal(scored[0].symbol, 'NVDA');
  assert.equal(scored.at(-1).action, 'Wait');
  assert.ok(scored[0].signalScore > scored[1].signalScore);
});

test('summarizes sector exposure as a share of portfolio equity', () => {
  const exposure = summarizeSectorExposure(dashboardState);

  assert.equal(exposure[0].sector, 'Technology');
  assert.equal(Number(exposure[0].exposure.toFixed(4)), 0.3237);
});

test('builds guardrail alerts when sector exposure is too high', () => {
  const alerts = buildRiskAlerts(dashboardState);

  assert.equal(alerts[0].level, 'warning');
  assert.match(alerts[0].message, /Technology exposure/);
});

test('optimizes order size using risk budget and stop distance', () => {
  const result = optimizeOrder({ equity: 125430, entry: 186.3, stop: 181.5, riskPercent: 1 });

  assert.equal(result.side, 'Long');
  assert.equal(result.shares, 261);
  assert.equal(Number(result.riskBudget.toFixed(2)), 1254.3);
  assert.equal(Number(result.portfolioWeight.toFixed(4)), 0.3877);
});

test('rejects invalid order inputs', () => {
  assert.throws(
    () => optimizeOrder({ equity: 125430, entry: 186.3, stop: 186.3, riskPercent: 1 }),
    /different/,
  );
});
