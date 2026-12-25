# Build Plan
This is the source of truth for what should be built next.

The order follows the reviews of the build on 2026-12-23 and 2026-12-24. The core game settles first, the rewards come before the playtest so that testers see the whole idea, and the Bakery Workshop comes last because its share codes and difficulty estimates depend on the core game.

## NEXT

### 13. First minutes and feel
Status: NEXT
Goal:
A new player is playing within one tap, a finished cake feels like one, and a win shows what it earned.
- A new player starts on the first lesson board, not on a story over a list.
- A home screen with Continue, Daily Bake, Levels, Modes, Recipes, Bakery and Records. Continue opens the next level, not the last one won.
- The win dialog shows the new recipe with its picture, the bakery area just opened or the way to the next one, and new bests.
- A finished cake is seen and heard: slices travel, the cake forms, holds, then flies to its order.
- The preview shows what a move does to the streak.
- Two taps a move: a plate stays selected after a placement.
- "Tool 4/6" instead of "Energy 4/6"; the tray setting says what it does; level names in Croatian.
- The keyboard ring shows only after a key press.
- A hint leaves the board larger on short phone screens.

Done when: a new player's first tap is a game move, and a win names everything it earned.

---

## QUEUED

### 14. Rewards
Every mode adds to one bakery that the player can see. No coins, no lives, no random prizes, no streak that can be lost.
- One drawn bakery on the home screen. Wins light up its areas; hats open decorations, with two to choose from each time. Hats are counted, never spent, and the other modes give some too.
- The daily cake: each Daily Bake adds a slice, six slices on any six days make a cake and a seasonal recipe.
- Share a Daily Bake result as a short text: moves, streak and one mark per move.
- A new Daily Bake pool by the rules of the rebalance. Today 42 puzzles repeat after 42 days, and every loss of the ordinary agent comes from too few plates.
- Recipe Challenges in order of difficulty.
- Modes screen with one card per mode.

Done when: every mode adds to something on the home screen.

### 15. Playtest
Five people play L01 to L10 without help.

Done when: they can say why they lost, and they choose to play on.

### 16. New mechanics
About one every seven levels: locked plate, double-layer slice, cooling rack. Two order types: orders in a set sequence, and orders to keep cells free.

Done when: every changed level is verified in both tray models.

### 17. Release polish (was Phase 8)
Relaxed and Classic profiles, session-length notice, Player Promise, credits, accessibility audit, performance. The Pages deployment runs only after the tests pass; today every push to main goes live without waiting for them.

Done when: the release checklist in `05_TESTING_SIMULATION_AND_ACCEPTANCE.md` passes.

### 18. Bakery Workshop (was Phase 7)
Puzzle editor, share codes and playtesting. See `06_IMPLEMENTATION_ROADMAP.md`.

### Not scheduled
Orders from the characters (pick one of three, open until done), Rush Hour, Puzzle of the Week.

## COMPLETED

### 1-2. Phases 1-2 (DONE)
- Docs reviewed and updated; `00_RULES_SPEC.md` added.
- Rules engine, both tray models, seeded level generation, history/undo, orders, chains.
- Basic solver, `verify-levels`, simulation CLI with random and greedy agents.
- Phaser vertical slice: five levels, tap (with preview) and drag, keyboard, settings, Croatian and English strings, sound, versioned saves.

### 3. Phase 3: player-respect systems (DONE)
- Timeline tree with branches and bookmarks, solver-backed hint ladder, Teach Me, failure analysis with retry from the closing move, Fair Bake receipts, worker-based analysis.

### 4. Phase 4: balancing (DONE)
- Fourteen agents (OneMove and TwoMove came with the rebalance; Random, Completion, Space, GreedyMerge, Order, Combo, Safety, Collector, Impatient, HumanError, Lookahead, Solver), parallel simulation CLI (JSON/CSV), balance bands with `--check`, difficulty report in `reports/`.
- Iterative-deepening shortest-line solver; receipts store a replayable shortest line and whether it is proven minimal.
- L01-L05 retuned: random wins about 91%, 93%, 83% on L01-L03; human-error agent 95% and 89-91% on L04-L05; solver wins all in both tray models.
- CI workflow runs typecheck, lint, format, unit tests, build, simulation check and e2e.

