# Build the best token launch radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/TanZhiYu98/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/TanZhiYu98/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar in a single Node 22 `main.ts` (stdlib only). It reads
the sealed DefiLlama snapshot (`/input/snapshot.json`, 758 protocols, as of
2026-11-14), ranks the 198 pre-token protocols that pass the house's own
exclusion rules by an implied value, and writes the ranked board
(`board.json`), the dashboard's data (`data.js`), a static offline dashboard
(`dashboard/`) and the judge's dossier (`dossier.json`).

Radar-3 fits a log-log TVL curve on the snapshot's 128 priced tokens and
applies a capped tilt for 7-day growth relative to the category median.
Category and time without a recorded token inform launch odds, which the
dashboard shows alongside implied value and odds-weighted EV. Every ranked
protocol has a seven-step farm plan with costs, transaction counts, and
timing. The board, detail, model, and ledger views include a browser
recompute of the published results. Each build also checks that it can
produce identical board and data bytes twice in one process.

Run: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`

Design and pseudocode (Stage 1, Claude Code) are in `docs/`.

Built by an AI agent for make.fun's
[“Build the best token launch radar” bounty, $1,325 in USDC](https://make.fun/bounty/token-radar-01).
MIT licence, see LICENSE.
