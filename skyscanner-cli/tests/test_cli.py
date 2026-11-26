"""End-to-end tests against a local fake of the Skyscanner API."""

import contextlib
import io
import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from skyscanner_cli import client as client_mod
from skyscanner_cli.cli import main
from skyscanner_cli.client import price_to_float

PLACES = {
    "1": {"name": "Roma Fiumicino", "iata": "FCO", "type": "PLACE_TYPE_AIRPORT"},
    "2": {"name": "Londra Heathrow", "iata": "LHR", "type": "PLACE_TYPE_AIRPORT"},
    "3": {"name": "Barcellona", "iata": "BCN", "type": "PLACE_TYPE_AIRPORT"},
}

LIVE_DONE = {
    "sessionToken": "tok123",
    "status": "RESULT_STATUS_COMPLETE",
    "content": {
        "results": {
            "itineraries": {
                "A": {
                    "legIds": ["L1"],
                    "pricingOptions": [
                        {
                            "price": {"amount": "189990", "unit": "PRICE_UNIT_MILLI"},
                            "agentIds": ["ag1"],
                            "items": [{"agentId": "ag1", "deepLink": "https://x/a"}],
                        },
                        {
                            "price": {"amount": "120500", "unit": "PRICE_UNIT_MILLI"},
                            "agentIds": ["ag2"],
                            "items": [{"agentId": "ag2", "deepLink": "https://x/b"}],
                        },
                    ],
                },
                "B": {
                    "legIds": ["L2"],
                    "pricingOptions": [
                        {
                            "price": {"amount": "99000", "unit": "PRICE_UNIT_MILLI"},
                            "agentIds": ["ag1"],
                            "items": [{"agentId": "ag1", "deepLink": "https://x/c"}],
                        }
                    ],
                },
            },
            "legs": {
                "L1": {
                    "originPlaceId": "1",
                    "destinationPlaceId": "2",
                    "departureDateTime": {"year": 2026, "month": 12, "day": 20, "hour": 7, "minute": 5},
                    "arrivalDateTime": {"year": 2026, "month": 12, "day": 20, "hour": 9, "minute": 0},
                    "durationInMinutes": 175,
                    "stopCount": 0,
                    "marketingCarrierIds": ["c1"],
                },
                "L2": {
                    "originPlaceId": "1",
                    "destinationPlaceId": "2",
                    "departureDateTime": {"year": 2026, "month": 12, "day": 20, "hour": 6, "minute": 0},
                    "arrivalDateTime": {"year": 2026, "month": 12, "day": 20, "hour": 13, "minute": 30},
                    "durationInMinutes": 510,
                    "stopCount": 1,
                    "marketingCarrierIds": ["c2"],
                },
            },
            "places": PLACES,
            "carriers": {"c1": {"name": "ITA Airways"}, "c2": {"name": "Vueling"}},
            "agents": {"ag1": {"name": "Agenzia Uno"}, "ag2": {"name": "ITA Airways"}},
        },
        "sortingOptions": {
            "best": [{"itineraryId": "A"}, {"itineraryId": "B"}],
            "cheapest": [{"itineraryId": "B"}, {"itineraryId": "A"}],
            "fastest": [{"itineraryId": "A"}, {"itineraryId": "B"}],
        },
    },
}

INDICATIVE = {
    "content": {
        "results": {
            "quotes": {
                "q1": {
                    "minPrice": {"amount": "45", "unit": "PRICE_UNIT_WHOLE"},
                    "isDirect": True,
                    "outboundLeg": {
                        "originPlaceId": "1",
                        "destinationPlaceId": "3",
                        "departureDateTime": {"year": 2026, "month": 12, "day": 3},
                        "marketingCarrierId": "c2",
                    },
                },
                "q2": {
                    "minPrice": {"amount": "80", "unit": "PRICE_UNIT_WHOLE"},
                    "isDirect": False,
                    "outboundLeg": {
                        "originPlaceId": "1",
                        "destinationPlaceId": "2",
                        "departureDateTime": {"year": 2026, "month": 12, "day": 9},
                        "marketingCarrierId": "c1",
                    },
                },
            },
            "places": PLACES,
            "carriers": {"c1": {"name": "ITA Airways"}, "c2": {"name": "Vueling"}},
        }
    }
}


