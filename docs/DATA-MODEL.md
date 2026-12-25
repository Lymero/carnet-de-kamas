# Data model

## The data file

Everything the app stores is in one file, `carnet.json`, pretty-printed so it can be read and
diffed:

```json
{
  "version": 1,
  "trades": {
    "s001": { "date": "2026-08-20", "item": "Ceinture du Minotot", "cat": "craft", "cost": 173796, "...": "..." }
  },
  "prices": { "13157": 12500 }
}
```

- `trades`: one document per trade, keyed by id (see below).
- `prices`: ingredient id → last unit price typed in the recipe helper, in kamas. Each save
  merges only the prices that changed.
- `version`: the file format, currently 1. A file from a newer version, or one that is not
  valid JSON, is refused and left untouched.

**Location.** The desktop app (`src-tauri/src/lib.rs`) uses `$CARNET_DATA` if set, else the
per-user application data folder: `%APPDATA%\Carnet de Kamas` on Windows,
`~/Library/Application Support/Carnet de Kamas` on macOS, `$XDG_DATA_HOME/carnet-de-kamas`
(default `~/.local/share/carnet-de-kamas`) on Linux. The local server (`server/paths.js`) uses
`--data` or `$CARNET_DATA` if given, else `data/carnet.json` next to the app when that `data`
folder exists (portable mode), else the same per-user folder.

