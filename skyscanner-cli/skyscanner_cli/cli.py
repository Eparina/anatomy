"""Command-line interface: `skyscanner <comando> ...`"""

from __future__ import annotations

import argparse
import json
import os
import sys

from . import __version__
from .client import CABIN_CLASSES, Culture, SkyscannerClient, SkyscannerError
from .results import parse_indicative, parse_live, sort_itineraries


def _fmt_price(p: float | None, cur: str) -> str:
    return f"{p:,.2f} {cur}".replace(",", " ") if p is not None else "n/d"


def _fmt_dur(minutes: int) -> str:
    return f"{minutes // 60}h{minutes % 60:02d}"


def _client(args) -> SkyscannerClient:
    return SkyscannerClient(
        api_key=args.api_key or os.environ.get("SKYSCANNER_API_KEY", ""),
        culture=Culture(market=args.mercato, locale=args.lingua, currency=args.valuta),
    )


def _dump(obj) -> None:
    json.dump(obj, sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")


# ---------------------------------------------------------------- commands
def cmd_luoghi(args) -> int:
    places = _client(args).autosuggest(args.termine)
    if args.json:
        _dump(places)
        return 0
    if not places:
        print("Nessun risultato.")
        return 1
    for p in places:
        kind = {"PLACE_TYPE_AIRPORT": "aeroporto", "PLACE_TYPE_CITY": "città"}.get(
            p.get("type", ""), p.get("type", "")
        )
        print(
            f"{p.get('iataCode', '---'):4} {p.get('name', '')}"
            f" ({p.get('countryName', '')}) · {kind} · id {p.get('entityId')}"
        )
    return 0


def cmd_cerca(args) -> int:
    c = _client(args)
    origin = c.resolve_place(args.da)
    dest = c.resolve_place(args.a)
    if not args.json:
        print("Cerco voli in tempo reale…", file=sys.stderr)
    resp = c.live_search(
        origin,
        dest,
        args.data,
        return_date=args.ritorno,
        adults=args.adulti,
        cabin=args.classe,
        children_ages=args.bambini,
        max_wait=args.attesa,
    )
    itins = parse_live(resp)
    if args.diretti:
        itins = [i for i in itins if i.max_stops == 0]
    if args.prezzo_max is not None:
        itins = [i for i in itins if i.price is not None and i.price <= args.prezzo_max]
    itins = sort_itineraries(itins, args.ordina, resp)[: args.limite]

    if args.json:
        _dump([i.to_dict() for i in itins])
        return 0
    if not itins:
        print("Nessun volo trovato con questi criteri.")
        return 1
    cur = c.culture.currency
    for n, it in enumerate(itins, 1):
        tag = f"  [{', '.join(it.tags)}]" if it.tags else ""
        print(f"{n:2}. {_fmt_price(it.price, cur)} · {it.agent or '?'}{tag}")
        for lg in it.legs:
            stops = "diretto" if lg.stops == 0 else f"{lg.stops} scal{'o' if lg.stops == 1 else 'i'}"
            print(
                f"    {lg.origin} {lg.departure} → {lg.destination} {lg.arrival}"
                f"  ({_fmt_dur(lg.duration_min)}, {stops}) {', '.join(lg.carriers)}"
            )
        if it.link and args.link:
            print(f"    {it.link}")
    return 0


def cmd_mese(args) -> int:
    c = _client(args)
    origin = c.resolve_place(args.da)
    dest = None if args.a.lower() in ("ovunque", "anywhere", "*") else c.resolve_place(args.a)
    quotes = parse_indicative(c.indicative_search(origin, dest, args.mese))
    if args.diretti:
        quotes = [q for q in quotes if q.direct]
    quotes = quotes[: args.limite]
    if args.json:
        _dump([q.to_dict() for q in quotes])
        return 0
    if not quotes:
        print("Nessun prezzo in cache per questo periodo.")
        return 1
    cur = c.culture.currency
    for q in quotes:
        where = f"{q.destination} ({q.destination_iata})" if q.destination_iata else q.destination
        print(
            f"{_fmt_price(q.price, cur):>14}  {q.date}  {where:30} "
            f"{'diretto' if q.direct else 'con scalo':9} {q.carrier or ''}"
        )
    print("\nPrezzi indicativi dalla cache: verifica con `skyscanner cerca`.", file=sys.stderr)
    return 0


def cmd_valute(args) -> int:
    items = _client(args).currencies()
    if args.json:
        _dump(items)
    else:
        for cur in items:
            print(f"{cur.get('code')}  {cur.get('symbol', '')}")
    return 0


# ------------------------------------------------------------------ parser
def build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--api-key", help="chiave API (default: $SKYSCANNER_API_KEY)")
    common.add_argument("--mercato", default=os.environ.get("SKYSCANNER_MARKET", "IT"))
    common.add_argument("--lingua", default=os.environ.get("SKYSCANNER_LOCALE", "it-IT"))
    common.add_argument("--valuta", default=os.environ.get("SKYSCANNER_CURRENCY", "EUR"))
    common.add_argument("--json", action="store_true", help="output JSON")

    p = argparse.ArgumentParser(
        prog="skyscanner",
        description="Cerca voli tramite la Skyscanner Travel API (v3).",
    )
    p.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("luoghi", parents=[common], help="trova città e aeroporti")
    s.add_argument("termine", help="es. 'Roma', 'Barcellona'")
    s.set_defaults(func=cmd_luoghi)

    s = sub.add_parser("cerca", parents=[common], help="prezzi in tempo reale")
    s.add_argument("da", help="origine: codice IATA (FCO) o nome (Roma)")
    s.add_argument("a", help="destinazione: codice IATA o nome")
    s.add_argument("data", help="data di andata AAAA-MM-GG")
    s.add_argument("-r", "--ritorno", help="data di ritorno AAAA-MM-GG")
    s.add_argument("--adulti", type=int, default=1)
    s.add_argument("--bambini", type=int, nargs="*", metavar="ETÀ", help="età dei bambini")
    s.add_argument("--classe", choices=list(CABIN_CLASSES), default="economy")
    s.add_argument("--diretti", action="store_true", help="solo voli diretti")
    s.add_argument("--prezzo-max", type=float)
    s.add_argument("--ordina", choices=["best", "cheapest", "fastest"], default="best")
    s.add_argument("-n", "--limite", type=int, default=10)
    s.add_argument("--link", action="store_true", help="mostra il link di prenotazione")
    s.add_argument("--attesa", type=float, default=60, help="secondi max di polling")
    s.set_defaults(func=cmd_cerca)

    s = sub.add_parser("mese", parents=[common], help="prezzi più bassi di un mese (cache)")
    s.add_argument("da", help="origine")
    s.add_argument("a", help="destinazione, oppure 'ovunque'")
    s.add_argument("mese", help="AAAA-MM")
    s.add_argument("--diretti", action="store_true")
    s.add_argument("-n", "--limite", type=int, default=20)
    s.set_defaults(func=cmd_mese)

    s = sub.add_parser("valute", parents=[common], help="elenca le valute supportate")
    s.set_defaults(func=cmd_valute)
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.func(args)
    except SkyscannerError as e:
        print(f"Errore: {e}", file=sys.stderr)
        return 2
    except ValueError as e:
        print(f"Errore: {e}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
