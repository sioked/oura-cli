import crypto from "node:crypto";

export type OAuthTokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number;
};

export function generateState(bytes = 16): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function generateAuthUrl(args: {
  clientId: string;
  redirectUri: string;
  scopes: string[];
  state?: string;
}): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: args.clientId,
    redirect_uri: args.redirectUri,
    scope: args.scopes.join(" "),
  });
  if (args.state) params.set("state", args.state);

  return `https://cloud.ouraring.com/oauth/authorize?${params.toString()}`;
}

export async function exchangeCodeForTokens(args: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
}): Promise<OAuthTokenResponse> {
  const params = new URLSearchParams({
    grant_type: "authorization_code",
    code: args.code,
    redirect_uri: args.redirectUri,
    client_id: args.clientId,
    client_secret: args.clientSecret,
  });

  const resp = await fetch("https://api.ouraring.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error(`Token exchange failed (${resp.status}): ${body || resp.statusText}`);
  }

  return (await resp.json()) as OAuthTokenResponse;
}

export async function refreshTokens(args: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<OAuthTokenResponse> {
  const params = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: args.refreshToken,
    client_id: args.clientId,
    client_secret: args.clientSecret,
  });

  const resp = await fetch("https://api.ouraring.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error(`Token refresh failed (${resp.status}): ${body || resp.statusText}`);
  }

  return (await resp.json()) as OAuthTokenResponse;
}

