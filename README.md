# Token Launch Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/obby87/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/obby87/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar: which protocols that record no token would be worth the most if they
launched one, and how to farm each of them.

## What it does

`main.ts` (Node 22, standard library only) reads a sealed DefiLlama snapshot of 758 protocols
(`input/snapshot.json`, as of 2026-11-14) and builds a ranked board of **198 pre-token protocols**:

- the **40 protocols on the house watchlist** (TVL at or above $50M, no token recorded, not a
  wrapped, staked or bridged product), covered whole;
- **158 more** that pass the watchlist's own rules at any TVL — the early radar, including the
  protocols below the $50M floor and the few above it the watchlist leaves out (flagged on the row,
  because the one rule the snapshot cannot check — a parent protocol — is the rule that most likely
  left them out).

## The model (radar-2-comps)

The implied value is comps-calibrated, and every number in it is computed from the snapshot at
run time — no protocol name is ever special-cased:

```
implied = TVL × sector multiple × growth × maturity × chains
```

- **Sector multiple**: the median market-cap-to-TVL of the protocols in the same sector whose
  token already trades, each ratio winsorized to [0.01, 5]. A sector is used only when it has at
  least 3 live comps; otherwise the whole market's median (0.169) is used. Capped to [0.05, 1.0].
  Bridges price near 1.0× TVL, basis trading 0.48×, DEXs 0.34×, RWA 0.27×, lending 0.13×, yield
  aggregators 0.05× — the market's own verdict on each sector, read out of the same snapshot.
- **Growth**: `1 + clamp(change_7d, −60, 120) / 100 × 0.5`.
- **Maturity**: `0.6 + min(age_days, 1095) / 1095 × 0.4` (age unknown: 365 days).
- **Chains**: `min(1 + 0.03 × (chains − 1), 1.4)`.

The top of the board: Steakhouse Financial (~$477M implied), Gauntlet (~$304M), USDD (~$153M).
The 198 rows together imply about $3.05B. The implied value is this entry's own estimate — it does
not predict whether or when a token is issued, and a protocol that "records no token" may still
have one its DefiLlama record does not carry.

Live-token protocols are kept apart in their own view, shown with the market's own values, never
mixed into the ranking.

## The dashboard

`dashboard/` is a static page (no framework, no network) that renders the board from `data.js`:
a sortable, filterable table, a detail view for every protocol with its implied-value equation and
a six-step farm plan (each step with its cost and time), a live-token view, and a model panel with
the full formula and the comps table. `screenshots/` holds the three views: the board, a protocol's
detail view, and a filtered view.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

That writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and
`out/dossier.json`. The run is deterministic: two runs write identical bytes.

## Entry

This repository is an entry for the make.fun bounty
[token-radar-01](https://make.fun/bounty/token-radar-01) ("Build the best token launch radar").
