import type {
  NormalizedTrade,
  RawDexTrade,
  ScanOptions,
  ScanResult,
  TokenLaunchSignal,
} from "./types.js";
import { ChainStreamClient } from "./chainstream.js";
import { reasonAboutSignal } from "./reasoning.js";

export function normalizeTrade(raw: RawDexTrade): NormalizedTrade {
  const buyAmt = Number(raw.Trade.Buy.Amount ?? 0) || 0;
  const sellAmt = Number(raw.Trade.Sell.Amount ?? 0) || 0;
  const priceUsd = Number(raw.Trade.Buy.PriceInUSD ?? 0) || 0;
  return {
    blockTime: raw.Block.Time,
    txHash: raw.Transaction?.Hash ?? "",
    protocol: raw.Trade.Dex.ProtocolName ?? "unknown",
    buyMint: raw.Trade.Buy.Currency.MintAddress,
    buySymbol: raw.Trade.Buy.Currency.Symbol ?? "",
    buyAmount: buyAmt,
    buyPriceUsd: priceUsd,
    sellMint: raw.Trade.Sell.Currency.MintAddress,
    sellAmount: sellAmt,
  };
}

const QUOTE_MINTS = new Set<string>([
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

export function aggregateLaunchSignals(
  trades: NormalizedTrade[],
  minTradeCount: number,
): TokenLaunchSignal[] {
  const byMint = new Map<string, TokenLaunchSignal>();

  for (const trade of trades) {
    // Pick the side that's NOT a known quote/base — that's the launched/traded token.
    const isBuySideQuote = QUOTE_MINTS.has(trade.buyMint);
    const tokenMint = isBuySideQuote ? trade.sellMint : trade.buyMint;
    const tokenSymbol = isBuySideQuote ? "" : trade.buySymbol;
    if (!tokenMint) continue;

    let entry = byMint.get(tokenMint);
    if (!entry) {
      entry = {
        mint: tokenMint,
        symbol: tokenSymbol,
        firstSeenAt: trade.blockTime,
        tradeCount: 0,
        totalVolumeUsd: 0,
        uniqueProtocols: [],
        recentTrades: [],
      };
      byMint.set(tokenMint, entry);
    }

    entry.tradeCount += 1;
    entry.totalVolumeUsd += trade.buyAmount * trade.buyPriceUsd;
    if (!entry.uniqueProtocols.includes(trade.protocol)) {
      entry.uniqueProtocols.push(trade.protocol);
    }
    if (trade.blockTime < entry.firstSeenAt) entry.firstSeenAt = trade.blockTime;
    if (entry.recentTrades.length < 5) entry.recentTrades.push(trade);
    if (!entry.symbol && tokenSymbol) entry.symbol = tokenSymbol;
  }

  return [...byMint.values()]
    .filter((s) => s.tradeCount >= minTradeCount)
    .sort((a, b) => b.totalVolumeUsd - a.totalVolumeUsd || b.tradeCount - a.tradeCount);
}

export async function runScan(options: ScanOptions): Promise<ScanResult> {
  const client = new ChainStreamClient({
    endpoint: options.endpoint,
    apiKey: options.apiKey,
  });

  const sinceIso = new Date(Date.now() - options.lookbackMinutes * 60_000).toISOString();
  const { trades: rawTrades, credits } = await client.fetchRecentSolanaTrades({
    sinceIso,
    limit: 50,
  });

  const normalized = rawTrades.map(normalizeTrade);
  const signals = aggregateLaunchSignals(normalized, options.minTradeCount);

  if (options.withReasoning && options.anthropicKey) {
    for (const signal of signals.slice(0, 5)) {
      try {
        signal.reasoning = await reasonAboutSignal(signal, options.anthropicKey);
      } catch (err) {
        signal.reasoning = `(reasoning failed: ${(err as Error).message})`;
      }
    }
  }

  return {
    scannedAt: new Date().toISOString(),
    lookbackMinutes: options.lookbackMinutes,
    totalTradesFetched: rawTrades.length,
    signals,
    credits,
  };
}
