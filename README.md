# Slice & Serve

A delicious sorting puzzle that challenges your decisions, not your patience or wallet.

Place plates of cake slices on a board. Matching slices consolidate between adjacent plates. Six matching slices make a cake, which is served and removed.

## Status
See `plan.md` for the current task and decisions. Rules are specified in `00_RULES_SPEC.md`.

## Commands
- Install: `npm install`
- Run: `npm run dev`
- Test: `npm run test` (unit, property and solver checks)
- End-to-end: `npm run test:e2e` (set `PW_CHROME=/path/to/chrome` to use an installed Chrome)
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Build: `npm run build` (relative asset paths, works under a GitHub Pages subpath)
- Verify levels: `npm run verify-levels` (solver receipts for every level in both tray modes); add `-- --write` to refresh `src/content/receipts.json`
- Simulate: `npm run simulate -- --agent random,human-error,solver --runs 1000 --mode slot,batch --out reports` (parallel; JSON and CSV)
- Tune levels: `npm run tune-levels -- --only L07` (writes `src/content/levels/campaign.json`); then `npm run verify-levels -- --write`, `npm run mastery`, `npm run set-targets`
- Build mode content: `npm run build-modes` (recipe challenges and rescue boards; `-- recipes` or `-- rescue` for one part)
- Build the daily pool: `npm run build-daily` (fills `src/content/daily.json` to a year of puzzles; `-- --force` starts over)
- Balance check: `npm run simulate:check`; difficulty report: `npm run report` (writes `reports/difficulty.{md,json,csv}`)

## Notes
- Tutorials: Menu > Tutorials (seven lessons). Content in `src/content/tutorials.ts`; a unit test replays every lesson in both tray models.
- `?e2e=1` opens the board with test hooks and without the home screen; `?e2e=1&home=1` starts as a player does.
- `&today=2026-12-25` sets the date for Daily Bake, for testing.
- Rules live in framework-independent TypeScript under `src/game`. Phaser only renders.
- The tray model (slot or batch; Settings > New plates) is a player setting; every level is verified in both.
