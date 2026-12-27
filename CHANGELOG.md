# Changelog

## 3.8.4 (2026-12-27)

### Changed

- **The recipe recorded with a craft is a table** when you edit it: a line per ingredient, with its
  quantity, unit price and total, then the FM.
- **The buttons of the edit window stay in view** when it is taller than the app's window.

## 3.8.3 (2026-12-27)

Nothing changes in the app itself: this version is the first one made by the new release process.

### Changed

- **The Windows app is tested on GitHub before each release**: opening your data, saving, and
  restarting are checked in the real app, not only in a browser.

## 3.8.2 (2026-12-27)

### Changed

- **The top right corner is quiet when all is well**: the number of trades (already on the _Historique_
  tab) and _enregistré sur ce PC_ are gone. Problems with saving or loading still show there. Hover the
  app's name to see where the data file is.
- **No new macOS versions for now.** The app keeps working on a Mac, but stays at 3.8.1.

### Fixed

- **Messages in the header line up with the theme button**, and go under the title in a narrow window
  instead of pushing the button out of its corner.

## 3.8.1 (2026-12-26)

### Changed

- **The ingredients and the FM calculation stay open** in _Nouvelle opération_ when you click elsewhere.
  Their button closes them, and the form still starts folded for the next item.

### Fixed

- **_Déjà vendu_ is ticked only by its box and its text**, not by the empty space on the rest of the
  line. Same for _Vendu_ when editing.
- **A long recipe no longer spills over _Bénéfice prévu_ and _Ajouter_**: with the ingredients open, the
  FM and _Vente prévue_ lines were drawn on top of them.
- **Putting back a removed FM session restores the investment exactly**, even when it had been edited to
  less than the FM.

## 3.8.0 (2026-12-25)

### Changed

- **Updates must carry a signed version number**: the app refuses an older installer presented as a
  new version, even one signed with the right key.
- **Copied rows are safe to paste**: _Copier en tableau_ puts an apostrophe before an item name that
  a spreadsheet would run as a formula (`=…`). _Importer depuis Sheets_ takes it off again.
- **The browser version refuses to be shown inside another site**, and gets the same content security
  policy as the desktop app.
- **Imports are saved in one go**: hundreds of rows take a moment instead of many seconds, and an import
  that fails saves nothing, so it can simply be tried again.
- **Historique shows 100 rows at a time**, with _Afficher la suite_ for more, so searching a long history
  stays quick. The totals, the search and _Copier en tableau_ still cover every row.

### Fixed

- **One damaged entry in the data file no longer hides the others**: it shows as _(sans nom)_, to
  correct or delete.
- **Huge screenshots are scaled down before they are read**, instead of filling the memory.
- **_Refaire_ uses a quantity corrected since**: after changing a ×10 craft to 5, it still filled in 10.

## 3.7.0 (2026-12-24)

### Added

- **Forge an item in several sessions**: the _FM_ button on an _En cours_ row lists its FM sessions and
  adds one, with its own date and its own cost or before / after calculation. The item's FM,
  investment and profit follow. FM already recorded counts as the first session, and existing trades
  keep their figures.

### Fixed

- **Fields side by side have the same height**: the date boxes were slightly taller than the lists and
  the amounts next to them, in every form.

## 3.6.0 (2026-12-24)

### Added

- **See the profit before confirming a sale**: the _Vendu_ form shows it, after tax, as you type the
  price, the quantity or the tax. After the sale, _Annuler_ in the message puts the item back for
  sale, including when only part of a lot was sold.
- **Light / dark button** at the top right. The app still follows the system's theme until you use it.
- **Profit in kamas in _En cours_**, next to the margin; the list can be sorted by it.
- **Refused fields are outlined in red**, and the first one is selected, in every form.

### Changed

