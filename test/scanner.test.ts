import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { aggregateLaunchSignals, normalizeTrade } from "../src/scanner.js";
import { parseCliArgs } from "../src/index.js";
import { formatPretty, formatJson } from "../src/format.js";
import type { RawDexTrade } from "../src/types.js";

const WSOL = "So11111111111111111111111111111111111111112";
const FAKE_TOKEN = "FakeMint11111111111111111111111111111111111";
const OTHER_TOKEN = "OtherMint2222222222222222222222222222222222";

function buyTrade(opts: {
  buyMint: string;
  sellMint: string;
  amount: number;
  priceUsd: number;
  protocol: string;
  blockTime: string;
  hash: string;
  buySymbol?: string;
}): RawDexTrade {
  return {
    Block: { Time: opts.blockTime, Slot: 1 },
    Transaction: { Hash: opts.hash },
    Trade: {
      Buy: {
        Currency: { MintAddress: opts.buyMint, Symbol: opts.buySymbol ?? "" },
        Amount: opts.amount,
        PriceInUSD: opts.priceUsd,
      },
      Sell: { Currency: { MintAddress: opts.sellMint, Symbol: "WSOL" }, Amount: opts.amount * 0.001 },
      Dex: { ProtocolName: opts.protocol },
    },
  };
}

describe("normalizeTrade", () => {
  it("produces flat trade record with numeric amounts", () => {
    const raw = buyTrade({
      buyMint: FAKE_TOKEN, sellMint: WSOL, amount: 100, priceUsd: 0.001,
      protocol: "raydium", blockTime: "2026-05-01T10:00:00Z", hash: "abc",
    });
    const n = normalizeTrade(raw);
    assert.equal(n.buyMint, FAKE_TOKEN);
    assert.equal(n.protocol, "raydium");
    assert.equal(n.buyAmount, 100);
    assert.equal(n.buyPriceUsd, 0.001);
  });

  it("defaults missing tx hash and protocol to safe values", () => {
    const raw: RawDexTrade = {
      Block: { Time: "2026-05-01T10:00:00Z" },
      Trade: {
        Buy: { Currency: { MintAddress: FAKE_TOKEN }, Amount: "5" },
        Sell: { Currency: { MintAddress: WSOL }, Amount: "1" },
        Dex: {},
      },
    };
    const n = normalizeTrade(raw);
    assert.equal(n.txHash, "");
    assert.equal(n.protocol, "unknown");
    assert.equal(n.buyAmount, 5);
  });
});

