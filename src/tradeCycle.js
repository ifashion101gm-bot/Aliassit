import {
  buildRiskAlerts,
  calculatePortfolioMetrics,
  optimizeOrder,
  scoreWatchlist,
  summarizeSectorExposure,
} from './tradeSystem.js';

export const TRADE_CYCLE_STAGES = [
  {
    id: 'scan',
    label: 'Scan market',
    description: 'Rank symbols by trend, momentum, and volatility quality.',
  },
  {
    id: 'validate-risk',
    label: 'Validate risk',
    description: 'Check portfolio risk, sector concentration, and loss limits.',
  },
  {
    id: 'size-order',
    label: 'Size order',
    description: 'Convert risk budget and stop distance into a position size.',
  },
  {
    id: 'route-order',
    label: 'Route order',
    description: 'Prepare the next eligible order without interrupting the cycle.',
  },
  {
    id: 'monitor',
    label: 'Monitor trade',
    description: 'Refresh portfolio health and keep the cycle moving.',
  },
];

function createCycleEvent({ stage, sequence, status = 'ok', summary, details = {}, clock }) {
  return {
    stageId: stage.id,
    stageLabel: stage.label,
    status,
    summary,
    details,
    sequence,
    occurredAt: clock().toISOString(),
  };
}

export function evaluateCycleStage(stage, context) {
  const { state, orderDraft } = context;

  switch (stage.id) {
    case 'scan': {
      const ranked = scoreWatchlist(state.watchlist);
      const leader = ranked[0];
      return {
        summary: `${leader.symbol} leads with a ${Math.round(leader.signalScore * 100)} signal score.`,
        details: { leader, rankedSymbols: ranked.map((item) => item.symbol) },
      };
    }

    case 'validate-risk': {
      const alerts = buildRiskAlerts(state);
      const blockingAlerts = alerts.filter((alert) => alert.level === 'danger');
      return {
        status: blockingAlerts.length > 0 ? 'blocked' : 'ok',
        summary:
          blockingAlerts.length > 0
            ? 'Cycle found blocking risk alerts but remains active.'
            : `${alerts.length} guardrail check${alerts.length === 1 ? '' : 's'} completed.`,
        details: { alerts },
      };
    }

    case 'size-order': {
      const result = optimizeOrder({
        equity: state.portfolio.equity,
        entry: orderDraft.entry,
        stop: orderDraft.stop,
        riskPercent: orderDraft.riskPercent,
      });
      return {
        summary: `${result.shares.toLocaleString()} ${orderDraft.symbol} shares sized at ${orderDraft.riskPercent}% risk.`,
        details: { order: { ...orderDraft, ...result } },
      };
    }

    case 'route-order': {
      const riskAlerts = buildRiskAlerts(state);
      const isBlocked = riskAlerts.some((alert) => alert.level === 'danger');
      return {
        status: isBlocked ? 'blocked' : 'ok',
        summary: isBlocked
          ? 'Order routing held by risk controls; cycle continues to monitor.'
          : `${orderDraft.symbol} order package is ready for broker review.`,
        details: { route: isBlocked ? 'held' : 'ready', symbol: orderDraft.symbol },
      };
    }

    case 'monitor': {
      const metrics = calculatePortfolioMetrics(state);
      const largestSector = summarizeSectorExposure(state)[0];
      return {
        summary: `Health ${metrics.healthScore}/100 with ${largestSector?.sector ?? 'no'} leading exposure.`,
        details: { metrics, largestSector },
      };
    }

    default:
      throw new Error(`Unknown trade cycle stage: ${stage.id}`);
  }
}

export function createTradeCycle({
  state,
  orderDraft,
  intervalMs = 5000,
  historyLimit = 12,
  clock = () => new Date(),
  stages = TRADE_CYCLE_STAGES,
}) {
  let currentIndex = 0;
  let sequence = 0;
  let timerId;
  let running = false;
  const subscribers = new Set();
  const history = [];
  const cycleContext = {
    state,
    orderDraft: {
      symbol: 'AAPL',
      entry: 186.3,
      stop: 181.5,
      riskPercent: 1,
      ...orderDraft,
    },
  };

  function snapshot() {
    return {
      running,
      currentStage: stages[currentIndex],
      nextStage: stages[(currentIndex + 1) % stages.length],
      sequence,
      intervalMs,
      history: [...history],
      context: {
        state: cycleContext.state,
        orderDraft: { ...cycleContext.orderDraft },
      },
    };
  }

  function notify() {
    const currentSnapshot = snapshot();
    subscribers.forEach((subscriber) => subscriber(currentSnapshot));
    return currentSnapshot;
  }

  function record(event) {
    history.unshift(event);
    if (history.length > historyLimit) {
      history.length = historyLimit;
    }
    return event;
  }

  function step() {
    const stage = stages[currentIndex];
    sequence += 1;

    try {
      const result = evaluateCycleStage(stage, cycleContext);
      record(
        createCycleEvent({
          stage,
          sequence,
          status: result.status ?? 'ok',
          summary: result.summary,
          details: result.details,
          clock,
        }),
      );
    } catch (error) {
      record(
        createCycleEvent({
          stage,
          sequence,
          status: 'error',
          summary: `${stage.label} reported ${error.message}; cycle continues.`,
          details: { error: error.message },
          clock,
        }),
      );
    }

    currentIndex = (currentIndex + 1) % stages.length;
    return notify();
  }

  function start() {
    if (running) {
      return snapshot();
    }

    running = true;
    step();
    timerId = setInterval(step, intervalMs);
    if (typeof timerId.unref === 'function') {
      timerId.unref();
    }
    return snapshot();
  }

  function updateOrderDraft(nextDraft) {
    cycleContext.orderDraft = { ...cycleContext.orderDraft, ...nextDraft };
    return notify();
  }

  function updateState(nextState) {
    cycleContext.state = nextState;
    return notify();
  }

  function subscribe(subscriber) {
    subscribers.add(subscriber);
    subscriber(snapshot());
    return () => subscribers.delete(subscriber);
  }

  return {
    start,
    step,
    snapshot,
    subscribe,
    updateOrderDraft,
    updateState,
  };
}
