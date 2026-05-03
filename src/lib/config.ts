import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type OuraAuthConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
};

export type OuraTokenSet = {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number;
  /** epoch ms */
  expires_at: number;
};

export type OuraConfig = {
  auth?: OuraAuthConfig;
  tokens?: OuraTokenSet;
};

export function configPath(): string {
  return path.join(os.homedir(), ".config", "oura-cli", "config.json");
}

export function readConfig(): OuraConfig {
  const p = configPath();
  if (!fs.existsSync(p)) return {};
  const raw = fs.readFileSync(p, "utf8");
  return JSON.parse(raw) as OuraConfig;
}

export function writeConfig(cfg: OuraConfig): void {
  const p = configPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2), { encoding: "utf8", mode: 0o600 });

  // Ensure perms stay tight even if umask interfered.
  try {
    fs.chmodSync(p, 0o600);
  } catch {
    // best-effort
  }
}

export function requireAuth(cfg: OuraConfig): Required<OuraConfig>["auth"] {
  if (!cfg.auth?.clientId || !cfg.auth?.clientSecret || !cfg.auth?.redirectUri) {
    throw new Error(
      "Missing OAuth config. Run: oura auth setup --client-id ... --client-secret ... --redirect-uri ...",
    );
  }
  return cfg.auth;
}

export function requireTokens(cfg: OuraConfig): Required<OuraConfig>["tokens"] {
  if (!cfg.tokens?.access_token || !cfg.tokens?.refresh_token) {
    throw new Error("Missing tokens. Run: oura auth login");
  }
  return cfg.tokens;
}