**Writing** (`src/js/data/data-file.js`, the same code in both hosts): the file is read once;
every change is applied to a copy, and the whole file is replaced atomically (temporary file,
fsync, rename), one change at a time. Each start first copies the previous file to
`carnet.backup.json` next to it. The desktop app also copies it, the first time a given version
opens it, to `carnet.before-<version>.backup.json`, which is never overwritten: after an update,
the file exactly as the previous version left it stays there, even once the new version has
started several times. Only the copies of the 3 most recent versions are kept (always
including the running version's); older ones are deleted. The local server also checks the shape of what it receives
(ids, a JSON object per trade, whole non-negative prices); the field-level rules are
`validateTrade`'s, applied in the page.

## Trades

| Field           | Type                                          | Required           | Meaning                                                                                |
| --------------- | --------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------- |
| `date`          | `"YYYY-MM-DD"`                                | yes                | Day the item was crafted or bought.                                                    |
| `item`          | string                                        | yes                | Item name, normally the French in-game name.                                           |
| `cat`           | `"craft"` \| `"resale"`                       | yes                | _Craft_ or _Achat_ (bought, forged or not).                                            |
| `cost`          | integer ≥ 0                                   | yes                | Kamas invested, including runes for FM.                                                |
| `expected`      | integer ≥ 0                                   | yes                | Planned sale price.                                                                    |
| `sold`          | boolean                                       | yes                | Sold or still listed.                                                                  |
| `soldPrice`     | integer \| null                               | when sold          | Real sale price.                                                                       |
| `soldDate`      | `"YYYY-MM-DD"` \| null                        | no                 | Sale day; null for rows imported from the old sheet.                                   |
| `hdvTax`        | `2` \| `1` \| `0`                             | no                 | Auction-house tax in % (listed, price updated before Dofus 3.8, none).                 |
| `repriced`      | `true`                                        | no                 | Listed at `expected`, then its price was updated to `soldPrice`; only with `hdvTax` 2. |
| `recipe`        | `[ingredientId, quantity, unitPrice\|null][]` | no                 | Ingredient breakdown at the time of the craft.                                         |
| `runes`         | integer                                       | no                 | Runes / forgemagie spend included in `cost`.                                           |
| `fmSessions`    | `{date, amount}[]`                            | no                 | How `runes` was spent, one entry per sitting; they add up to `runes`.                  |
| `qty`           | integer 2–9999                                | no                 | Items in the lot (×10 crafts); absent means 1.                                         |
| `source`        | `"sheet"`                                     | no                 | Set on rows imported from a spreadsheet.                                               |
| `schemaVersion` | integer                                       | written by the app | Currently `1`.                                                                         |
| `updatedAt`     | ISO timestamp                                 | written by the app | Last write.                                                                            |

Ids: `s001`…`s033` for the rows imported at set-up; new trades use `t<time><random>`.

**Derived values (never stored):** price = `sold ? soldPrice : expected`;
tax = round(price × `hdvTax` / 100) (`auctionTax`; rates in `HDV_TAX`, `config.js`; absent = 0).
With `repriced`, tax = 2 % of `expected` plus the price change (`priceChangeTax`): 2 % of the new
price when it was lowered, 2 % of the increase when it was raised;
profit = price − cost − tax; margin % = profit / cost. Amounts are for the whole lot. See `src/js/domain/trade.js`. The tax is
derived rather than stored, so it follows any change of price.

**FM sessions** (`src/js/domain/fm.js`): `runes` is always the whole FM cost. `fmSessions` is written
once a session is added or removed in _En cours_; `cost` and `runes` then change by the session's
amount. Until then, FM recorded with the trade counts as one session, on the trade's date.

**Partial sales** (`splitSale`): selling some items of a lot writes them as a new sold trade and
keeps the rest, still for sale, under the original id. `cost`, `expected`, `runes`, FM sessions and recipe
quantities are shared in proportion to the items; the rest gets what the sold part leaves, so the
two add up to the original amounts. The sold part is written first and removed again if the rest
cannot be written.

**Validation on write** (`validateTrade`, the same rules for the form, edits, sales and imports):
`item` is non-empty and at most 200 characters; `date` and `soldDate` are real calendar days;
`soldDate`, when known, is not before `date`; amounts are whole and non-negative; `qty`, when
present, is a whole number from 1 to 9999.

**Reading** (`normalizeTrade`): stored documents are treated as untrusted. Missing or malformed
fields get safe defaults (an invalid `date` becomes `1970-01-01`, an invalid `soldDate` becomes
null), malformed `recipe` lines are dropped, a non-numeric `runes` or non-string `source` is
ignored, `fmSessions` that are malformed or do not add up to `runes` are dropped, and a `qty` that is not a whole number from 2 to 9999 is dropped. Unknown fields are kept, so a newer version's documents survive an edit by an older one.

**Compatibility:** because of that defensive reading, documents written before `schemaVersion`
existed still load. When the shape changes, bump `SCHEMA_VERSION` in `config.js`, keep
`normalizeTrade` able to read the old shape, and note it in `CHANGELOG.md`.

## Item catalog (`src/data/dofus-data.json`)

Generated by `scripts/build_catalog.py`; read-only at runtime.

```json
{
  "types": ["Amulette", "Anneau", "..."],
  "items": [[13131, "Cape d'Ogivol", 186, 20], "..."],
  "recipes": { "13131": [[9281, 1], [14928, 3], "..."] }
}
```

- `items[i] = [id, name, level, index into types]`, sorted by name; ~11,000 items.
- `recipes[resultId] = [[ingredientId, quantity], ...]`; ~4,500 recipes.
- Ingredient ids are item ids, so their names come from `items`.
- The file has one item or recipe per line, so regenerating it gives a readable git diff.

## Spreadsheet export (`toTsv`)

Tab-separated, oldest first, with this header:

```
Date | Item | Catégorie | Investissement | Vente potentielle | Bénéfice | Bénéfice % | Vendu ? | Prix de vente | Date de vente | Taxe HDV
```

The first eight columns are the original spreadsheet's, so old and new pastes import the same
way. _Bénéfice_ is realised for sold rows and expected otherwise, after the tax. _Taxe HDV_ is the
rate (`2 %`, `1 %`, `0 %`), or `2 % + prix modifié` for a `repriced` trade; on import a ticked box (`TRUE`, `VRAI`…) also means 2 %. _Prix de vente_ and _Date de vente_ are empty for unsold rows. `parseSheetPaste` reads all of them back, so an export
re-imports without loss except for `recipe`, `runes`, `fmSessions` and `updatedAt`. An item name that
starts like a formula (`=`, `+`, `-`, `@`) is exported behind an apostrophe, which the import removes.
