import { createRemoteJWKSet, customFetch, jwtVerify } from "jose";
import { normalizeEmail } from "./config.ts";

export function accessVerifier(
  { issuer, audience, emails }: { issuer: string; audience: string; emails: Set<string> },
  fetchKeys: typeof fetch = fetch,
) {
  let retryAfter = 0;
  const keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer), {
    timeoutDuration: 3_000,
    cacheMaxAge: 600_000,
    cooldownDuration: 60_000,
    [customFetch]: async (url, options) => {
      if (Date.now() < retryAfter) throw new Error("Access JWKS temporarily unavailable");
      try {
        const response = await fetchKeys(url, { ...options, redirect: "error", cache: "no-store" });
        const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
        if (response.status !== 200 || contentType !== "application/json") {
          throw new Error("Invalid Access JWKS response");
        }
        return response;
      } catch (error) {
        retryAfter = Date.now() + 10_000;
        throw error;
      }
    },
  });
  return async (assertion: string | null) => {
    if (!assertion || assertion.length > 8192 || assertion.includes(",")) return false;
    try {
      const { payload } = await jwtVerify(assertion, keys, {
        algorithms: ["RS256"], issuer, audience, clockTolerance: 30,
        requiredClaims: ["exp", "iss", "aud"],
      });
      return typeof payload.email === "string" && emails.has(normalizeEmail(payload.email));
    } catch {
      return false;
    }
  };
}
