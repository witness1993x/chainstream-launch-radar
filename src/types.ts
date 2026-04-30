export interface RawDexTrade {
  Block: { Time: string; Slot?: number };
  Transaction?: { Hash?: string };
  Trade: {
    Buy: {
      Currency: { MintAddress: string; Symbol?: string; Name?: string };
      Amount: string | number;
      PriceInUSD?: string | number;
    };
    Sell: {
      Currency: { MintAddress: string; Symbol?: string };
      Amount: string | number;
    };
    Dex: { ProtocolName?: string };
  };
}

export interface NormalizedTrade {
  blockTime: string;
  txHash: string;
  protocol: string;
  buyMint: string;
  buySymbol: string;
  buyAmount: number;
  buyPriceUsd: number;
  sellMint: string;
  sellAmount: number;
}

export interface TokenLaunchSignal {
  mint: string;
  symbol: string;
  firstSeenAt: string;
  tradeCount: number;
  totalVolumeUsd: number;
  uniqueProtocols: string[];
  recentTrades: NormalizedTrade[];
  reasoning?: string;
}

export interface ScanOptions {
  lookbackMinutes: number;
  minTradeCount: number;
  endpoint: string;
  apiKey: string;
  withReasoning: boolean;
  anthropicKey?: string;
}

export interface CreditsInfo {
  total: number;
  unit: string;
  cubes: Array<{ cube: string; credits: number; row_count?: number }>;
}

export interface ScanResult {
  scannedAt: string;
  lookbackMinutes: number;
  totalTradesFetched: number;
  signals: TokenLaunchSignal[];
  credits?: CreditsInfo;
}