### 5. Phase 5: progression (DONE)
- 30 levels in two chapters (L01-L05 hand authored, L06-L30 tuned by `npm run tune-levels` from `scripts/level-specs.ts`), all verified in both tray models with current receipts and balanced to the bands.
- Earned chef tools (Cake server, Oven mitt, Tasting spoon, Bin) with sugar energy; tools live in the timeline and are never required.
- Third hat: per-level mastery goals with replayable witness lines; move targets (hat 2) from best known lines.
- Recipe book (30 stamps in six families), bakery with seven restorable areas and two styles each, short skippable dialogue, ending screen.
- Suspend and resume with the full timeline per level; saves are version 2 with migrations from version 1; export and import.

### 10. Phase 6: modes (DONE)
- Mode screen (Menu > Modes) with Daily Bake, Endless Service, Zen Kitchen, Rescue Kitchen, Recipe Challenges and Pass-the-Cake. Everything runs offline.
- Daily Bake: pool of 42 pre-verified puzzles (three tiers) in `src/content/modes.json`; the local date picks the entry, the last seven days stay playable; results record moves, best streak, peak plates, score.
- Endless Service: generated stages (more flavours, cakes and plates as stages rise), seed and rules shown in Fair Bake.
- Zen Kitchen: selectable goal, amount and flavour count; no score, no hats; a stuck board only offers undo and restart.
- Rescue Kitchen: 10 near-full boards; a failed timeline converts to a Rescue puzzle (latest solver-confirmed position); share codes (`SSR1:`) import and export with validation and a solver check.
- Recipe Challenges: 12 fixed boards with a visible queue and specified cakes.
- Pass-the-Cake: two players alternate placements on one device; turn is derived from the timeline so undo hands the turn back; tools on or off (shared).
- Saves are version 3 (adds mode results, Endless best, imported rescues) with migrations from versions 1 and 2.

### 10b. Phase 6.1: loose ends and tutorials (DONE)
- Flaky keyboard e2e traced to a near-miss on the 30 s test timeout (the loop took ~25 s); trimmed and given room, CI retry removed.
- Failure analysis and Teach Me now handle tool moves. A tool move can restore a tool-free route, so with tools in a line the reported closing move is a boundary, not necessarily the only one.
- Shortest-line search gained an admissible lower bound (`movesLowerBound`). It proves more small levels (L01 and L03 both tray models) but not the bigger ones: a full proof run was not feasible, so most receipts still say "?".
- Pass-the-Cake has a third tools option, Separate: each earned tool belongs to the player whose move earned it (derived from the timeline; energy stays shared).
- Rescue conversion has a browser test.
- Tutorials (Menu > Tutorials): lessons (Serve a cake, Orders, Chain, Undo, Hint, Tools; Streak came with the rebalance) on the real rules engine. Only the scripted move is accepted, the target cell is ringed, one imperative label per step. Every lesson's script is replayed by a unit test in both tray models. A fresh profile sees the lesson list once.

### 11. Fix pass (DONE)
Nine faults found in the review of 2026-12-23:
- Hints, Teach Me and loss reports use `solve()`: widening beam searches, then a bounded depth-first proof. All 60 level starts are solved within 600 search nodes. The first hint shows one winning line at once; the count of winning moves follows when every move is checked.
- A new analysis stops the one before it. If the worker file fails or does not load in four seconds, the main thread answers.
- Endless Service orders fewer cakes than the supply makes, and every stage is checked in both tray models before it is shown. The ordinary agent clears 99% at stage 1 and about 70% from stage 10 (120 games per stage).
- A reload reopens the mode puzzle on the board. An Endless run keeps its stage and score until a new run starts.
- The header shows the plates left. The campaign shows the score only as progress toward a score goal.
- Tools take one row of fixed height, results are label and value rows, and result buttons stand two to a row. Board cells are at least 44 px on a 320 x 560 screen.
- Game keys are ignored in dialogs and text fields, and Enter presses a focused button.
- The board is drawn at the density of the screen.
- A service worker stores the game, so it opens without a network.

