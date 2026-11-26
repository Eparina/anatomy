"""Minimal client for the Skyscanner Travel API v3 (Partners API).

Docs: https://developers.skyscanner.net/docs/intro
Only the standard library is used.
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

DEFAULT_BASE_URL = "https://partners.api.skyscanner.net/apiservices"

CABIN_CLASSES = {
    "economy": "CABIN_CLASS_ECONOMY",
    "premium": "CABIN_CLASS_PREMIUM_ECONOMY",
    "business": "CABIN_CLASS_BUSINESS",
    "first": "CABIN_CLASS_FIRST",
}

STATUS_COMPLETE = "RESULT_STATUS_COMPLETE"


class SkyscannerError(RuntimeError):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


@dataclass
class Culture:
    market: str = "IT"
    locale: str = "it-IT"
    currency: str = "EUR"


def ymd(date: str) -> dict[str, int]:
    """'2026-12-20' -> {'year': 2026, 'month': 12, 'day': 20}"""
    parts = [int(p) for p in date.split("-")]
    if len(parts) != 3:
        raise ValueError(f"Data non valida: {date!r} (formato atteso AAAA-MM-GG)")
    y, m, d = parts
    return {"year": y, "month": m, "day": d}


def price_to_float(price: dict[str, Any] | None) -> float | None:
    """Convert an API price object ({amount, unit}) to a float in currency units."""
    if not price or price.get("amount") in (None, ""):
        return None
    amount = float(price["amount"])
    unit = price.get("unit", "PRICE_UNIT_WHOLE")
    divisor = {
        "PRICE_UNIT_WHOLE": 1,
        "PRICE_UNIT_CENTI": 100,
        "PRICE_UNIT_MILLI": 1000,
        "PRICE_UNIT_MICRO": 1_000_000,
    }.get(unit, 1)
    return amount / divisor


class SkyscannerClient:
    def __init__(
        self,
        api_key: str,
        culture: Culture | None = None,
        base_url: str | None = None,
        timeout: float = 30.0,
        max_retries: int = 3,
    ):
        if not api_key:
            raise SkyscannerError(
                "API key mancante: imposta SKYSCANNER_API_KEY o usa --api-key"
            )
        self.api_key = api_key
        self.culture = culture or Culture()
        base_url = base_url or os.environ.get("SKYSCANNER_BASE_URL") or DEFAULT_BASE_URL
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.max_retries = max_retries

    # ------------------------------------------------------------------ http
    def _request(self, method: str, path: str, body: dict | None = None) -> dict:
        url = f"{self.base_url}{path}"
        data = json.dumps(body).encode() if body is not None else None
        headers = {"x-api-key": self.api_key, "Accept": "application/json"}
        if data is not None:
            headers["Content-Type"] = "application/json"

        for attempt in range(self.max_retries + 1):
            req = urllib.request.Request(url, data=data, method=method, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    raw = resp.read()
                    return json.loads(raw) if raw else {}
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503, 504) and attempt < self.max_retries:
                    time.sleep(2**attempt)
                    continue
                detail = e.read().decode(errors="replace")[:500]
                raise SkyscannerError(
                    f"HTTP {e.code} da {path}: {detail or e.reason}", status=e.code
                ) from None
            except urllib.error.URLError as e:
                if attempt < self.max_retries:
                    time.sleep(2**attempt)
                    continue
                raise SkyscannerError(f"Connessione fallita: {e.reason}") from None
        raise SkyscannerError("Numero massimo di tentativi superato")

    # ------------------------------------------------------------ endpoints
    def autosuggest(self, term: str, include_airports: bool = True) -> list[dict]:
        body = {
            "query": {
                "market": self.culture.market,
                "locale": self.culture.locale,
                "searchTerm": term,
                "includedEntityTypes": ["PLACE_TYPE_CITY", "PLACE_TYPE_AIRPORT"]
                if include_airports
                else ["PLACE_TYPE_CITY"],
            },
            "limit": 10,
        }
        return self._request("POST", "/v3/autosuggest/flights", body).get("places", [])

    def resolve_place(self, value: str) -> dict:
        """Turn user input into a place reference for queryLegs.

        A 3-letter code is used as IATA directly; anything else goes through
        autosuggest and the first hit's entityId is used.
        """
        v = value.strip()
        if len(v) == 3 and v.isalpha():
            return {"iata": v.upper()}
        places = self.autosuggest(v)
        if not places:
            raise SkyscannerError(f"Nessun luogo trovato per {value!r}")
        return {"entityId": places[0]["entityId"]}

    def live_search(
        self,
        origin: dict,
        destination: dict,
        date: str,
        return_date: str | None = None,
        adults: int = 1,
        cabin: str = "economy",
        children_ages: list[int] | None = None,
        max_wait: float = 60.0,
        poll_interval: float = 2.0,
    ) -> dict:
        legs = [
            {"originPlaceId": origin, "destinationPlaceId": destination, "date": ymd(date)}
        ]
        if return_date:
            legs.append(
                {
                    "originPlaceId": destination,
                    "destinationPlaceId": origin,
                    "date": ymd(return_date),
                }
            )
        query: dict[str, Any] = {
            "market": self.culture.market,
            "locale": self.culture.locale,
            "currency": self.culture.currency,
            "queryLegs": legs,
            "adults": adults,
            "cabinClass": CABIN_CLASSES[cabin],
        }
        if children_ages:
            query["childrenAges"] = children_ages

        resp = self._request("POST", "/v3/flights/live/search/create", {"query": query})
        token = resp.get("sessionToken")
        deadline = time.monotonic() + max_wait
        while resp.get("status") != STATUS_COMPLETE and token and time.monotonic() < deadline:
            time.sleep(poll_interval)
            resp = self._request("POST", f"/v3/flights/live/search/poll/{token}")
        return resp

    def indicative_search(
        self,
        origin: dict,
        destination: dict | None,
        month: str,
    ) -> dict:
        """Cached cheapest prices for a whole month ('2026-12').

        destination=None searches "anywhere".
        """
        y, m = (int(p) for p in month.split("-"))
        to_query = lambda ref: {"queryPlace": ref}  # noqa: E731
        leg: dict[str, Any] = {
            "originPlace": to_query(origin),
            "destinationPlace": to_query(destination) if destination else {"anywhere": True},
            "dateRange": {
                "startDate": {"year": y, "month": m},
                "endDate": {"year": y, "month": m},
            },
        }
        body = {
            "query": {
                "market": self.culture.market,
                "locale": self.culture.locale,
                "currency": self.culture.currency,
                "queryLegs": [leg],
            }
        }
        return self._request("POST", "/v3/flights/indicative/search", body)

    def currencies(self) -> list[dict]:
        return self._request("GET", "/v3/culture/currencies").get("currencies", [])
