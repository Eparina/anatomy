"""Turn raw Skyscanner API responses into flat, printable records."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

from .client import price_to_float


@dataclass
class Leg:
    origin: str
    destination: str
    departure: str
    arrival: str
    duration_min: int
    stops: int
    carriers: list[str]


@dataclass
class Itinerary:
    id: str
    price: float | None
    legs: list[Leg]
    agent: str | None
    link: str | None
    tags: list[str] = field(default_factory=list)

    @property
    def total_duration(self) -> int:
        return sum(leg.duration_min for leg in self.legs)

    @property
    def max_stops(self) -> int:
        return max((leg.stops for leg in self.legs), default=0)

    def to_dict(self) -> dict:
        d = asdict(self)
        d["total_duration_min"] = self.total_duration
        return d


@dataclass
class Quote:
    destination: str
    destination_iata: str | None
    date: str
    price: float | None
    direct: bool
    carrier: str | None

    def to_dict(self) -> dict:
        return asdict(self)


def _dt(obj: dict | None) -> str:
    if not obj:
        return ""
    y, mo, d = obj.get("year"), obj.get("month"), obj.get("day")
    s = f"{y:04d}-{mo:02d}-{d:02d}" if y and mo and d else ""
    if "hour" in obj:
        s += f" {obj.get('hour', 0):02d}:{obj.get('minute', 0):02d}"
    return s


def _place_label(places: dict, pid: str) -> str:
    p = places.get(pid, {})
    return p.get("iata") or p.get("name") or pid


def parse_live(resp: dict) -> list[Itinerary]:
    results = resp.get("content", {}).get("results", {})
    itins = results.get("itineraries", {})
    legs = results.get("legs", {})
    places = results.get("places", {})
    carriers = results.get("carriers", {})
    agents = results.get("agents", {})

    sorting = resp.get("content", {}).get("sortingOptions", {})
    tags: dict[str, list[str]] = {}
    for tag in ("best", "cheapest", "fastest"):
        entries = sorting.get(tag) or []
        if entries:
            tags.setdefault(entries[0]["itineraryId"], []).append(tag)

    out: list[Itinerary] = []
    for iid, it in itins.items():
        parsed_legs = []
        for lid in it.get("legIds", []):
            lg = legs.get(lid, {})
            parsed_legs.append(
                Leg(
                    origin=_place_label(places, lg.get("originPlaceId", "")),
                    destination=_place_label(places, lg.get("destinationPlaceId", "")),
                    departure=_dt(lg.get("departureDateTime")),
                    arrival=_dt(lg.get("arrivalDateTime")),
                    duration_min=int(lg.get("durationInMinutes") or 0),
                    stops=int(lg.get("stopCount") or 0),
                    carriers=[
                        carriers.get(c, {}).get("name", c)
                        for c in lg.get("marketingCarrierIds", [])
                    ],
                )
            )

        best_price, agent, link = None, None, None
        for opt in it.get("pricingOptions", []):
            p = price_to_float(opt.get("price"))
            if p is not None and (best_price is None or p < best_price):
                best_price = p
                items = opt.get("items") or [{}]
                agent_ids = opt.get("agentIds") or [items[0].get("agentId")]
                agent = agents.get(agent_ids[0], {}).get("name", agent_ids[0])
                link = items[0].get("deepLink")

        out.append(
            Itinerary(
                id=iid,
                price=best_price,
                legs=parsed_legs,
                agent=agent,
                link=link,
                tags=tags.get(iid, []),
            )
        )
    return out


def sort_itineraries(itins: list[Itinerary], key: str, resp: dict | None = None) -> list[Itinerary]:
    if key == "best" and resp is not None:
        order = [
            e["itineraryId"]
            for e in resp.get("content", {}).get("sortingOptions", {}).get("best", [])
        ]
        if order:
            rank = {iid: i for i, iid in enumerate(order)}
            return sorted(itins, key=lambda x: rank.get(x.id, len(rank)))
        key = "cheapest"
    if key == "fastest":
        return sorted(itins, key=lambda x: (x.total_duration, x.price or float("inf")))
    return sorted(itins, key=lambda x: (x.price is None, x.price or 0, x.total_duration))


def parse_indicative(resp: dict) -> list[Quote]:
    results = resp.get("content", {}).get("results", {})
    places = results.get("places", {})
    carriers = results.get("carriers", {})
    out = []
    for q in results.get("quotes", {}).values():
        leg = q.get("outboundLeg", {})
        dest = places.get(leg.get("destinationPlaceId", ""), {})
        out.append(
            Quote(
                destination=dest.get("name", leg.get("destinationPlaceId", "?")),
                destination_iata=dest.get("iata"),
                date=_dt(leg.get("departureDateTime")).split(" ")[0],
                price=price_to_float(q.get("minPrice")),
                direct=bool(q.get("isDirect")),
                carrier=carriers.get(leg.get("marketingCarrierId", ""), {}).get("name"),
            )
        )
    out.sort(key=lambda q: (q.price is None, q.price or 0))
    return out