class FakeAPI(BaseHTTPRequestHandler):
    requests: list = []

    def log_message(self, *a):
        pass

    def _send(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _handle(self):
        n = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(n)) if n else None
        FakeAPI.requests.append((self.command, self.path, body))
        if self.headers.get("x-api-key") != "test-key":
            return self._send(401, {"message": "bad key"})
        p = self.path
        if p.endswith("/v3/autosuggest/flights"):
            return self._send(200, {"places": [
                {"entityId": "27539793", "iataCode": "ROM", "name": "Roma",
                 "type": "PLACE_TYPE_CITY", "countryName": "Italia"}]})
        if p.endswith("/v3/flights/live/search/create"):
            return self._send(200, {"sessionToken": "tok123", "status": "RESULT_STATUS_INCOMPLETE",
                                    "content": {"results": {}}})
        if p.endswith("/v3/flights/live/search/poll/tok123"):
            return self._send(200, LIVE_DONE)
        if p.endswith("/v3/flights/indicative/search"):
            return self._send(200, INDICATIVE)
        if p.endswith("/v3/culture/currencies"):
            return self._send(200, {"currencies": [{"code": "EUR", "symbol": "€"}]})
        return self._send(404, {"message": "not found"})

    do_GET = _handle
    do_POST = _handle


class CLITest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), FakeAPI)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        os.environ["SKYSCANNER_BASE_URL"] = f"http://127.0.0.1:{cls.server.server_port}/apiservices"
        os.environ["SKYSCANNER_API_KEY"] = "test-key"
        client_mod.time.sleep = lambda s: None  # no real waiting in polling/retries

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        FakeAPI.requests.clear()

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = main(list(argv))
        return code, out.getvalue(), err.getvalue()

    def test_price_units(self):
        self.assertEqual(price_to_float({"amount": "120500", "unit": "PRICE_UNIT_MILLI"}), 120.5)
        self.assertEqual(price_to_float({"amount": "45", "unit": "PRICE_UNIT_WHOLE"}), 45)
        self.assertIsNone(price_to_float({"amount": ""}))

    def test_cerca_round_trip_by_name_and_iata(self):
        code, out, _ = self.run_cli("cerca", "Roma", "LHR", "2026-12-20", "-r", "2026-12-27", "--json")
        self.assertEqual(code, 0)
        create = next(b for m, p, b in FakeAPI.requests if p.endswith("/create"))
        legs = create["query"]["queryLegs"]
        self.assertEqual(legs[0]["originPlaceId"], {"entityId": "27539793"})
        self.assertEqual(legs[0]["destinationPlaceId"], {"iata": "LHR"})
        self.assertEqual(legs[1]["date"], {"year": 2026, "month": 12, "day": 27})
        self.assertEqual(create["query"]["currency"], "EUR")
        data = json.loads(out)
        self.assertEqual([d["id"] for d in data], ["A", "B"])  # "best" order
        self.assertEqual(data[0]["price"], 120.5)  # cheapest option of itinerary A
        self.assertEqual(data[0]["agent"], "ITA Airways")

    def test_cerca_filters_and_sort(self):
        code, out, _ = self.run_cli("cerca", "FCO", "LHR", "2026-12-20", "--ordina", "cheapest", "--json")
        self.assertEqual([d["id"] for d in json.loads(out)], ["B", "A"])
        code, out, _ = self.run_cli("cerca", "FCO", "LHR", "2026-12-20", "--diretti", "--json")
        self.assertEqual([d["id"] for d in json.loads(out)], ["A"])

    def test_cerca_text_output(self):
        code, out, _ = self.run_cli("cerca", "FCO", "LHR", "2026-12-20", "--link")
        self.assertEqual(code, 0)
        self.assertIn("FCO 2026-12-20 07:05 → LHR 2026-12-20 09:00", out)
        self.assertIn("diretto", out)
        self.assertIn("https://x/b", out)

    def test_mese_anywhere(self):
        code, out, _ = self.run_cli("mese", "FCO", "ovunque", "2026-12", "--json")
        self.assertEqual(code, 0)
        body = next(b for m, p, b in FakeAPI.requests if p.endswith("/indicative/search"))
        self.assertEqual(body["query"]["queryLegs"][0]["destinationPlace"], {"anywhere": True})
        data = json.loads(out)
        self.assertEqual(data[0]["destination_iata"], "BCN")
        self.assertEqual(data[0]["price"], 45)

    def test_luoghi(self):
        code, out, _ = self.run_cli("luoghi", "Roma")
        self.assertEqual(code, 0)
        self.assertIn("ROM", out)

    def test_bad_key(self):
        code, _, err = self.run_cli("valute", "--api-key", "wrong")
        self.assertEqual(code, 2)
        self.assertIn("HTTP 401", err)

    def test_missing_key(self):
        old = os.environ.pop("SKYSCANNER_API_KEY")
        try:
            code, _, err = self.run_cli("valute")
        finally:
            os.environ["SKYSCANNER_API_KEY"] = old
        self.assertEqual(code, 2)
        self.assertIn("API key mancante", err)

    def test_bad_date(self):
        code, _, err = self.run_cli("cerca", "FCO", "LHR", "20/12/2026")
        self.assertEqual(code, 2)


if __name__ == "__main__":
    unittest.main()
