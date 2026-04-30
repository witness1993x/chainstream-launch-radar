import type { ScanResult, TokenLaunchSignal } from "./types.js";

export function formatPretty(result: ScanResult): string {
  const lines: string[] = [];
  lines.push(`=== ChainStream Launch Radar @ ${result.scannedAt} ===`);
  lines.push(
    `lookback=${result.lookbackMinutes}m  fetched_trades=${result.totalTradesFetched}  signals=${result.signals.length}`,
  );
  if (result.credits) {
    lines.push(`credits_used=${result.credits.total} ${result.credits.unit}`);
  }
  lines.push("");
  if (result.signals.length === 0) {
    lines.push("(no launch signals matched the threshold; try a longer --lookback or lower --min-trades)");
    return lines.join("\n");
  }
  result.signals.slice(0, 10).forEach((sig, idx) => {
    lines.push(formatSignalLine(idx, sig));
    if (sig.reasoning) lines.push(`     verdict: ${sig.reasoning}`);
  });
  return lines.join("\n");
}

function formatSignalLine(idx: number, sig: TokenLaunchSignal): string {
  const sym = sig.symbol || sig.mint.slice(0, 8);
  return `[${idx + 1}] ${sym}  trades=${sig.tradeCount}  vol=$${sig.totalVolumeUsd.toFixed(2)}  protocols=${sig.uniqueProtocols.join("/")}  first=${sig.firstSeenAt}`;
}

export function formatJson(result: ScanResult): string {
  return JSON.stringify(result, null, 2);
}