- **New _Nouvelle opération_ form**: the amounts read as one sum, top to bottom in a single column.
  _Recette_ (a craft) or _Prix d'achat_ (a bought item) plus _FM_, which is 0 unless you type it,
  make the _Investissement_, and the planned sale comes under it. A craft outside the catalog can
  have FM too.
- **_Quantité_ sits next to the item**, and _Captures_ at the top of the form, for both types.
- **A button in the _Recette_ and _FM_ fields opens their details** right under them: the ingredients,
  or the before / after calculator. Closed, _Recette_ still says how many ingredients have no price.
- **The cost of a craft is filled as soon as you pick the item**, from the ingredient prices
  remembered. The computed cost is only repeated when you typed another one.
- **A cost is required even when there is FM**; type 0 for something that cost nothing.
- **_Ajouter_ stays in view**: with a long recipe open, the fields of the form scroll while the
  expected profit and the button stay at the bottom.
- **Tighter _En cours_ list**: one header over the columns instead of labels on every row, so about
  ten items fit in the window instead of seven. Click a header to sort.
- **Real and planned profit are apart in _Historique_**: trades still for sale show their planned
  sale and profit in grey, and have their own line of totals. The headers and totals stay in view
  while you scroll.

### Fixed

- **A sale price typed in the edit dialog is no longer lost** when _Vendu_ is not ticked: typing a
  sale price or date ticks it. Unticking it empties both.

## 3.5.0 (2026-12-23)

### Added

- **FM on bought items**: a bought item has its own _FM_ box, next to its _Prix d'achat_, and the
  investment is the two added up. The FM cost shows in _En cours_, _Historique_ and _Analyse_, as
  for crafts.

### Changed

- **The types are now _Craft_ and _Achat_** (they were _Craft / FM_ and _Achat / revente_): they say
  how you got the item, and either can have an FM cost. Trades already recorded and tables already
  exported are read as before.
- **The type you click stays**: once you have chosen a type for an entry, picking an item no longer
  changes it to the one used last time.
- **Price updates at the HDV follow Dofus 3.8**: the 1 % choice is replaced by _2 % + prix
  modifié_, in the sale form and the edit dialog. The 2 % listing tax is counted on the planned
  price, then lowering the price costs 2 % of the new price, and raising it costs 2 % of the
  increase only. Trades already recorded at 1 % keep that rate and their profit.

## 3.4.2 (2026-11-22)

### Fixed

- **Recipe prices from pasted purchases**: lot sizes are read correctly when the screenshot
  shows the chat timestamps, whole or cut on the left (`[13:54]`, `3:54]`, a lone `]`). The
  timestamp's bracket could be read as a 1 stuck to the lot size (`110 x` instead of `10 x`),
  so ingredients bought in lots got a unit price several times too low. Prices whose "kamas" is
  cut off by the screenshot's right edge are read too.
- **Check the lot sizes**: _Vérifier_ now shows each lot's quantity, which you can correct.
  An unusual lot size is flagged _à vérifier_.
- **Emptied price fields**: emptying an ingredient's unit price in the recipe now leaves it
  without a price, instead of still counting the price remembered from earlier trades.

## 3.4.1 (2026-11-21)

### Changed

- **Newest trades first**: _En cours_ and _Historique_ list the newest trades first by default,
  and trades of the same date are in the order you added them, so a trade you just added is at
  the top. Trades added before this version keep their order among themselves.

## 3.4.0 (2026-11-21)

### Changed

- **Historique filters in use show as chips**: under the toolbar, each filter in use is a chip
  you can click to remove it, even while the filter row is hidden. _Tout effacer_ after the
  chips clears the search and every filter at once, and a × in the search box clears the search.
- **Undo a delete**: _Supprimer_ deletes at once, and the message that follows has an _Annuler_
  button for a few seconds that puts the trade back. No more second click to confirm.
- **Clear the filters from an empty list**: when the search and filters match nothing, the
  message has a _Tout effacer_ button.

### Added

