#!/usr/bin/env python3
"""Small runnable dashboard for Binance and MEXC connection/sync status."""

from __future__ import annotations

import argparse
import json
import mimetypes
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from dashboard.exchange_sync import DEFAULT_SYMBOL, dashboard_exchange_status

ROOT = Path(__file__).resolve().parent
STATIC_ROOT = ROOT / "static"


class DashboardHandler(BaseHTTPRequestHandler):
    server_version = "AliassitDashboard/1.0"

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/exchanges/health":
            self.handle_health(parsed.query)
            return
        if parsed.path in {"/", "/index.html"}:
            self.serve_file(STATIC_ROOT / "index.html")
            return
        if parsed.path.startswith("/static/"):
            relative = parsed.path.removeprefix("/static/")
            self.serve_file((STATIC_ROOT / relative).resolve())
            return
        self.send_error(404, "Not found")

    def handle_health(self, query: str) -> None:
        params = urllib.parse.parse_qs(query)
        symbol = params.get("symbol", [DEFAULT_SYMBOL])[0] or DEFAULT_SYMBOL
        exchange = params.get("exchange", ["all"])[0] or "all"
        timeout = parse_timeout(params.get("timeout", ["10"])[0])

        if exchange not in {"all", "binance", "mexc"}:
            self.write_json({"error": "exchange must be one of: all, binance, mexc"}, status=400)
            return

        payload = dashboard_exchange_status(exchange=exchange, symbol=symbol, timeout=timeout)
        self.write_json(payload)

    def serve_file(self, path: Path) -> None:
        try:
            path.relative_to(STATIC_ROOT)
        except ValueError:
            self.send_error(403, "Forbidden")
            return
        if not path.is_file():
            self.send_error(404, "Not found")
            return
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        body = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store" if path.name == "index.html" else "public, max-age=300")
        self.end_headers()
        self.wfile.write(body)

    def write_json(self, payload: dict[str, Any], status: int = 200) -> None:
        body = json.dumps(payload, indent=2, sort_keys=True).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: Any) -> None:
        print(f"{self.address_string()} - {format % args}")


def parse_timeout(value: str) -> float:
    try:
        timeout = float(value)
    except ValueError:
        return 10.0
    return min(max(timeout, 1.0), 30.0)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the Aliassit exchange connection dashboard.")
    parser.add_argument("--host", default="127.0.0.1", help="Host to bind. Defaults to 127.0.0.1.")
    parser.add_argument("--port", type=int, default=8080, help="Port to bind. Defaults to 8080.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    server = ThreadingHTTPServer((args.host, args.port), DashboardHandler)
    print(f"Dashboard listening on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping dashboard")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
