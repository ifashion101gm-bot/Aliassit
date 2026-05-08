const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});

const percentFormatter = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 1,
});

export const dashboardState = {
  portfolio: {
    equity: 125430,
    previousEquity: 123980,
    cash: 32150,
    dailyPnl: 1450,
    closedTrades: 30,
    winningTrades: 19,
  },
  limits: {
    riskPerTrade: 0.01,
    maxPortfolioRisk: 0.06,
    maxSectorExposure: 0.28,
    dailyLossStop: 0.025,
  },
  positions: [
    { symbol: 'AAPL', sector: 'Technology', marketValue: 18420, stopRisk: 620 },
    { symbol: 'MSFT', sector: 'Technology', marketValue: 22180, stopRisk: 710 },
    { symbol: 'JPM', sector: 'Financials', marketValue: 10440, stopRisk: 360 },
    { symbol: 'XLE', sector: 'Energy', marketValue: 8820, stopRisk: 280 },
  ],
  watchlist: [
    { symbol: 'NVDA', price: 918.35, trend: 0.82, momentum: 0.91, volatility: 0.34 },
    { symbol: 'AAPL', price: 186.3, trend: 0.64, momentum: 0.58, volatility: 0.22 },
    { symbol: 'MSFT', price: 424.1, trend: 0.71, momentum: 0.68, volatility: 0.24 },
    { symbol: 'JPM', price: 198.76, trend: 0.48, momentum: 0.43, volatility: 0.2 },
    { symbol: 'XLE', price: 94.2, trend: 0.35, momentum: 0.31, volatility: 0.28 },
  ],
};

export function formatCurrency(value) {
  return currencyFormatter.format(value);
}

export function formatPercent(value) {
  return percentFormatter.format(value);
}

export function calculatePortfolioMetrics(state = dashboardState) {
  const { portfolio, positions, limits } = state;
  const openRisk = positions.reduce((sum, position) => sum + position.stopRisk, 0);
  const portfolioChange = (portfolio.equity - portfolio.previousEquity) / portfolio.previousEquity;
  const winRate = portfolio.winningTrades / portfolio.closedTrades;
  const cashBuffer = portfolio.cash / portfolio.equity;
  const riskUtilization = openRisk / (portfolio.equity * limits.maxPortfolioRisk);
  const healthScore = Math.max(
    0,
    Math.round(100 - riskUtilization * 32 + Math.min(portfolioChange, 0.04) * 250 + cashBuffer * 18),
  );

  return {
    openRisk,
    portfolioChange,
    winRate,
    cashBuffer,
    healthScore: Math.min(100, healthScore),
  };
}

export function scoreWatchlist(watchlist = dashboardState.watchlist) {
  return watchlist
    .map((item) => {
      const signalScore = item.trend * 0.45 + item.momentum * 0.4 + (1 - item.volatility) * 0.15;
      return {
        ...item,
        signalScore,
        action: signalScore >= 0.72 ? 'Breakout watch' : signalScore >= 0.55 ? 'Pullback setup' : 'Wait',
      };
    })
    .sort((a, b) => b.signalScore - a.signalScore);
}

export function summarizeSectorExposure(state = dashboardState) {
  const sectorTotals = state.positions.reduce((totals, position) => {
    totals[position.sector] = (totals[position.sector] ?? 0) + position.marketValue;
    return totals;
  }, {});

  return Object.entries(sectorTotals)
    .map(([sector, marketValue]) => ({
      sector,
      marketValue,
      exposure: marketValue / state.portfolio.equity,
    }))
    .sort((a, b) => b.exposure - a.exposure);
}

export function buildRiskAlerts(state = dashboardState) {
  const metrics = calculatePortfolioMetrics(state);
  const sectorExposure = summarizeSectorExposure(state);
  const alerts = [];

  if (metrics.openRisk > state.portfolio.equity * state.limits.maxPortfolioRisk) {
    alerts.push({ level: 'danger', message: 'Open risk exceeds the configured portfolio limit.' });
  }

  const largestSector = sectorExposure[0];
  if (largestSector && largestSector.exposure > state.limits.maxSectorExposure) {
    alerts.push({
      level: 'warning',
      message: `${largestSector.sector} exposure is above the ${formatPercent(state.limits.maxSectorExposure)} limit.`,
    });
  }

  if (state.portfolio.dailyPnl < state.portfolio.equity * -state.limits.dailyLossStop) {
    alerts.push({ level: 'danger', message: 'Daily loss stop has been reached; pause new entries.' });
  }

  if (alerts.length === 0) {
    alerts.push({ level: 'success', message: 'Risk checks are inside configured guardrails.' });
  }

  return alerts;
}

export function optimizeOrder({ equity, entry, stop, riskPercent }) {
  const numericEntry = Number(entry);
  const numericStop = Number(stop);
  const numericEquity = Number(equity);
  const numericRiskPercent = Number(riskPercent);

  if ([numericEntry, numericStop, numericEquity, numericRiskPercent].some((value) => !Number.isFinite(value))) {
    throw new Error('Order inputs must be valid numbers.');
  }

  if (numericEntry <= 0 || numericStop <= 0 || numericEquity <= 0 || numericRiskPercent <= 0) {
    throw new Error('Order inputs must be greater than zero.');
  }

  const perShareRisk = Math.abs(numericEntry - numericStop);
  if (perShareRisk === 0) {
    throw new Error('Entry and stop prices must be different.');
  }

  const riskBudget = numericEquity * (numericRiskPercent / 100);
  const shares = Math.floor(riskBudget / perShareRisk);
  const notional = shares * numericEntry;
  const portfolioWeight = notional / numericEquity;

  return {
    shares,
    perShareRisk,
    riskBudget,
    notional,
    portfolioWeight,
    side: numericEntry > numericStop ? 'Long' : 'Short',
  };
}
