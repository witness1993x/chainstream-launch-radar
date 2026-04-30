#!/usr/bin/env node
import { runScan } from "./scanner.js";
import { formatJson, formatPretty } from "./format.js";
import type { ScanOptions } from "./types.js";

interface CliArgs {
  command: "scan" | "help" | "version";
  lookbackMinutes: number;
  minTradeCount: number;
  endpoint: string;
  output: "pretty" | "json";
  withReasoning: boolean;
}

const HELP = `chainstream-launch-radar — real-time Solana memecoin launch + early-DEX-activity radar

Usage:
  launch-radar scan [options]
  launch-radar --help
  launch-radar --version

Options:
  --lookback <minutes>     How far back to scan (default: env LAUNCH_RADAR_LOOKBACK_MINUTES or 15)
  --min-trades <n>         Minimum trades for a token to surface (default: env LAUNCH_RADAR_MIN_TRADE_COUNT or 5)
  --endpoint <url>         ChainStream GraphQL endpoint (default: env CHAINSTREAM_GRAPHQL_ENDPOINT or graphql.chainstream.io)
  --json                   Emit JSON instead of pretty text
  --reasoning              Add Claude AI 1-2 sentence verdict per signal (requires ANTHROPIC_API_KEY and @anthropic-ai/sdk)
  --help                   Show this help
  --version                Show version

Environment:
  CHAINSTREAM_API_KEY      required
  ANTHROPIC_API_KEY        required only with --reasoning
`;

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    command: "scan",
    lookbackMinutes: Number(process.env.LAUNCH_RADAR_LOOKBACK_MINUTES ?? 15),
    minTradeCount: Number(process.env.LAUNCH_RADAR_MIN_TRADE_COUNT ?? 5),
    endpoint:
      process.env.CHAINSTREAM_GRAPHQL_ENDPOINT ?? "https://graphql.chainstream.io/graphql",
    output: "pretty",
    withReasoning: false,
  };

  let i = 0;
  if (argv[0] === "scan") {
    args.command = "scan";
    i = 1;
  } else if (argv[0] === "--help" || argv[0] === "-h") {
    args.command = "help";
    return args;
  } else if (argv[0] === "--version" || argv[0] === "-v") {
    args.command = "version";
    return args;
  }

  for (; i < argv.length; i += 1) {
    const a = argv[i];
    switch (a) {
      case "--lookback":
        args.lookbackMinutes = Number(argv[++i]);
        break;
      case "--min-trades":
        args.minTradeCount = Number(argv[++i]);
        break;
      case "--endpoint":
        args.endpoint = String(argv[++i]);
        break;
      case "--json":
        args.output = "json";
        break;
      case "--reasoning":
        args.withReasoning = true;
        break;
      case "--help":
      case "-h":
        args.command = "help";
        return args;
      case "--version":
      case "-v":
        args.command = "version";
        return args;
      default:
        throw new Error(`Unknown argument: ${a}`);
    }
  }

  if (!Number.isFinite(args.lookbackMinutes) || args.lookbackMinutes <= 0) {
    throw new Error("--lookback must be a positive number");
  }
  if (!Number.isFinite(args.minTradeCount) || args.minTradeCount <= 0) {
    throw new Error("--min-trades must be a positive number");
  }
  return args;
}

async function main(argv: string[]): Promise<number> {
  let args: CliArgs;
  try {
    args = parseCliArgs(argv);
  } catch (err) {
    process.stderr.write(`error: ${(err as Error).message}\n\n${HELP}`);
    return 2;
  }

  if (args.command === "help") {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.command === "version") {
    process.stdout.write("chainstream-launch-radar 0.1.0\n");
    return 0;
  }

  const apiKey = process.env.CHAINSTREAM_API_KEY ?? "";
  if (!apiKey) {
    process.stderr.write(
      "error: CHAINSTREAM_API_KEY is required. See .env.example.\n",
    );
    return 3;
  }

  const opts: ScanOptions = {
    lookbackMinutes: args.lookbackMinutes,
    minTradeCount: args.minTradeCount,
    endpoint: args.endpoint,
    apiKey,
    withReasoning: args.withReasoning,
    anthropicKey: process.env.ANTHROPIC_API_KEY,
  };

  if (args.withReasoning && !opts.anthropicKey) {
    process.stderr.write("warn: --reasoning requested but ANTHROPIC_API_KEY is unset; verdicts will be skipped.\n");
    opts.withReasoning = false;
  }

  try {
    const result = await runScan(opts);
    process.stdout.write(args.output === "json" ? formatJson(result) : formatPretty(result));
    process.stdout.write("\n");
    return 0;
  } catch (err) {
    process.stderr.write(`scan failed: ${(err as Error).message}\n`);
    return 1;
  }
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
