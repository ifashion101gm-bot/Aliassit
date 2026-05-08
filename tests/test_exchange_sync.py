from __future__ import annotations

import time
import unittest
import urllib.error

from dashboard.exchange_sync import dashboard_exchange_status


class ExchangeSyncTests(unittest.TestCase):
    def test_reports_synced_when_both_exchanges_are_connected(self) -> None:
        now_ms = int(time.time() * 1000)

        def transport(url: str, timeout: float) -> tuple[int, object]:
            if url.endswith("/ping"):
                return 200, {}
            if url.endswith("/time"):
                return 200, {"serverTime": now_ms}
            if "exchangeInfo" in url:
                return 200, {"symbols": [{"symbol": "BTCUSDT"}]}
            raise AssertionError(url)

        report = dashboard_exchange_status(transport=transport)

        self.assertEqual(report["overall_condition"], "synced")
        self.assertEqual(report["connection_summary"], "2/2 exchanges connected")
        self.assertEqual(report["sync_summary"], "2/2 exchanges synced")
        self.assertTrue(all(exchange["has_tracked_symbol"] for exchange in report["exchanges"]))

    def test_reports_offline_when_all_endpoints_fail(self) -> None:
        def transport(url: str, timeout: float) -> tuple[int, object]:
            raise urllib.error.URLError("blocked")

        report = dashboard_exchange_status(transport=transport)

        self.assertEqual(report["overall_condition"], "offline")
        self.assertEqual(report["connection_summary"], "0/2 exchanges connected")
        self.assertEqual(report["sync_summary"], "0/2 exchanges synced")
        self.assertTrue(all(exchange["connection_condition"] == "offline" for exchange in report["exchanges"]))

    def test_reports_degraded_when_clock_is_out_of_sync(self) -> None:
        stale_time_ms = int(time.time() * 1000) - 60_000

        def transport(url: str, timeout: float) -> tuple[int, object]:
            if url.endswith("/ping"):
                return 200, {}
            if url.endswith("/time"):
                return 200, {"serverTime": stale_time_ms}
            if "exchangeInfo" in url:
                return 200, {"symbols": [{"symbol": "BTCUSDT"}]}
            raise AssertionError(url)

        report = dashboard_exchange_status(transport=transport)

        self.assertEqual(report["overall_condition"], "degraded")
        self.assertTrue(all(exchange["sync_condition"] == "out_of_sync" for exchange in report["exchanges"]))

    def test_reports_degraded_when_tracked_symbol_is_missing(self) -> None:
        now_ms = int(time.time() * 1000)

        def transport(url: str, timeout: float) -> tuple[int, object]:
            if url.endswith("/ping"):
                return 200, {}
            if url.endswith("/time"):
                return 200, {"serverTime": now_ms}
            if "exchangeInfo" in url:
                return 200, {"symbols": [{"symbol": "ETHUSDT"}]}
            raise AssertionError(url)

        report = dashboard_exchange_status(transport=transport)

        self.assertEqual(report["overall_condition"], "degraded")
        self.assertTrue(all(not exchange["has_tracked_symbol"] for exchange in report["exchanges"]))


if __name__ == "__main__":
    unittest.main()
