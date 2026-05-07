"""Exchange connection and synchronization checks for the dashboard.

The module probes public Binance and MEXC spot REST endpoints and converts raw
endpoint checks into dashboard-friendly connection and sync conditions. It does
not access private endpoints or credentials.
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable

DEFAULT_TIMEOUT_SECONDS = 10.0
MAX_CLOCK_SKEW_MS = 5_000
DEFAULT_SYMBOL = "BTCUSDT"

FetchJSON = Callable[[str, float], tuple[int, Any]]


@dataclass(frozen=True)
class Endpoint:
    exchange: str
    name: str
    url: str
    required_keys: tuple[str, ...] = ()
    latency_warn_ms: int = 2_000


def endpoint_inventory(symbol: str = DEFAULT_SYMBOL) -> tuple[Endpoint, ...]:
    quoted_symbol = urllib.parse.quote(symbol.upper())
    return (
        Endpoint("binance", "ping", "https://api.binance.com/api/v3/ping"),
        Endpoint(
            "binance",
            "time",
            "https://api.binance.com/api/v3/time",
            required_keys=("serverTime",),
        ),
        Endpoint(
            "binance",
            "exchange_info",
            f"https://api.binance.com/api/v3/exchangeInfo?symbol={quoted_symbol}",
            required_keys=("symbols",),
            latency_warn_ms=3_000,
        ),
        Endpoint("mexc", "ping", "https://api.mexc.com/api/v3/ping"),
        Endpoint(
            "mexc",
            "time",
            "https://api.mexc.com/api/v3/time",
            required_keys=("serverTime",),
        ),
        Endpoint(
            "mexc",
            "exchange_info",
            f"https://api.mexc.com/api/v3/exchangeInfo?symbol={quoted_symbol}",
            required_keys=("symbols",),
            latency_warn_ms=3_000,
        ),
    )


def utc_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def fetch_json(url: str, timeout: float) -> tuple[int, Any]:
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "Aliassit-dashboard-sync/1.0",
        },
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        raw_body = response.read()
        return response.status, json.loads(raw_body.decode("utf-8"))


def validate_endpoint_payload(endpoint: Endpoint, payload: Any, local_time_ms: int) -> tuple[str, int | None]:
    if not isinstance(payload, dict):
        return f"expected JSON object, got {type(payload).__name__}", None

    missing = [key for key in endpoint.required_keys if key not in payload]
    if missing:
        return f"missing required key(s): {', '.join(missing)}", None

    clock_skew_ms: int | None = None
    if endpoint.name == "time":
        server_time = payload.get("serverTime")
        if not isinstance(server_time, int):
            return "serverTime is not an integer millisecond timestamp", None
        clock_skew_ms = abs(local_time_ms - server_time)
        if clock_skew_ms > MAX_CLOCK_SKEW_MS:
            return f"server clock skew is {clock_skew_ms}ms", clock_skew_ms

    if endpoint.name == "exchange_info":
        symbols = payload.get("symbols")
        if not isinstance(symbols, list) or not symbols:
            return "symbols list is empty or invalid", None
        requested_symbol = urllib.parse.parse_qs(urllib.parse.urlparse(endpoint.url).query).get("symbol", [""])[0]
        if requested_symbol and not any(item.get("symbol") == requested_symbol for item in symbols if isinstance(item, dict)):
            return f"tracked symbol {requested_symbol} was not returned", None

    return "", clock_skew_ms


def check_endpoint(endpoint: Endpoint, timeout: float, transport: FetchJSON = fetch_json) -> dict[str, Any]:
    started = time.perf_counter()
    local_time_ms = int(time.time() * 1000)
    try:
        http_status, payload = transport(endpoint.url, timeout)
        latency_ms = int((time.perf_counter() - started) * 1000)
    except urllib.error.HTTPError as exc:
        return endpoint_result(endpoint, "fail", int((time.perf_counter() - started) * 1000), f"HTTP {exc.code}: {exc.reason}")
    except urllib.error.URLError as exc:
        return endpoint_result(endpoint, "fail", int((time.perf_counter() - started) * 1000), str(exc.reason))
    except TimeoutError as exc:
        return endpoint_result(endpoint, "fail", int((time.perf_counter() - started) * 1000), str(exc))
    except json.JSONDecodeError as exc:
        return endpoint_result(endpoint, "fail", int((time.perf_counter() - started) * 1000), f"invalid JSON: {exc}")
    except OSError as exc:
        return endpoint_result(endpoint, "fail", int((time.perf_counter() - started) * 1000), str(exc))

    if http_status != 200:
        return endpoint_result(endpoint, "fail", latency_ms, f"HTTP {http_status}")

    validation_error, clock_skew_ms = validate_endpoint_payload(endpoint, payload, local_time_ms)
    if validation_error:
        result = endpoint_result(endpoint, "fail", latency_ms, validation_error)
        result["clock_skew_ms"] = clock_skew_ms
        return result

    status = "warn" if latency_ms > endpoint.latency_warn_ms else "pass"
    message = f"latency exceeds {endpoint.latency_warn_ms}ms" if status == "warn" else "reachable"
    result = endpoint_result(endpoint, status, latency_ms, message)
    if clock_skew_ms is not None:
        result["clock_skew_ms"] = clock_skew_ms
    if endpoint.name == "exchange_info":
        result["symbol_count"] = len(payload.get("symbols", []))
    return result


def endpoint_result(endpoint: Endpoint, status: str, latency_ms: int | None, message: str) -> dict[str, Any]:
    return {
        "exchange": endpoint.exchange,
        "endpoint": endpoint.name,
        "status": status,
        "latency_ms": latency_ms,
        "message": message,
    }


def connection_condition(endpoint_results: list[dict[str, Any]]) -> str:
    failures = sum(1 for result in endpoint_results if result["status"] == "fail")
    warnings = sum(1 for result in endpoint_results if result["status"] == "warn")
    if failures == len(endpoint_results):
        return "offline"
    if failures or warnings:
        return "degraded"
    return "connected"


def exchange_report(exchange: str, endpoints: list[dict[str, Any]], symbol: str) -> dict[str, Any]:
    by_name = {endpoint["endpoint"]: endpoint for endpoint in endpoints}
    clock_skew_ms = by_name.get("time", {}).get("clock_skew_ms")
    has_symbol = by_name.get("exchange_info", {}).get("status") in {"pass", "warn"}
    is_time_synced = isinstance(clock_skew_ms, int) and clock_skew_ms <= MAX_CLOCK_SKEW_MS
    connected = connection_condition(endpoints)

    if connected == "connected" and has_symbol and is_time_synced:
        sync_condition = "synced"
    elif connected == "offline":
        sync_condition = "unknown"
    else:
        sync_condition = "out_of_sync"

    return {
        "exchange": exchange,
        "connection_condition": connected,
        "sync_condition": sync_condition,
        "is_time_synced": is_time_synced,
        "clock_skew_ms": clock_skew_ms,
        "tracked_symbol": symbol.upper(),
        "has_tracked_symbol": has_symbol,
        "endpoints": endpoints,
    }


def dashboard_exchange_status(
    *,
    exchange: str = "all",
    symbol: str = DEFAULT_SYMBOL,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    transport: FetchJSON = fetch_json,
) -> dict[str, Any]:
    selected = [endpoint for endpoint in endpoint_inventory(symbol) if exchange == "all" or endpoint.exchange == exchange]
    grouped: dict[str, list[dict[str, Any]]] = {}
    for endpoint in selected:
        grouped.setdefault(endpoint.exchange, []).append(check_endpoint(endpoint, timeout, transport))

    exchanges = [exchange_report(name, results, symbol) for name, results in grouped.items()]
    connected_count = sum(1 for item in exchanges if item["connection_condition"] == "connected")
    reachable_count = sum(1 for item in exchanges if item["connection_condition"] != "offline")
    synced_count = sum(1 for item in exchanges if item["sync_condition"] == "synced")
    symbol_ready = bool(exchanges) and all(item["has_tracked_symbol"] for item in exchanges)
    clock_values = [item["clock_skew_ms"] for item in exchanges if isinstance(item["clock_skew_ms"], int)]
    max_clock_skew_ms = max(clock_values) if clock_values else None

    if exchanges and connected_count == len(exchanges) and synced_count == len(exchanges) and symbol_ready:
        overall = "synced"
    elif reachable_count or synced_count:
        overall = "degraded"
    else:
        overall = "offline"

    return {
        "checked_at": utc_timestamp(),
        "tracked_symbol": symbol.upper(),
        "overall_condition": overall,
        "connection_summary": f"{connected_count}/{len(exchanges)} exchanges connected",
        "sync_summary": f"{synced_count}/{len(exchanges)} exchanges synced",
        "max_clock_skew_ms": max_clock_skew_ms,
        "exchanges": exchanges,
    }