- **Keyboard shortcuts**: `/` jumps to the Historique search, Escape clears it, and `N` jumps to
  the new trade form. They do nothing while you type in a field or a dialog is open.

### Fixed

- The _Investissement_ and _Vente prévue_ fields stay level: the last sale price now shows on
  its own line under both fields instead of stretching the investment field.

## 3.3.0 (2026-11-21)

### Changed

- **Historique filters behind a button**: the type, month and status filters are now hidden
  behind a funnel button next to the search box, so the toolbar fits on one line. The button
  turns gold and shows how many filters are in use, even while they are hidden, and the filter
  row has an _Effacer les filtres_ button.
- **Click an _En cours_ row to edit it**: the _Modifier_ button is gone. Click anywhere on the
  row, or press Enter on it, to open the editor. _Vendu_, _Refaire_ and the sale form keep
  their own clicks.

### Fixed

- Pressing Enter on a focused row no longer also saves the editor it just opened.

## 3.2.0 (2026-11-21)

### Added

- **In-app updates**: the desktop app checks for a new version at start and offers it in the
  header (_Mettre à jour_). It downloads the update, verifies its signature, installs it and
  restarts. Your data file is not touched. This version is the last one to install by hand.
- **Partial sales of a lot**: _Vendu_ asks how many items were sold. Selling part of a lot
  (a ×10 craft, say) splits it: the sold items become a sold trade, and the rest stays in
  _En cours_ with its share of the cost, planned price, FM cost and recipe. The editor has a
  new _Quantité_ field.
- **Prices from your past trades**: picking an item you traded before fills the investment,
  planned sale and number of crafts from its latest trade, and shows its latest sale price
  (and lot size) under the planned sale. Amounts you typed are kept.
- **Refaire**: a button on _En cours_ rows (and ↻ in _Historique_) fills the form from that
  trade, dated today: item, type, planned price, auction tax, and for a craft its number of
  crafts and FM cost, with ingredients at your remembered prices.
- **FM cost in _En cours_**: craft rows show _dont FM_ under the invested amount, as in
  _Historique_.

### Fixed

- Coming back to the item field right after leaving it no longer closes its suggestions, so
  Enter picks the item instead of adding the trade.

## 3.1.0 (2026-11-19)

### Nouveautés

- **Achats depuis des captures d'écran** : colle (Ctrl+V), dépose ou choisis des captures du
  chat du jeu, et l'appli lit les lignes d'achat. Avec une recette affichée, elles remplissent
  les prix unitaires des ingrédients ; sinon, leur total remplit l'investissement. La lecture
  se fait sur l'ordinateur, sans connexion. Un bouton montre les lignes lues pour les vérifier
  et les corriger.
- **Nombre de crafts** : crafte 10 objets d'un coup, les quantités, l'investissement et la vente
  prévue sont multipliés.
- **Coût FM par avant / après** : tape tes kamas et la valeur de tes runes avant et après la
  forgemagie, la différence devient le coût FM de l'opération.
- **Coût FM dans l'historique et l'analyse** : colonne _dont FM_ dans _Historique_ et
  _Par objet_, et part de la FM dans le panneau _Craft / FM_.
- **Sauvegardes par version** : après une mise à jour, l'appli de bureau garde le fichier de
  données tel que la version précédente l'a laissé. Les copies des 3 dernières versions sont
  conservées.
- _En cours_ et _Analyse_ > _Par objet_ se trient par n'importe quelle colonne.
- Un bouton à côté de _Nouvelle opération_ vide le formulaire.

### Améliorations

- Les blocs _Recette_ et _FM_ sont repliés par défaut, avec leur sous-total visible.
- Un clic à l'extérieur ferme ce qui est ouvert : fenêtres, blocs _Recette_ et _FM_.
- Les montants s'écrivent en entier avec séparateurs (`100000` → `100 000`), et `6m5` se lit
  6 500 000.