describe("aggregateLaunchSignals", () => {
  it("groups by token mint, picking the non-quote side", () => {
    const trades = [
      normalizeTrade(buyTrade({
        buyMint: FAKE_TOKEN, sellMint: WSOL, amount: 100, priceUsd: 0.001,
        protocol: "raydium", blockTime: "2026-05-01T10:00:00Z", hash: "h1", buySymbol: "PUMP",
      })),
      normalizeTrade(buyTrade({
        buyMint: FAKE_TOKEN, sellMint: WSOL, amount: 200, priceUsd: 0.002,
        protocol: "orca", blockTime: "2026-05-01T10:01:00Z", hash: "h2", buySymbol: "PUMP",
      })),
      normalizeTrade(buyTrade({
        buyMint: WSOL, sellMint: FAKE_TOKEN, amount: 0.5, priceUsd: 200,
        protocol: "raydium", blockTime: "2026-05-01T10:02:00Z", hash: "h3",
      })),
    ];
    const signals = aggregateLaunchSignals(trades, 2);
    assert.equal(signals.length, 1);
    const s = signals[0];
    assert.equal(s.mint, FAKE_TOKEN);
    assert.equal(s.tradeCount, 3);
    assert.deepEqual(s.uniqueProtocols.sort(), ["orca", "raydium"]);
    assert.equal(s.symbol, "PUMP");
  });

  it("filters out tokens below minTradeCount", () => {
    const trades = [
      normalizeTrade(buyTrade({
        buyMint: FAKE_TOKEN, sellMint: WSOL, amount: 1, priceUsd: 0.001,
        protocol: "raydium", blockTime: "2026-05-01T10:00:00Z", hash: "h1",
      })),
    ];
    const signals = aggregateLaunchSignals(trades, 5);
    assert.equal(signals.length, 0);
  });

  it("sorts by total volume usd desc then trade count", () => {
    const trades = [
      normalizeTrade(buyTrade({
        buyMint: FAKE_TOKEN, sellMint: WSOL, amount: 100, priceUsd: 0.01,
        protocol: "raydium", blockTime: "2026-05-01T10:00:00Z", hash: "ha",
      })),
      normalizeTrade(buyTrade({
        buyMint: FAKE_TOKEN, sellMint: WSOL, amount: 100, priceUsd: 0.01,
        protocol: "raydium", blockTime: "2026-05-01T10:01:00Z", hash: "hb",
      })),
      normalizeTrade(buyTrade({
        buyMint: OTHER_TOKEN, sellMint: WSOL, amount: 1000, priceUsd: 0.1,
        protocol: "orca", blockTime: "2026-05-01T10:00:00Z", hash: "hc",
      })),
      normalizeTrade(buyTrade({
        buyMint: OTHER_TOKEN, sellMint: WSOL, amount: 1000, priceUsd: 0.1,
        protocol: "orca", blockTime: "2026-05-01T10:00:30Z", hash: "hd",
      })),
    ];
    const signals = aggregateLaunchSignals(trades, 2);
    assert.equal(signals[0].mint, OTHER_TOKEN);
    assert.equal(signals[1].mint, FAKE_TOKEN);
  });
});

describe("parseCliArgs", () => {
  it("defaults to scan command with safe defaults", () => {
    const args = parseCliArgs([]);
    assert.equal(args.command, "scan");
    assert.equal(args.output, "pretty");
    assert.equal(args.withReasoning, false);
    assert.ok(args.lookbackMinutes > 0);
  });

  it("parses --lookback and --min-trades", () => {
    const args = parseCliArgs(["scan", "--lookback", "30", "--min-trades", "10"]);
    assert.equal(args.lookbackMinutes, 30);
    assert.equal(args.minTradeCount, 10);
  });

  it("rejects unknown args", () => {
    assert.throws(() => parseCliArgs(["scan", "--banana"]), /Unknown argument/);
  });

  it("rejects non-positive lookback", () => {
    assert.throws(() => parseCliArgs(["scan", "--lookback", "0"]), /positive/);
  });

  it("recognizes help and version", () => {
    assert.equal(parseCliArgs(["--help"]).command, "help");
    assert.equal(parseCliArgs(["-v"]).command, "version");
  });
});

describe("formatters", () => {
  const fakeResult = {
    scannedAt: "2026-05-01T10:00:00Z",
    lookbackMinutes: 15,
    totalTradesFetched: 50,
    signals: [
      {
        mint: FAKE_TOKEN,
        symbol: "PUMP",
        firstSeenAt: "2026-05-01T09:55:00Z",
        tradeCount: 7,
        totalVolumeUsd: 1234.56,
        uniqueProtocols: ["raydium", "orca"],
        recentTrades: [],
      },
    ],
  };

  it("formatPretty includes signal line", () => {
    const text = formatPretty(fakeResult);
    assert.match(text, /PUMP/);
    assert.match(text, /trades=7/);
    assert.match(text, /vol=\$1234\.56/);
  });

  it("formatJson is parseable JSON", () => {
    const json = formatJson(fakeResult);
    const parsed = JSON.parse(json);
    assert.equal(parsed.signals[0].symbol, "PUMP");
  });

  it("formatPretty handles empty result with hint", () => {
    const text = formatPretty({ ...fakeResult, signals: [] });
    assert.match(text, /no launch signals/);
  });
});
