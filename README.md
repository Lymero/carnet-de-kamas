# Carnet de Kamas

A tracker for Dofus crafting/forgemagie and resale profits. It replaces a manually
maintained spreadsheet with:

- **Quick entry** with item-name autocomplete (your own items first, then the full game catalog).
- **Recipe cost helper**: pick a craftable item, enter unit prices once (they are remembered),
  add runes/FM spend, and the investment is computed for you.
- **En cours**: what you have listed at the HDV, with how long each item has been for sale, sortable.
- **Historique**: every trade, searchable, filterable (the funnel button shows the filters) and
  sortable, with totals.
- **Analyse**: craft vs. resale, realised profit per month, results per item.
- **Spreadsheet import/export** by copy-paste, so old data comes in and backups go out.

The interface is in French, as are the item names; code and docs are in English.

## Installing it

Download the installer for your system from the
[latest release](https://github.com/Lymero/carnet-de-kamas/releases/latest) and run it:

- **Windows**: `Carnet de Kamas_<version>_x64-setup.exe` (or the `.msi`). Windows SmartScreen may
  warn that the publisher is unknown: _Informations complémentaires_ › _Exécuter quand même_.
- **macOS**: no new versions for now. The last one is the `.dmg` of
  [3.8.1](https://github.com/Lymero/carnet-de-kamas/releases/tag/v3.8.1). The first time, macOS refuses an app from an unidentified developer:
  open _Réglages Système_ › _Confidentialité et sécurité_ and click _Ouvrir quand même_.
- **Linux**: the `.AppImage` (make it executable, then run it) or the `.deb`.

Nothing else is needed: the app opens in its own window. The warnings come from the installers
not being signed with a paid certificate.

**Updates.** At each start the app checks for a newer release. When there is one, the header
shows _Version X.Y.Z disponible_ with a _Mettre à jour_ button: it downloads the new version,
checks its signature, installs it and restarts the app. Your data file is not touched. If the
check fails (offline), the app works as usual. Versions before 3.2.0 cannot update themselves:
install the next one by hand once.

**Your data** is one file, `carnet.json`, in your per-user folder: `%APPDATA%\Carnet de Kamas\`
on Windows, `~/Library/Application Support/Carnet de Kamas/` on macOS,
`~/.local/share/carnet-de-kamas/` on Linux. Hover the app's name (top left) to see the exact
path.

- One readable JSON file with every trade and remembered price (format in
  [docs/DATA-MODEL.md](docs/DATA-MODEL.md)). Copy it to back up; replace it, with the app
  closed, to restore.
- Each start copies the previous file to `carnet.backup.json` next to it. The desktop app
  also keeps, after each update, the file as the previous version left it
  (`carnet.before-<version>.backup.json`), never overwritten; the last 3 versions' copies are
  kept.
- Writes are atomic: a crash or power cut cannot leave a half-written file.
- It never leaves your computer. Updating or uninstalling the app does not touch it: installing
  a new version over the old one keeps it, and the Windows uninstaller's "delete application
  data" box only removes the window's own cache, not this folder.

## Using it

**Add a trade.** Fill the left form. Amounts accept `250k`, `1.8m`, `1 850 000`, `1,850,000.00`.

**Calculate in any amount field.** Type `1.2m + 350k + 80k` (craft + FM + extras), `3 x 450k`,
`(2.6m - 100k) / 2`: operators `+ - * /` (also `x`, `×`, `÷`) and parentheses. The result shows
under the field while you type and replaces the calculation when you leave the field. Amounts
can be short: `250k`, `1.8m`, or `6m5` for 6 500 000.

**Auction-house tax.** Pick the _Taxe HDV_ paid on the trade: **2 %** when the item is put up
for sale (the default), or none. That share of the price is deducted from the profit: of the
planned price until the item sells, then of the real sale price. The form remembers your last
choice, and the tax can be changed when recording the sale (_Vendu_) or in the edit dialog.

If you updated the price at the HDV, pick **2 % + prix modifié** there. _Vente prévue_ is then the
price you first listed at and _Vendu à_ the new one. On top of the 2 % of the first price, lowering
it costs 2 % of the new price, and raising it costs 2 % of the increase only. Trades recorded with
the 1 % rate from before Dofus 3.8 keep it, and those recorded before this option have no tax.

**Price a craft.** Pick a craftable item with type _Craft_ and enter unit prices in the list that
the button in _Recette_ opens (under the name, it says how many have no price yet): they fill the
recipe's cost. Typing that cost by hand stops the auto-fill; _Utiliser le coût calculé_ turns it
back on. To craft several at once, set _Quantité_ next to the item (e.g. 10): ingredient
quantities, the recipe's cost and the planned sale are multiplied, while unit prices stay per
unit.

Forgemagie has its own _FM_ line, 0 unless you type its cost there, for the whole operation (it is
not multiplied by _Quantité_), or click the calculator in the field and fill _Avant_ / _Après_:
your kamas and the value of your runes before and after forging. What you spent, (kamas + runes
before) − (kamas + runes after), shown as you type, becomes the FM cost. The investment is the
recipe's cost plus FM, shown under them. The FM cost recorded with each trade shows in
_Historique_ (_dont FM_, part of _Investi_) and in _Analyse_.

**Price a bought item.** Type _Achat_ is for any item you did not craft, forged or not.
It has a _Prix d'achat_ instead of a recipe, and the same _FM_ line: the investment is the two
added up. Without FM, leave it at 0.

**Investment from chat screenshots.** Copy a screenshot of the game chat and paste it anywhere in
the app (Ctrl+V), drop it on the form, or use _Captures_. The purchase lines (`10 x [Griffe de
Buboxor] (228 223 kamas)`) are read on your computer, with no internet connection. With a craft's
recipe shown, the lots bought fill the ingredients' unit prices (paid ÷ bought), and the recipe's
cost follows; otherwise their total goes straight into _Recette_ or _Prix d'achat_. Paste the next
screenshot to add it (up to 10); lines repeated where two screenshots overlap are left out. Other
chat lines are ignored.

To double-check, _Vérifier (N)_ shows every line as its picture from the screenshot, in a list you
can edit: _à vérifier_ marks an unsure reading, _manquante ?_ a line the reader missed and
_doublon ?_ a probable repeat. _Utiliser_ puts the corrected sum in the field. Typing
another cost or adding the trade forgets the screenshots.

**Forge an item in several sessions.** _En cours_ → _FM_ on its row lists the sessions recorded, each
with its date, and adds one: type what it cost, or fill _Avant_ / _Après_ for that session only, so
what you earn or spend between two sessions does not count. The item's FM, investment and profit
follow. FM typed when you added the item is its first session. ✕ removes a session.

**Record a sale.** _En cours_ → _Vendu_ → confirm the real price and date. The profit, after tax,
shows before you confirm, and _Annuler_ in the message that follows puts the item back for sale.

**Fix or delete.** Click any row to edit it. After a delete, _Annuler_ in the message puts the trade back. Leaving the
sale date empty means "unknown". Typing a sale price or date ticks _Vendu_ for you.

**Read the totals.** Under _Historique_, the sold trades and the ones still for sale have a line of
totals each: what you earned, and in grey, what you plan to.

**Light or dark.** The app follows your system's theme until you use the button at the top right.
Going back to the system's theme with it makes the app follow the system again.

**Do it again.** _Refaire_ on an _En cours_ row (↻ in _Historique_) fills the form from that
trade: same item, type, planned price and tax, dated today. A craft keeps its number of crafts
and FM cost; ingredients take the remembered prices.

**Import old rows.** _Historique_ → _Importer depuis Sheets_, then paste cells copied from the
sheet. The preview says how many rows are new, already present, sold, or unreadable:

- A row counts as sold only when its _Vendu ?_ cell is ticked (`TRUE`, `VRAI`, `oui`, `x`…).
- A row matching an existing trade (same date and investment) is skipped. Each existing trade
  matches one pasted row at most, so two identical crafts made the same day both import.
- Dates must exist and be day-first or ISO (`20/08/2026`, `2026-08-20`); others are rejected.

**Back up.** _Historique_ → _Copier en tableau_, then paste into any spreadsheet. The columns
are the original sheet's plus _Prix de vente_, _Date de vente_ and _Taxe HDV_, so pasting the
backup into _Importer depuis Sheets_ restores every figure (recipe breakdowns are not
included). If the clipboard is blocked, the text opens in a dialog to copy by hand.

## Running it in a browser instead

From a copy of this repository, with [Node.js](https://nodejs.org/) 22 or newer:

```bash
npm start
```

Then open **http://localhost:8000** and leave the terminal open (Ctrl+C stops it). Options:
`npm start -- --port 8080`, `npm start -- --data D:/kamas/carnet.json`. The local server keeps
the same data file as the desktop app, in the same place, except in "portable mode": when a
`data` folder sits next to the app (as in a project folder used this way before), the data goes
to `data/carnet.json`. The terminal prints the path. Several tabs can be open at once; a change
in one appears in the others. Don't run the desktop app and the server on the same file at the
same time: each would overwrite the other's changes.

The server has no dependencies, only answers this computer (127.0.0.1) and refuses requests
from other web sites. Served any other way (a plain file server, for example), the page keeps
data in memory only, and the status line says so.

## Project layout

```
carnet-de-kamas/
├── README.md, CHANGELOG.md
├── package.json            npm scripts (see Development) and pinned dev tools
├── eslint.config.js        lint rules (undefined names, unused code)
├── jsconfig.json           type checking of the JSDoc annotations
├── playwright.config.js    browser tests (tests/e2e/)
├── playwright.desktop.config.js  tests of the built desktop app (tests/desktop/)
├── .prettierrc.json        formatting (Prettier); .editorconfig for editors
├── .github/workflows/      CI on every push; a release for every new version
├── docs/
│   ├── ARCHITECTURE.md     layers, data flow, design decisions
│   └── DATA-MODEL.md       data file, validation, catalog format
├── src/                    the app itself (shown by the desktop shell or a browser)
│   ├── index.html          static shell
│   ├── css/app.css         design tokens + styles (light & dark)
│   ├── fonts/              Barlow and Barlow Condensed (SIL Open Font License)
│   ├── data/dofus-data.json item catalog (generated)
│   └── js/
│       ├── main.js         bootstrap and wiring
│       ├── config.js       constants
│       ├── state.js        observable app state
│       ├── actions.js      every user change (validate → store)
│       ├── router.js       #en-cours / #historique / #analyse
│       ├── domain/         pure logic: trade, kamas, dates, stats, sheet-io, text
│       ├── data/           catalog, stores, the data file and its desktop access
│       └── ui/             DOM: form, autocomplete, summary, chart, dialogs, views/
├── src-tauri/              the desktop shell (Tauri, Rust): window, data file, updates, installers
├── server/                 the local server for browsers (npm start), no dependencies
│   ├── main.js             command line: port, data file
│   ├── app.js              serves src/ and the data API (/api/...)
│   ├── node-file.js        the data file on disk: atomic writes, backup
│   └── paths.js            default data location (portable or per-user)
├── scripts/
│   ├── build_catalog.py    regenerates src/data/dofus-data.json from game data
│   ├── render-icon.js      regenerates the app icons from src-tauri/icons/app-icon.svg
│   ├── updater-manifest.js writes a release's update feed (latest.json)
│   └── updater-signature.js checks an installer's update signature
├── data/                   portable-mode data file (git-ignored)
└── tests/                  node:test suites (*.test.js), the catalog script test (test_*.py)
    ├── e2e/                Playwright tests of the page (*.spec.js) and their fixtures
    └── desktop/            tests of the built desktop app and of its installer (Windows)
```

## Development

Requirements: Node.js ≥ 22, Python 3 (catalog build and its test), Google Chrome (browser
tests), and for the desktop app [Rust](https://rustup.rs) plus the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) of your system. The web app has
no runtime dependencies and no build step: the desktop shell and browsers load the ES modules
in `src/` directly. The dev tools (ESLint, Prettier, TypeScript for type checking, Playwright,
the Tauri CLI) are pinned in `package-lock.json`, the Rust crates in `src-tauri/Cargo.lock`.

```bash
npm ci                   # install the pinned dev tools and enable the git hooks
npm run desktop          # the desktop app in a development window
npm start                # or the app in a browser, at http://localhost:8000
npm run check            # format check, lint, type check, JS and Python tests
npm run check:all        # everything, including Rust and the browser tests
```

| Script                  | What it does                                                        |
| ----------------------- | ------------------------------------------------------------------- |
| `npm run desktop`       | `tauri dev`: the desktop app, on the data file in your user folder. |
| `npm start`             | The local server (`server/main.js`): the app plus its data API.     |
| `npm run check`         | The five scripts below, from `format` to `test:py`.                 |
| `npm run format`        | Rewrites files with Prettier (`format:check` only verifies).        |
| `npm run lint`          | ESLint.                                                             |
| `npm run typecheck`     | `tsc` over `src/js` using the JSDoc types; emits nothing.           |
| `npm test`              | `node:test` suites in `tests/*.test.js`.                            |
| `npm run test:py`       | `unittest` for `scripts/build_catalog.py`.                          |
| `npm run check:rust`    | `cargo fmt --check`, `clippy -D warnings` and `cargo test`.         |
| `npm run test:coverage` | JS tests with coverage; fails under 90 % lines / 85 % branches.     |
| `npm run test:e2e`      | Playwright tests in `tests/e2e/` against the served page.           |
| `npm run build:desktop` | `tauri build`: the app and its installers, in `src-tauri/target/`.  |
| `npm run test:desktop`  | The built app driven through WebView2 (Windows; build it first).    |
| `npm run test:update`   | Installs the previous release and updates it (Windows, CI only).    |
| `npm run check:all`     | `check`, `check:rust`, `test:coverage` and `test:e2e`.              |
| `npm run icons`         | Regenerates the icons from `src-tauri/icons/app-icon.svg`.          |
| `npm run build:catalog` | Regenerates the item catalog (see below).                           |

CI runs `check` and `test:coverage` on Node 22 and 24, `test:e2e`, and on Windows `check:rust`, a
build of the installer, `test:update` and `test:desktop`, for every push to `main` and every pull
request. Failed browser and desktop runs upload the Playwright report and traces. `test:update` runs
in CI only, because it replaces the installed app and its data: it installs the previous release,
updates it with the new installer and checks that the app opens with its data intact.

`npm run desktop` and the built app use the data file in your user folder. To try something on
a copy, set `CARNET_DATA` to another file first.

### Automatic checks

`npm ci` (or `npm install`) points git at the hooks in `.githooks/`:

- **pre-commit** runs `npm run check` (a few seconds);
- **pre-push** runs `npm run check:all`, the Rust and browser tests included.

A failing check stops the commit or push. To skip once in an emergency, use `--no-verify`; CI
still runs everything. The hooks check the working tree, so stash unrelated edits before a
partial commit.

### Conventions

- `domain/` is pure: no DOM, no network, no globals. It is what the tests cover.
- UI modules never write to storage; they call `actions`, which validate and persist.
  The store's snapshot then updates `state`, which re-renders the UI (one-way flow).
- Stored data is untrusted: `normalizeTrade` checks every field's type and shape, and every
  string that reaches `innerHTML` also goes through `escapeHtml` (`esc`).
- Amounts are whole kamas (`number`), dates are ISO strings (`YYYY-MM-DD`) of real calendar days.
- User-facing text is French; identifiers, comments and docs are English.
- Public functions carry JSDoc types, checked by `npm run typecheck`.
- Formatting is Prettier's (120 columns) and `rustfmt`'s; don't hand-format.
- `npm run check` must pass before committing (the pre-commit hook enforces it), and
  `npm run check:all` before pushing.

### Updating the item catalog

After a game update, download `dofus.sqlite` from
[ledouxm/dofus-sqlite releases](https://github.com/ledouxm/dofus-sqlite/releases) (keep it out
of the repository; `*.sqlite` is git-ignored) and run:

```bash
npm run build:catalog -- path/to/dofus.sqlite
```

The output has one item or recipe per line, so the commit diff lists what the game update changed.
See the docstring in `scripts/build_catalog.py` for what is included and how recipes are read.

### Making a release

1. Move the _Unreleased_ entries of `CHANGELOG.md` under a new `## X.Y.Z (date)` heading, and set
   the same `version` in `package.json` (the desktop app takes its version from it).
2. Merge that into `main`. Once CI has passed there, _Start a release_
   (`.github/workflows/start-release.yml`) creates the `vX.Y.Z` tag and starts the next step. A merge
   that keeps the version releases nothing, so small changes can wait under _Unreleased_.
3. The _Release_ workflow (`.github/workflows/release.yml`) checks that the tag, `package.json`
   and `CHANGELOG.md` agree and runs the checks and browser tests. At the same time, it builds the
   installers on Windows and Linux, and runs `test:desktop` on the Windows app. It goes on only if
   all of that succeeds.
4. It then waits for your approval: open the run on GitHub, from a phone if you like, then _Review
   deployments_ › _release_ › _Approve and deploy_.
5. It signs the updates, writes the update feed (`latest.json`, built by
   `scripts/updater-manifest.js`), checks the Windows installer's signature and tries it as an update
   of the previous release (`test:update`), and publishes everything with that version's CHANGELOG
   section as notes. Installed apps then offer the update.

The approval comes from the _Required reviewers_ of the `release` environment (_Settings_ ›
_Environments_). Without one, a merge does not start a release: _Start a release_ fails and says so,
because nothing would wait for a yes before publishing. To start one by hand, use _Actions_ ›
_Start a release_ › _Run workflow_, or push the tag from a computer:
`git tag -a vX.Y.Z -m "Carnet de Kamas X.Y.Z" && git push origin vX.Y.Z`. A published release and its
tag are locked, so never create the tag with a temporary release.

A pull request that changes the release files rehearses all this on both systems, with a
throwaway key, and publishes nothing.

**The updater key.** Installed apps only accept updates signed with the key whose public half is
`plugins.updater.pubkey` in `src-tauri/tauri.conf.json`, and whose signature names the version
announced (`requireSignedVersion`). The private half is the secret `TAURI_SIGNING_PRIVATE_KEY`; it
has no password, so `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` is not needed. Only the workflow's `sign`
job reads it, and it runs no code from the app's dependencies except the Tauri CLI. Keep the secret
in the `release` environment (Settings › Environments), limited to `v*` tags and with yourself as
required reviewer, rather than in the repository's own secrets, which any workflow can read. The
workflow refuses to sign without it. Keep a copy of the private key somewhere safe and never commit
it: if it is lost, a new keypair is needed, and apps installed with the old public key can no longer
update themselves (they need one manual install). To make a new one: `npx tauri signer generate -w
~/.tauri/carnet-de-kamas.key`, put the `.pub` file's content in `tauri.conf.json`, and the private
key's content in the secret. Local builds (`npm run build:desktop`) do not sign and need no key:
only the release workflow turns on the updater artifacts (`src-tauri/tauri.release.conf.json`).

## Limits

- **No live HDV prices.** Ankama publishes no market API, and tools that read the game
  client break the terms of use. Prices are what you type; unit prices are remembered.
- **Recipes come from data-mined game files.** Check quantities the first time you use a recipe.
  `src/data/dofus-data.json` is derived from Ankama's game client.
- Rows imported from the old spreadsheet have no sale date; they count in the month of the trade date.
