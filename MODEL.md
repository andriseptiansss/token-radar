# Token Radar — the valuation model (radar-2)

The board ranks pre-token protocols by **implied value**: what a token would be worth if the
protocol's record stayed as it is. It is the entry's own claim, never make.fun's, and it never
predicts whether or when a token is issued. A protocol on the board **records no token** in the
snapshot; that is the record, not a promise it has none.

## The formula

```
multiple   = median market-cap / TVL of the live-token protocols in the same category
             (at least 3 comparables; otherwise the global median over all live-token
             protocols), clamped to [0.05, 1.50]
growth     = 1 + clamp(change_7d, -60, 120) / 100 x 0.5
maturity   = 0.75 + min(age_days, 1460) / 1460 x 0.45   (age_days unknown: 365)
diversity  = 1 + 0.02 x min(chains - 1, 5)
implied    = max(1, round(tvl_usd x multiple x growth x maturity x diversity))
```

## Why each factor

- **Category comparables.** The market already prices a dollar of TVL differently by kind of
  protocol: on this snapshot Dexs trade near 0.34x TVL, Lending near 0.13x, Liquid Staking near
  0.03x. A flat multiple would rank a lender and a DEX with the same TVL the same; the
  comparable multiple lets the market's own pricing separate them. Categories with fewer than 3
  live-token comparables fall back to the global median (0.21x here), and every multiple is
  clamped to 0.05–1.50x so a thin category cannot dominate the board.
- **Growth.** A protocol whose TVL rose over the last seven days is worth more than one whose
  TVL fell; the change is clamped so one hot week cannot swamp the value.
- **Maturity.** Age is the time since DefiLlama first listed the protocol — the best record of
  how long it has run with no token. A longer run with no token means a longer runway of pent-up
  value, so the factor rises from 0.75x toward 1.20x over four years.
- **Chain diversity.** A protocol live on several chains reaches more users and more airdrop
  surfaces than a single-chain one: +2% per extra chain, up to +10%.

## What is ranked, and what is set aside

- **Ranked (200 rows):** the 40 watchlist protocols (TVL ≥ $50M, records no token) plus the 160
  pre-token protocols below the floor with the most TVL — the early rows the radar exists to
  find. Excluded: exchanges (CEX), versioned pools (a name ending in V2, v2, 2.0 or the like),
  and any protocol whose record carries a token.
- **Set aside (24 shown):** the largest live-token protocols by market cap, with the market's
  own values. They are the comparables the model is priced from, never rows of the ranking.

## Farm plans

Each row carries seven steps, derived from the protocol's own record — its category, its chains,
its TVL and its age — never from a hand-written list of names. Every step states what it costs
and how long it takes: a fresh wallet, the category's main position, a second-chain position
where the protocol runs on two chains, a weekly qualifying action, the community and points
pages to watch, a hold of 30–60 days, and a safe claim plus a farm log.
