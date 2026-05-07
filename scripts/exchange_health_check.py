#!/usr/bin/env python3
"""CLI wrapper for the dashboard exchange connection and sync checker."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dashboard.exchange_sync import DEFAULT_SYMBOL, DEFAULT_TIMEOUT_SECONDS, dashboard_exchange_status, endpoint_inventory


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Check Binance and MEXC public REST connectivity and sync condition for the dashboard."
    )
    parser.add_argument(
        "--exchange",
        choices=("all", "binance", "mexc"),
        default="all",
        help="Exchange to check. Defaults to all.",
    )
    parser.add_argument(
        "--symbol",
        default=DEFAULT_SYMBOL,
        help=f"Market symbol to verify in exchange metadata. Defaults to {DEFAULT_SYMBOL}.",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=DEFAULT_TIMEOUT_SECONDS,
        help=f"Per-request timeout in seconds. Defaults to {DEFAULT_TIMEOUT_SECONDS:g}.",
    )
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON instead of a text summary.")
    parser.add_argument(
        "--list-endpoints",
        action="store_true",
        help="Print the endpoint inventory without performing network requests.",
    )
    return parser.parse_args()


def print_text(report: dict[str, object]) -> None:
    print(f"Overall: {report['overall_condition']} ({report['connection_summary']}; {report['sync_summary']})")
    print(f"Tracked symbol: {report['tracked_symbol']}")
    print(f"Checked at: {report['checked_at']}")
    print()
    for exchange in report["exchanges"]:  # type: ignore[index]
        print(
            f"{exchange['exchange']}: connection={exchange['connection_condition']} "
            f"sync={exchange['sync_condition']} clock_skew={exchange['clock_skew_ms']}ms "
            f"symbol_ready={exchange['has_tracked_symbol']}"
        )
        for endpoint in exchange["endpoints"]:
            latency = "n/a" if endpoint["latency_ms"] is None else f"{endpoint['latency_ms']}ms"
            print(f"  [{endpoint['status'].upper()}] {endpoint['endpoint']} ({latency}) - {endpoint['message']}")
        print()


def main() -> int:
    args = parse_args()

    if args.list_endpoints:
        for endpoint in endpoint_inventory(args.symbol):
            if args.exchange == "all" or endpoint.exchange == args.exchange:
                print(f"{endpoint.exchange}.{endpoint.name}: {endpoint.url}")
        return 0

    report = dashboard_exchange_status(exchange=args.exchange, symbol=args.symbol, timeout=args.timeout)
    if args.json:
        print(json.dumps(report, indent=2, sort_keys=True))
    else:
        print_text(report)
    return 0 if report["overall_condition"] == "synced" else 1


if __name__ == "__main__":
    raise SystemExit(main())
