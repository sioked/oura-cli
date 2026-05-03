import { requireAuth, requireTokens, readConfig, writeConfig, type OuraTokenSet } from "./config.js";
import { refreshTokens } from "./oauth.js";

function isExpired(tokens: OuraTokenSet, skewMs = 60_000): boolean {
  return Date.now() + skewMs >= tokens.expires_at;
}

async function ensureFreshAccessToken(): Promise<string> {
  const cfg = readConfig();
  const auth = requireAuth(cfg);
  const tokens = requireTokens(cfg);

  if (!isExpired(tokens)) return tokens.access_token;

  const refreshed = await refreshTokens({
    clientId: auth.clientId,
    clientSecret: auth.clientSecret,
    refreshToken: tokens.refresh_token,
  });

  const next: OuraTokenSet = {
    ...refreshed,
    expires_at: Date.now() + refreshed.expires_in * 1000,
  };

  writeConfig({
    ...cfg,
    tokens: next,
  });

  return next.access_token;
}

export async function ouraGet<T>(path: string, query?: Record<string, string | number | undefined | null>): Promise<T> {
  const accessToken = await ensureFreshAccessToken();

  const url = new URL(`https://api.ouraring.com${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === "") continue;
      url.searchParams.set(k, String(v));
    }
  }

  const resp = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    // Mirror the other CLIs: make auth failures easy to detect.
    if (resp.status === 401 || resp.status === 403) {
      const err = new Error(`Auth failed (${resp.status}). Re-run: oura auth login`);
      (err as any).exitCode = 3;
      throw err;
    }
    throw new Error(`Oura API error (${resp.status}): ${body || resp.statusText}`);
  }

  return (await resp.json()) as T;
}

