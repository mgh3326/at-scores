const emailPattern = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
const teamPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/;

export function normalizeEmail(value: string) {
  return value.trim().replace(/[A-Z]/g, (char) => char.toLowerCase());
}

export function readConfig(env: Record<string, string | undefined>) {
  const dev = env.AT_SCORES_DEV === "1";
  // Next records the bound origin before loading instrumentation.
  if (dev && (env.NODE_ENV !== "development" ||
    !/^http:\/\/127\.0\.0\.1:\d+$/.test(env.__NEXT_PRIVATE_ORIGIN ?? ""))) {
    throw new Error("Use pnpm dev:loopback for the Access bypass");
  }
  const team = env.CF_ACCESS_TEAM_DOMAIN?.trim().toLowerCase() ?? "";
  const audience = env.CF_ACCESS_AUD?.trim() ?? "";
  const emails = new Set((env.CF_ACCESS_ALLOWED_EMAILS ?? "").split(",").map(normalizeEmail).filter(Boolean));
  if (!dev || team || audience || emails.size) {
    if (!teamPattern.test(team) || !/^[A-Za-z0-9_-]{8,}$/.test(audience)) {
      throw new Error("Configure CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD");
    }
    if (!emails.size || [...emails].some((email) => !emailPattern.test(email))) {
      throw new Error("CF_ACCESS_ALLOWED_EMAILS requires exact email addresses");
    }
  }
  const upstream = new URL(env.AUTO_TRADER_URL ?? "invalid:");
  const localHTTP = dev && upstream.protocol === "http:" &&
    ["127.0.0.1", "[::1]"].includes(upstream.hostname);
  if (!upstream.hostname || upstream.username || upstream.password || upstream.search ||
      upstream.hash || upstream.pathname !== "/" || (upstream.protocol !== "https:" && !localHTTP)) {
    throw new Error("AUTO_TRADER_URL must be an HTTPS origin or a loopback HTTP origin in development");
  }
  const token = env.AUTO_TRADER_READ_TOKEN;
  if (!token || !/^[\x21-\x7e]+$/.test(token)) {
    throw new Error("Configure AUTO_TRADER_READ_TOKEN");
  }
  return { dev, issuer: `https://${team}`, audience, emails, upstream: upstream.origin, token };
}