### 12. Rebalance (DONE)
- L04 to L30 are new boards of 12 to 16 cells in 16 shapes, with at least twice the cakes the order needs. A full board now causes 96% of the ordinary agent's losses (11% before). L01 to L03 got new starting plates so that their third hat can be missed.
- The ordinary agent wins 92% on L04 to L10, 83% on L11 to L20 and 77% on L21 to L30; L11 is at 84% and L30 at 71%. The relief levels L12 and L27 stay near 92%.
- Planning pays: the best-single-move agent wins 84% on L11 to L30, the two-move agent 99.5%.
- The serving streak is the main combo: it sets score, energy and the label on the board, the header shows it, and lesson Streak teaches it. A chain in the same move adds to it.
- Third hats ask for a streak, a score or free spaces. Between 12% and 55% of ordinary wins earn one; the old goals for chains and for not using tools are gone.
- `simulate:check` also tests the cause of losses, the share of wins that earn the third hat, the gap between the one-move and the two-move agent, and that L30 is harder than L11.
- Not touched: in Daily Bake and Recipe Challenges every loss of the ordinary agent still comes from too few plates.

---

## Decisions / Important Context
- Plates never move between cells, so a cleared cake cannot create new adjacency. Resolution runs in rounds that re-examine only changed plates; chain depth counts rounds that completed a cake.
- Tray model (slot or batch) is a setting applied at the next restart. Both consume the same fixed queue.
- Level supply is generated from a seed with zero leftover slices; levels carry slack by making more cakes than the order needs.
- Move targets are the larger per-mode best known line plus 3, and a test requires them to be reachable; most known lines are upper bounds (marked `?` in the report), not proven minimums.
- Tools and energy are per level and do not carry over. Bakery restoration is cosmetic and gates nothing.
- The campaign has no chain orders and no chain goals: a chain is possible on fewer than 1 in 300 turns, because a board is stable before each move. Chains only add to the combo.
- Level data: L01-L03 in `src/content/levels/index.ts`, L04-L30 in `campaign.json` (written by `npm run tune-levels` from `scripts/level-specs.ts`); mastery in `mastery.json`; move targets in `targets.json`. After editing a level run `npm run verify-levels -- --write`, `npm run mastery` and `npm run set-targets`.
- Hints and analysis use bounded solver searches; the badge says Heuristic or Best known when a search is not conclusive.
- Receipts (`src/content/receipts.json`) carry a level hash; editing a level without re-running `verify-levels -- --write` marks it outdated and fails a unit test.
- Restart keeps the timeline unless the tray setting changed.
- Balance bands are targets: the check fails only when the 95% interval misses the band. For L01-L03 the ordinary agent only has a floor (85%) because random above 80% implies near-certain wins for stronger agents.
- Receipt hashes ignore title and move target; changing rules, board, seed or orders marks receipts outdated.
- Balance checks measure play, not only wins: from L04 most losses must come from a full board, at most 60% of ordinary wins may earn the third hat, and on L11 to L30 the two-move player must beat the one-move player by at least 15 points.
- Boards of 12 to 16 cells are much tighter in batch mode than in slot mode. The tuner accepts a level only when each tray model is within 5.5 points of the target.
- Playwright cannot download its browser in the cloud workspace; use `PW_CHROME`.
- Live at https://marx1980.github.io/SliceAndServe/. Every push to main deploys (`.github/workflows/pages.yml`).
- `sw.js` is written by the build (`vite.config.ts`, template in `scripts/service-worker.js`). A new release takes over once all open tabs of the old one are closed; until then a page opened online already loads the new files.
- Search limits are node counts, never time, so a position gets the same answer on every device.
- Mode content: `npm run build-modes` rebuilds `modes.json` (add `-- daily`, `recipes` or `rescue` for one part). Every shipped entry is solver-checked in both tray models. Daily difficulty tiers are checked against the ordinary agent's win rate.
- Mode puzzles never touch hats, the recipe book or the bakery.
- Rescue conversion keeps the remaining orders, tray and queue; in batch mode a partly used tray becomes a fresh tray, so imported boards are re-checked in the player's current tray model.
- Tutorial lessons live in `src/content/tutorials.ts` as fixed layouts; progress is stored in `modes.tutorials`. They never touch hats, the bakery or campaign progress.

