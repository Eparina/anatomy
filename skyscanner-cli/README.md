# skyscanner-cli

A command-line tool for searching flights through the official **Skyscanner Travel API v3**
(the Partners API). Python ≥ 3.9 with no external dependencies.

> It uses the official API rather than the mobile app, because Skyscanner's terms
> forbid scraping the app or the website. You need an API key from the
> [Skyscanner Partners programme](https://www.partners.skyscanner.net/product/travel-api).

## Installation

```bash
cd skyscanner-cli
pip install .            # installs the `skyscanner` command
# or, without installing:
python3 -m skyscanner_cli --help
```

```bash
export SKYSCANNER_API_KEY="your-key"
# optional (these are the defaults):
export SKYSCANNER_MARKET=IT SKYSCANNER_LOCALE=it-IT SKYSCANNER_CURRENCY=EUR
```

## Commands

| Command | What it does | API endpoint |
|---|---|---|
| `luoghi <termine>` | finds cities and airports, with their IATA codes | `autosuggest/flights` |
| `cerca <da> <a> <data>` | real-time prices (create + poll) | `flights/live/search` |
| `mese <da> <a\|ovunque> <AAAA-MM>` | cheapest cached prices for a month | `flights/indicative/search` |
| `valute` | lists supported currencies | `culture/currencies` |

Places can be given as an IATA code (`FCO`, `LON`) or as a name (`Roma`); names are
resolved through autosuggest.

### Examples

```bash
skyscanner luoghi Barcellona
skyscanner cerca FCO BCN 2026-12-20 -r 2026-12-27 --adulti 2 --diretti --link
skyscanner cerca Milano Londra 2027-01-10 --classe business --ordina fastest -n 5
skyscanner cerca FCO JFK 2027-02-01 --prezzo-max 500 --json | jq '.[0]'
skyscanner mese FCO ovunque 2027-03 --diretti      # where can I go cheaply in March?
```

`cerca` options: `--ritorno/-r`, `--adulti`, `--bambini 4 9` (children's ages),
`--classe economy|premium|business|first`, `--diretti`, `--prezzo-max`,
`--ordina best|cheapest|fastest`, `-n/--limite`, `--link`, `--attesa` (seconds of polling).
Every command accepts `--json`, `--api-key`, `--mercato`, `--lingua` and `--valuta`.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

The tests run against a local fake server that mimics the API's responses, so they
need neither a key nor a network connection.