- _Historique_ et _Par objet_ tiennent dans leur carte : montants abrégés (`32,7 M`, le montant
  exact au survol), statut affiché par une pastille de couleur.
- Les badges _Craft/FM_ et _Achat/revente_ ont la même forme.

## 3.0.1 (2026-11-18)

### Fixed

- The 3.0.0 release was published without its installers. This release has them, for Windows,
  macOS and Linux.

## 3.0.0 (2026-11-18)

### Added

- **Desktop app** (Tauri): installers of a few MB for Windows (NSIS and MSI, in French), macOS
  (universal `.dmg`) and Linux (`.AppImage`, `.deb`). No Node.js or browser needed: the app
  opens in its own window and keeps the same data file, in the same per-user folder. A second
  launch focuses the window already open, so the file has a single writer.
- The fonts ship with the app: no request to Google Fonts, and it works offline.
- Tests of the real desktop app (`npm run test:desktop`, Windows), Rust format, lint and unit
  tests (`npm run check:rust`), all run in CI; the release workflow builds the installers for
  the three systems.

### Changed

- The data file's rules live in one module shared by the desktop app and the local server
  (`src/js/data/data-file.js`); only the disk access differs (Rust commands, Node).
- `npm start` still runs the app in a browser, on the same data file.

### Removed

- The Claude artifact mode: its storage, the read-only "viewer" mode and the capability
  detection.
- The zip download with launchers, replaced by the installers, and the server's `--open`
  option.

## 2.2.0 (2026-11-18)

### Added

- **Local mode**: `npm start` (or the launchers below) serves the app at http://localhost:8000
  and saves everything in one JSON file on this computer, with atomic writes, a backup at each
  start, and open tabs kept in sync. The server has no dependencies, only answers this
  computer, and refuses requests from other sites. The claude.ai artifact mode still works.
- **A download to share the app**: each GitHub release has a zip with the app, the server,
  double-click launchers (Windows `.cmd`, macOS/Linux `.command`) and a French install guide
  (`LISEZMOI.txt`). Only Node.js is needed. Launching the app while it already runs just opens
  the browser on it.
- **Calculations in every kamas field**: `1.2m + 350k + 80k`, `3 x 450k`, `(2.6m - 100k) / 2`.
  The result shows under the field while typing and replaces the calculation on leaving it.
- **Taxe HDV** on each trade: 2 % when listed, 1 % when the price was updated, or none. That
  share of the price is deducted from the profit everywhere. It is chosen in the form (2 % by
  default, then the last choice), when recording a sale, or in the edit dialog, and is exported
  and imported as a _Taxe HDV_ column. Existing trades are unchanged.
- Data location: the per-user application folder (`%APPDATA%\Carnet de Kamas` on Windows, and
  the equivalents on macOS and Linux), unless a `data` folder sits next to the app (portable
  mode: an existing project folder keeps its `data/carnet.json`).
- For development: end-to-end browser tests (`npm run test:e2e`, Playwright with the installed
  Chrome); git hooks enabled by `npm install` (`npm run check` before each commit,
  `npm run check:all` before each push); and a release workflow (`npm run build:release`
  builds the download, pushing a `vX.Y.Z` tag publishes it).

### Changed

- `npm start` replaces `npm run serve`, and the server prints its messages in French.

### Fixed

- Thousands in amounts are visible again: they were grouped with a narrow no-break space, which
  the app's font has no glyph for, so `1 850 000` showed as `1850000`.
- Amount fields no longer ask phones for a number pad, which has neither `k`/`m` nor operators.
- On phones, the history and analysis tables no longer widen the whole page: they scroll inside
  their card.

## 2.1.0 (2026-11-18)

Correctness and robustness fixes from a full review, plus project tooling. Stored data is unchanged
and older documents still load.

### Fixed

- Import no longer drops identical trades made the same day: duplicate detection now counts
  occurrences, so each existing trade matches at most one pasted row.
