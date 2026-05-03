#!/usr/bin/env node
import { Command } from "commander";
import readline from "node:readline";
import { generateAuthUrl, exchangeCodeForTokens } from "./lib/oauth.js";
import { readConfig, writeConfig } from "./lib/config.js";
import { ouraGet } from "./lib/api.js";

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    }),
  );
}

function extractCode(input: string): string {
  // Accept either a raw code, or a full redirect URL containing ?code=...
  try {
    const u = new URL(input);
    const code = u.searchParams.get("code");
    if (code) return code;
  } catch {
    // ignore
  }
  return input;
}

const program = new Command();
program.name("oura").description("Oura API v2 CLI (OAuth2)").version("0.1.0");

const auth = program.command("auth").description("OAuth setup and tokens");

auth
  .command("setup")
  .description("Save OAuth client config")
  .requiredOption("--client-id <id>")
  .requiredOption("--client-secret <secret>")
  .requiredOption("--redirect-uri <uri>")
  .option(
    "--scopes <scopes>",
    "Space-separated scopes (default: personal daily workout session heart_rate)",
  )
  .action((opts) => {
    const cfg = readConfig();
    const scopes = String(opts.scopes || "personal daily workout session heart_rate").split(/\s+/).filter(Boolean);
    writeConfig({
      ...cfg,
      auth: {
        clientId: opts.clientId,
        clientSecret: opts.clientSecret,
        redirectUri: opts.redirectUri,
        scopes,
      },
    });
    process.stdout.write("Saved Oura OAuth config. Next: oura auth login\n");
  });

auth
  .command("status")
  .description("Show whether we have tokens")
  .action(() => {
    const cfg = readConfig();
    const hasAuth = Boolean(cfg.auth?.clientId && cfg.auth?.clientSecret && cfg.auth?.redirectUri);
    const hasTokens = Boolean(cfg.tokens?.access_token && cfg.tokens?.refresh_token);
    const expiresAt = cfg.tokens?.expires_at ? new Date(cfg.tokens.expires_at).toISOString() : null;

    process.stdout.write(
      JSON.stringify(
        {
          hasAuth,
          hasTokens,
          expiresAt,
        },
        null,
        2,
      ) + "\n",
    );
  });

auth
  .command("login")
  .description(
    "Interactive login. Opens an auth URL and asks you to paste back the redirect URL (or code) to exchange for tokens.",
  )
  .action(async () => {
    const cfg = readConfig();
    if (!cfg.auth) throw new Error("Missing auth config. Run: oura auth setup ...");

    const url = generateAuthUrl({
      clientId: cfg.auth.clientId,
      redirectUri: cfg.auth.redirectUri,
      scopes: cfg.auth.scopes,
    });

    process.stdout.write("Open this URL in a browser and approve:\n\n");
    process.stdout.write(url + "\n\n");
    process.stdout.write(
      "After approval you’ll be redirected. Copy/paste the FULL redirected URL here (or just the ?code=... value).\n",
    );

    const pasted = await prompt("Paste redirect URL (or code): ");
    const code = extractCode(pasted);

    const tokens = await exchangeCodeForTokens({
      clientId: cfg.auth.clientId,
      clientSecret: cfg.auth.clientSecret,
      redirectUri: cfg.auth.redirectUri,
      code,
    });

    writeConfig({
      ...cfg,
      tokens: {
        ...tokens,
        expires_at: Date.now() + tokens.expires_in * 1000,
      },
    });

    process.stdout.write("✅ Tokens saved. Try: oura pull --days 7 --json\n");
  });

program
  .command("pull")
  .description("Pull Oura data for analysis")
  .option("--days <n>", "Pull last N days (default 7)", "7")
  .option("--to <yyyy-mm-dd>", "End date (inclusive) - defaults to today")
  .option("--json", "Output JSON (default true)")
  .action(async (opts) => {
    const days = Number(opts.days || 7);
    const end = opts.to ? new Date(`${opts.to}T00:00:00Z`) : new Date();
    const start = new Date(end);
    start.setUTCDate(end.getUTCDate() - (days - 1));

    const fmt = (d: Date) => d.toISOString().slice(0, 10);

    const start_date = fmt(start);
    const end_date = fmt(end);

    const [readiness, sleep, activity, workouts] = await Promise.all([
      ouraGet<any>("/v2/usercollection/daily_readiness", { start_date, end_date }),
      ouraGet<any>("/v2/usercollection/daily_sleep", { start_date, end_date }),
      ouraGet<any>("/v2/usercollection/daily_activity", { start_date, end_date }),
      ouraGet<any>("/v2/usercollection/workout", { start_date, end_date }),
    ]);

    process.stdout.write(
      JSON.stringify(
        {
          range: { start_date, end_date },
          readiness,
          sleep,
          activity,
          workouts,
        },
        null,
        2,
      ) + "\n",
    );
  });

program.parseAsync(process.argv).catch((err: any) => {
  const exitCode = typeof err?.exitCode === "number" ? err.exitCode : 1;
  process.stderr.write(String(err?.message || err) + "\n");
  process.exit(exitCode);
});

