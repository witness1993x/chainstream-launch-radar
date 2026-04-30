import type { CreditsInfo, RawDexTrade } from "./types.js";

export interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string; path?: string[] }>;
  extensions?: { credits?: CreditsInfo };
}

export interface ChainStreamClientOptions {
  endpoint: string;
  apiKey: string;
  userAgent?: string;
  fetchImpl?: typeof fetch;
}

export class ChainStreamError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly graphqlErrors?: Array<{ message: string; path?: string[] }>,
  ) {
    super(message);
    this.name = "ChainStreamError";
  }
}

export class ChainStreamClient {
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly userAgent: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ChainStreamClientOptions) {
    if (!options.endpoint) {
      throw new ChainStreamError("ChainStream endpoint is required");
    }
    if (!options.apiKey) {
      throw new ChainStreamError("ChainStream API key is required");
    }
    this.endpoint = options.endpoint;
    this.apiKey = options.apiKey;
    this.userAgent = options.userAgent ?? "chainstream-launch-radar/0.1.0";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async query<T>(
    query: string,
    variables: Record<string, unknown> = {},
  ): Promise<GraphQLResponse<T>> {
    const response = await this.fetchImpl(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-API-KEY": this.apiKey,
        "User-Agent": this.userAgent,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new ChainStreamError(
        `HTTP ${response.status} from ChainStream: ${detail.slice(0, 240)}`,
        response.status,
      );
    }

    const payload = (await response.json()) as GraphQLResponse<T>;
    if (payload.errors && payload.errors.length > 0) {
      throw new ChainStreamError(
        `GraphQL errors: ${payload.errors.map((e) => e.message).join("; ")}`,
        response.status,
        payload.errors,
      );
    }
    return payload;
  }

  async fetchRecentSolanaTrades(opts: {
    sinceIso: string;
    limit?: number;
  }): Promise<{ trades: RawDexTrade[]; credits?: CreditsInfo }> {
    const limit = opts.limit ?? 50;
    const query = `
      query LaunchRadarRecentTrades($since: DateTime!, $limit: Int!) {
        Solana {
          DEXTrades(
            limit: { count: $limit }
            orderBy: { descending: Block_Time }
            where: { Block: { Time: { since: $since } } }
          ) {
            Block { Time Slot }
            Transaction { Hash }
            Trade {
              Buy {
                Currency { MintAddress Symbol Name }
                Amount
                PriceInUSD
              }
              Sell {
                Currency { MintAddress Symbol }
                Amount
              }
              Dex { ProtocolName }
            }
          }
        }
      }
    `;
    const payload = await this.query<{ Solana: { DEXTrades: RawDexTrade[] } }>(
      query,
      { since: opts.sinceIso, limit },
    );
    const trades = payload.data?.Solana?.DEXTrades ?? [];
    return { trades, credits: payload.extensions?.credits };
  }
}
