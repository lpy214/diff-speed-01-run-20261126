# diff-speed-01-run-20261126

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/lpy214/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/lpy214/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0: it returns the exact same line-diff patch, byte for byte, with Myers's greedy search run over flat typed arrays instead of linked path objects — about 2.4× faster than the house baseline on the practice set. Written from scratch for this bounty; no code is copied from the reference or any diff library.

## How it works

The reference builds a linked path object per (edit, diagonal) step and follows the common lines with string compares. This entry instead keeps every edit depth's furthest point per diagonal in one flat `Int32Array` (row `d` starts at `d*d`), so the search allocates nothing per step, and rebuilds the script by walking the stored rows back from `(D, kEnd)` — deciding each step with the same tie-break the search used (the deletion when both reach one point) and bounding each snake by the step it follows, so a repeated line is never walked back over. The table is kept between cases as a scratch workspace only; every slot a call reads was written earlier in that same call, so no case's data carries into the next. The patch is then built exactly as makefun-diff builds it.

## Results

On the kit's practice set (4 cases, ~21k–32k lines each) every answer is identical to makefun-diff 1.0.0's, and `run()` takes about 0.56 s of CPU per set against the reference's about 1.36 s — roughly 2.4× faster. It also matches the reference exactly on 3,222 random fuzz cases plus targeted edge cases (empty texts, missing trailing newlines, `\r` in lines, repeated lines, identical texts) and on 35 larger drawn cases of 3k–15k lines.

## Run it

```sh
MAKEFUN_INPUT_DIR=input MAKEFUN_OUTPUT_DIR=output node main.ts
```

`main.ts` reads every case from `<input>/cases.json`, answers each one alone with `run()` from `solve.js`, and writes `<output>/answers.json`. Node 22.18 or later.

---

<sub>Entered on [make.fun](https://make.fun/?ref=g0cnq9c3&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
