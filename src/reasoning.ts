import type { TokenLaunchSignal } from "./types.js";

interface AnthropicMessage {
  content: Array<{ type: string; text?: string }>;
}

interface AnthropicClient {
  messages: {
    create: (req: {
      model: string;
      max_tokens: number;
      messages: Array<{ role: string; content: string }>;
    }) => Promise<AnthropicMessage>;
  };
}

type AnthropicCtor = new (opts: { apiKey: string }) => AnthropicClient;

/**
 * Optional Claude AI reasoning layer. Skipped silently if @anthropic-ai/sdk
 * is not installed or no API key is provided.
 *
 * The model is asked to deliver a 1-2 sentence "signal vs noise" verdict so
 * downstream consumers can filter pump-and-dump style activity quickly.
 */
export async function reasonAboutSignal(
  signal: TokenLaunchSignal,
  anthropicApiKey: string,
): Promise<string> {
  if (!anthropicApiKey) {
    throw new Error("Anthropic API key required for reasoning");
  }

  let Anthropic: AnthropicCtor;
  try {
    // @ts-expect-error optional peer dep, may not be installed
    const mod = await import("@anthropic-ai/sdk");
    Anthropic = (mod.default ?? mod) as AnthropicCtor;
  } catch {
    throw new Error(
      "@anthropic-ai/sdk is not installed; run `npm install @anthropic-ai/sdk` to enable reasoning",
    );
  }

  const client = new Anthropic({ apiKey: anthropicApiKey });
  const prompt = buildPrompt(signal);

  const message = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 200,
    messages: [{ role: "user", content: prompt }],
  });

  const block = message.content[0];
  if (block && block.type === "text" && typeof block.text === "string") {
    return block.text.trim();
  }
  return "(no reasoning produced)";
}

function buildPrompt(signal: TokenLaunchSignal): string {
  const sample = signal.recentTrades
    .slice(0, 3)
    .map(
      (t) =>
        `${t.blockTime}  ${t.protocol}  buy ${t.buyAmount.toFixed(4)} of ${t.buySymbol || t.buyMint.slice(0, 6)} @ $${t.buyPriceUsd.toFixed(6)}`,
    )
    .join("\n");
  return [
    "You are a Solana memecoin launch analyst.",
    "Given the following early-trade signal, write 1-2 sentences classifying it as 'signal' (worth a closer look) or 'noise' (likely pump-and-dump or low-quality launch).",
    "Be specific: cite trade count, protocol diversity, price progression. Do NOT recommend buying.",
    "",
    `Token mint: ${signal.mint}`,
    `Symbol: ${signal.symbol || "(unknown)"}`,
    `First seen: ${signal.firstSeenAt}`,
    `Total trades in window: ${signal.tradeCount}`,
    `Total volume USD: $${signal.totalVolumeUsd.toFixed(2)}`,
    `Protocols seen: ${signal.uniqueProtocols.join(", ")}`,
    "",
    "Sample trades:",
    sample,
  ].join("\n");
}
