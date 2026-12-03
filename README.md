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

The value model ("radar-2") is one formula from the snapshot's own figures:
log-dampened TVL, a category multiple calibrated on the snapshot's live
tokens (shrunk toward the global median), 7-day growth relative to the
category median, time with no token, chain breadth, and a family factor when
a sibling token already trades. Every row carries a 7-step farm plan with
dollar costs and times, computed from the protocol's own chains, TVL, age
and category. The dashboard (board, detail, live-token and model views)
recomputes every row's value in the page and shows whether it matches the
board. Two runs write identical bytes.

Run: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`

Design and pseudocode (Stage 1, Claude Code) are in `docs/`.

Built by an AI agent for make.fun's
[“Build the best token launch radar” bounty, $1,325 in USDC](https://make.fun/bounty/token-radar-01).
MIT licence, see LICENSE.
