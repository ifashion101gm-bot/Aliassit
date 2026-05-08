import test from 'node:test';
import assert from 'node:assert/strict';

import { createTradeCycle, evaluateCycleStage, TRADE_CYCLE_STAGES } from '../src/tradeCycle.js';
import { dashboardState } from '../src/tradeSystem.js';

const fixedClock = () => new Date('2026-05-08T09:00:00.000Z');

test('evaluates each trade cycle stage independently', () => {
  const context = {
    state: dashboardState,
    orderDraft: { symbol: 'AAPL', entry: 186.3, stop: 181.5, riskPercent: 1 },
  };

  const results = TRADE_CYCLE_STAGES.map((stage) => evaluateCycleStage(stage, context));

  assert.equal(results.length, 5);
  assert.match(results[0].summary, /NVDA leads/);
  assert.match(results[2].summary, /AAPL shares sized/);
  assert.equal(results[3].details.route, 'ready');
});

test('runs the trade cycle continuously across stages without exposing a stop control', () => {
  const cycle = createTradeCycle({ state: dashboardState, clock: fixedClock });

  assert.equal(typeof cycle.stop, 'undefined');
  assert.equal(cycle.snapshot().running, false);

  cycle.step();
  cycle.step();
  cycle.step();

  const snapshot = cycle.snapshot();
  assert.equal(snapshot.sequence, 3);
  assert.equal(snapshot.history.length, 3);
  assert.deepEqual(
    snapshot.history.map((event) => event.stageId),
    ['size-order', 'validate-risk', 'scan'],
  );
  assert.equal(snapshot.currentStage.id, 'route-order');
});

test('records stage errors and advances instead of stopping the cycle', () => {
  const cycle = createTradeCycle({
    state: dashboardState,
    orderDraft: { symbol: 'AAPL', entry: 186.3, stop: 186.3, riskPercent: 1 },
    clock: fixedClock,
  });

  cycle.start();
  cycle.step();
  cycle.step();

  const snapshot = cycle.snapshot();
  assert.equal(snapshot.running, true);
  assert.equal(snapshot.currentStage.id, 'route-order');
  assert.equal(snapshot.history[0].stageId, 'size-order');
  assert.equal(snapshot.history[0].status, 'error');
  assert.match(snapshot.history[0].summary, /cycle continues/);
});

test('updates order draft separately from dashboard state', () => {
  const cycle = createTradeCycle({ state: dashboardState, clock: fixedClock });

  cycle.updateOrderDraft({ symbol: 'MSFT', entry: 424.1, stop: 418, riskPercent: 0.5 });
  cycle.step();
  cycle.step();
  cycle.step();

  assert.equal(cycle.snapshot().history[0].details.order.symbol, 'MSFT');
  assert.equal(cycle.snapshot().context.orderDraft.riskPercent, 0.5);
});