- Remembered prices can no longer be erased: saves merge only the changed prices into
  `settings/prices` instead of replacing the document (which could happen before it had loaded).
- A pasted sheet without a _Vendu ?_ column no longer marks every row as sold.
- Impossible dates (`2026-13-45`, `31/02/2026`) and month-first dates are rejected, on import and
  everywhere else; a sale dated before its trade is refused.
- The backup export re-imports without loss: new _Prix de vente_ and _Date de vente_ columns, and
  _Vente potentielle_ now holds the planned price.
- Stored data is validated when read (`normalizeTrade`), and the two places that put stored values
  into the page unescaped (date cells, recipe quantities) now escape them.
- Error messages in the edit dialog are visible above the dialog instead of dimmed behind it.
- A live update no longer wipes the sale price being typed in _En cours_, nor steals focus from the
  history filters; loading the catalog no longer re-renders the views.
- Start-up: a failing `user` capability no longer disables cloud storage; a start-up error is
  shown instead of an endless "Chargement…"; read-only viewers no longer keep a stale
  "connexion lente" warning; the trades listener recovers when the host drops it (`unavailable`).
- Edit dialog: an unreadable sale price is an error instead of silently becoming the planned price;
  the sale date can be cleared; ticking _Vendu_ fills in price and date; Enter saves.
- An interrupted import resumes exactly after the rows already saved.
- Negative unit prices and rune costs are ignored; recipe inputs are disabled for viewers.
- If the browser blocks the clipboard, the export opens in a dialog to copy by hand.
- Primary buttons meet WCAG AA contrast (accent `#966710`, 4.9:1); the toast is a permanent live
  region, so screen readers announce it; the dialog is labelled by its title.
- `build_catalog.py` no longer crashes printing its summary on non-UTF-8 Windows consoles.

### Changed

- The catalog is written one item or recipe per line (same data), so updates diff cleanly;
  `build_catalog.py` reports skipped recipes, keeps the first of duplicate recipes, and sorts
  deterministically.
- Node.js ≥ 22 (Node 20 reached end of life in April 2026).

### Added

- Type checking of the JSDoc annotations (`npm run typecheck`), Prettier (`npm run format`),
  `.editorconfig`, `.gitattributes`, a fuller `.gitignore`, a committed lockfile, and a CI
  workflow running `npm run check` and coverage on Node 22 and 24.
- Tests for dates, text, state, router, chart, the cloud store (against a fake `db`), import
  resumption, price merging, and the catalog build script (Python). Coverage thresholds:
  90 % lines, 85 % branches.

## 2.0.0 (2026-11-18)

Restructured for maintainability. Same features, same stored data.

- Split the single HTML page into ES modules: `domain/` (pure logic), `data/` (catalog, store),
  `actions.js`, `state.js`, `router.js` and `ui/`.
- Storage behind a `TradeStore` interface with cloud and in-memory implementations;
  transient errors retried with backoff.
- Validation centralised in `validateTrade`; all writes go through `actions.js`.
- Documents now carry `schemaVersion` and `updatedAt`; older documents still load.
- History toolbar keeps focus while filtering; sortable headers are real buttons (keyboard accessible).
- Import retry no longer duplicates rows saved before a failure.
- Catalog build script (`scripts/build_catalog.py`) with documented data source.
- Item search ignores apostrophes and punctuation: "coiffe d og" finds "Coiffe d'Ogivol".
- French plurals in counts ("1 vente", "2 ventes").
- ESLint (`npm run lint`), 26 unit tests (`npm test`), README, architecture and data-model docs.

## 1.0.0 (2026-11-18)

- First version: entry form with autocomplete and recipe cost helper, En cours / Historique /
  Analyse views, spreadsheet import and export, storage in the artifact database.
- 33 trades imported from the original spreadsheet (Chevalure → Chevelure de Tal Kasha).
