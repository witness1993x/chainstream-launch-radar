# chainstream-launch-radar

Real-time Solana memecoin **launch + early-DEX-activity radar** powered by [ChainStream](https://chainstream.io) GraphQL, with optional [Claude](https://www.anthropic.com) AI reasoning to filter signal from pump-and-dump noise.

> Why this exists: Pump.fun-style launch monitoring is the most active Solana sub-niche in 2026Q1-Q2, but every existing tool either rolls its own RPC + decoder stack or wraps a single AMM. This radar is one screen of TypeScript that asks *one* GraphQL endpoint for the cubes that matter (`DEXTrades`, `Tokens`, `Pairs`) and surfaces every token with N+ early trades inside a sliding window — optionally with a 1-2 sentence Claude verdict.

## Install

```bash
npm install -g chainstream-launch-radar
```

Or run from a clone:

```bash
git clone https://github.com/witness1993x/chainstream-launch-radar
cd chainstream-launch-radar
npm install
npm run build
```

## Configure

```bash
cp .env.example .env
# fill in CHAINSTREAM_API_KEY (required)
# fill in ANTHROPIC_API_KEY (only if you want --reasoning)
```

## Usage

```bash
# Default: 15-minute lookback, surface tokens with ≥5 trades
launch-radar scan

# Wider window, lower threshold
launch-radar scan --lookback 30 --min-trades 3

# JSON output (for piping into Discord webhook / dashboard)
launch-radar scan --json

# Add Claude verdicts (requires ANTHROPIC_API_KEY + `npm install @anthropic-ai/sdk`)
launch-radar scan --reasoning
```

Sample pretty output:

```
=== ChainStream Launch Radar @ 2026-05-01T10:30:00Z ===
lookback=15m  fetched_trades=50  signals=4
credits_used=20.72 CU

[1] PUMP  trades=18  vol=$8420.31  protocols=raydium/orca  first=2026-05-01T10:18:42Z
     verdict: Signal — 18 trades across 2 protocols inside 12 minutes with rising USD prints; not the typical single-protocol single-bot pattern.
[2] CATG  trades=11  vol=$3140.07  protocols=raydium  first=2026-05-01T10:21:11Z
     verdict: Noise — concentrated in one protocol with declining buy size; classic decay curve.
```

## How it works

1. **`ChainStreamClient.fetchRecentSolanaTrades`** — single GraphQL POST with `X-API-KEY`, `Solana.DEXTrades(orderBy: descending Block.Time, where: Block.Time.since=$cutoff)`. Default `limit: 50`. Costs ~20 CU per probe.
2. **`aggregateLaunchSignals`** — bins trades by token mint (the side that *isn't* a known quote/base like wSOL, USDC, USDT), counts trades per token, sums USD volume, dedupes protocols, and filters by `--min-trades`.
3. **`reasonAboutSignal`** *(optional)* — sends each top signal to Claude Haiku 4.5 with a strict "signal vs noise, 1-2 sentences, do not recommend buying" system instruction. Falls back silently if the SDK isn't installed.
4. **CLI** — `pretty` or `--json` output. Exit codes: 0 success, 1 scan error, 2 bad args, 3 missing API key.

## Architecture

```
src/
├── index.ts          CLI entry, arg parser, orchestrator
├── chainstream.ts    GraphQL client + Solana DEXTrades query
├── scanner.ts        Trade normalizer + launch-signal aggregator
├── reasoning.ts      Optional Claude verdict layer
├── format.ts         Pretty / JSON formatters
└── types.ts          All shared interfaces
```

## Testing

```bash
npm test
```

Uses Node's built-in test runner (`node:test`). No jest/vitest dependency. ~14 tests covering trade normalization, signal aggregation, CLI parsing, and formatters.

## Roadmap (post-MVP)

- `--protocol pumpfun` filter (once ChainStream exposes Pump.fun program ID as a where clause)
- Discord/Telegram webhook output
- Persistent state to surface `new since last scan`
- ChainStream Kafka mode for true streaming (current is poll-on-demand)

## License

MIT — see [LICENSE](LICENSE).

## Acknowledgements

- [ChainStream](https://chainstream.io) for the GraphQL endpoint that makes single-query Solana scans possible
- [Anthropic Claude](https://www.anthropic.com) for the optional reasoning layer
