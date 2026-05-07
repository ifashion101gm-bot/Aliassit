const grid = document.querySelector('#exchange-grid');
const refreshButton = document.querySelector('#refresh');
const symbolInput = document.querySelector('#symbol');
const summary = document.querySelector('#summary');
const overall = document.querySelector('#overall');
const connectionSummary = document.querySelector('#connection-summary');
const syncSummary = document.querySelector('#sync-summary');
const clockSkew = document.querySelector('#clock-skew');
const updated = document.querySelector('#updated');

function statusBadge(value) {
  return `<span class="badge badge-${value}">${value.replaceAll('_', ' ')}</span>`;
}

function formatMs(value) {
  return Number.isFinite(value) ? `${value} ms` : '—';
}

function endpointRows(endpoints) {
  return endpoints.map((endpoint) => `
    <tr>
      <td>${endpoint.endpoint.replaceAll('_', ' ')}</td>
      <td>${statusBadge(endpoint.status)}</td>
      <td>${formatMs(endpoint.latency_ms)}</td>
      <td>${endpoint.message}</td>
    </tr>
  `).join('');
}

function exchangeCard(exchange) {
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h2>${exchange.exchange}</h2>
          <p class="muted">Symbol ${exchange.tracked_symbol}</p>
        </div>
        <div class="badges">
          ${statusBadge(exchange.connection_condition)}
          ${statusBadge(exchange.sync_condition)}
        </div>
      </div>
      <div class="metrics">
        <div class="metric"><span class="label">Clock skew</span><strong>${formatMs(exchange.clock_skew_ms)}</strong></div>
        <div class="metric"><span class="label">Time synced</span><strong>${exchange.is_time_synced ? 'Yes' : 'No'}</strong></div>
        <div class="metric"><span class="label">Symbol ready</span><strong>${exchange.has_tracked_symbol ? 'Yes' : 'No'}</strong></div>
      </div>
      <table>
        <thead><tr><th>Endpoint</th><th>Status</th><th>Latency</th><th>Message</th></tr></thead>
        <tbody>${endpointRows(exchange.endpoints)}</tbody>
      </table>
    </article>
  `;
}

async function loadStatus() {
  refreshButton.disabled = true;
  refreshButton.textContent = 'Checking…';
  try {
    const symbol = encodeURIComponent(symbolInput.value.trim() || 'BTCUSDT');
    const response = await fetch(`/api/exchanges/health?symbol=${symbol}`);
    if (!response.ok) throw new Error(`Dashboard API returned HTTP ${response.status}`);
    const payload = await response.json();
    summary.className = `summary summary-${payload.overall_condition}`;
    overall.textContent = payload.overall_condition;
    connectionSummary.textContent = payload.connection_summary;
    syncSummary.textContent = payload.sync_summary;
    clockSkew.textContent = formatMs(payload.max_clock_skew_ms);
    updated.textContent = `Last checked ${payload.checked_at}`;
    grid.innerHTML = payload.exchanges.map(exchangeCard).join('');
  } catch (error) {
    summary.className = 'summary summary-offline';
    overall.textContent = 'offline';
    grid.innerHTML = `<div class="error"><strong>Could not load exchange status.</strong><br>${error.message}</div>`;
  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = 'Refresh';
  }
}

refreshButton.addEventListener('click', loadStatus);
symbolInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') loadStatus();
});

loadStatus();
setInterval(loadStatus, 30000);
