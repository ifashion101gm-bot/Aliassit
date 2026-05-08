import {
  buildRiskAlerts,
  calculatePortfolioMetrics,
  dashboardState,
  formatCurrency,
  formatPercent,
  optimizeOrder,
  scoreWatchlist,
  summarizeSectorExposure,
} from './tradeSystem.js';
import { createTradeCycle } from './tradeCycle.js';

const state = dashboardState;
const tradeCycle = createTradeCycle({ state, intervalMs: 4500 });

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

function renderMetrics() {
  const metrics = calculatePortfolioMetrics(state);
  setText('portfolioValue', formatCurrency(state.portfolio.equity));
  setText('portfolioChange', `${formatPercent(metrics.portfolioChange)} today`);
  setText('openRisk', formatCurrency(metrics.openRisk));
  setText('winRate', formatPercent(metrics.winRate));
  setText('cashBuffer', formatPercent(metrics.cashBuffer));
  setText('healthScore', `${metrics.healthScore}/100`);
}

function renderWatchlist() {
  const rows = scoreWatchlist(state.watchlist)
    .map(
      (item) => `
        <tr>
          <td><strong>${item.symbol}</strong></td>
          <td>${formatCurrency(item.price)}</td>
          <td>${formatPercent(item.trend)}</td>
          <td><span class="signal">${Math.round(item.signalScore * 100)}</span></td>
          <td>${item.action}</td>
        </tr>
      `,
    )
    .join('');

  document.getElementById('watchlistRows').innerHTML = rows;
}

function renderRisk() {
  const alerts = buildRiskAlerts(state)
    .map((alert) => `<div class="alert ${alert.level}">${alert.message}</div>`)
    .join('');
  const largestSector = summarizeSectorExposure(state)[0];

  document.getElementById('riskAlerts').innerHTML = alerts;
  setText('riskPerTrade', formatPercent(state.limits.riskPerTrade));
  setText('sectorExposure', largestSector ? `${largestSector.sector} · ${formatPercent(largestSector.exposure)}` : 'None');
  setText('dailyStop', formatPercent(state.limits.dailyLossStop));
}

function renderTradeCycle(snapshot) {
  const latestEvent = snapshot.history[0];
  setText('cycleStatus', snapshot.running ? 'Running continuously' : 'Ready');
  setText('cycleStage', latestEvent ? latestEvent.stageLabel : snapshot.currentStage.label);
  setText('cycleSummary', latestEvent ? latestEvent.summary : snapshot.currentStage.description);
  setText('cycleNext', `Next: ${snapshot.currentStage.label}`);

  const items = snapshot.history
    .slice(0, 5)
    .map(
      (event) => `
        <li class="cycle-event ${event.status}">
          <span>${event.stageLabel}</span>
          <strong>${event.summary}</strong>
          <small>${event.occurredAt}</small>
        </li>
      `,
    )
    .join('');

  document.getElementById('cycleHistory').innerHTML = items;
}

function renderOrderSymbols() {
  const options = state.watchlist
    .map((item) => `<option value="${item.symbol}">${item.symbol}</option>`)
    .join('');
  document.getElementById('symbolSelect').innerHTML = options;
}

function renderOrderResult(result, symbol) {
  document.getElementById('orderResult').innerHTML = `
    <div>
      <span>Recommended ${result.side} size</span>
      <strong>${result.shares.toLocaleString()} shares of ${symbol}</strong>
    </div>
    <div>
      <span>Risk budget</span>
      <strong>${formatCurrency(result.riskBudget)}</strong>
    </div>
    <div>
      <span>Notional value</span>
      <strong>${formatCurrency(result.notional)}</strong>
    </div>
    <div>
      <span>Portfolio weight</span>
      <strong>${formatPercent(result.portfolioWeight)}</strong>
    </div>
  `;
}

function bindOrderForm() {
  const form = document.getElementById('orderForm');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const result = optimizeOrder({
      equity: state.portfolio.equity,
      entry: data.get('entry'),
      stop: data.get('stop'),
      riskPercent: data.get('riskPercent'),
    });
    const symbol = data.get('symbol');
    renderOrderResult(result, symbol);
    tradeCycle.updateOrderDraft({
      symbol,
      entry: data.get('entry'),
      stop: data.get('stop'),
      riskPercent: data.get('riskPercent'),
    });
  });

  form.requestSubmit();
}

renderMetrics();
renderWatchlist();
renderRisk();
renderOrderSymbols();
tradeCycle.subscribe(renderTradeCycle);
tradeCycle.start();
bindOrderForm();
