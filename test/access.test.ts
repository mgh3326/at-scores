import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readConfig } from "../lib/config";
import { proxy } from "../proxy";
import { testEnv } from "./config";

const issuer = "https://" + testEnv.CF_ACCESS_TEAM_DOMAIN;
const passThrough = "x-middleware-next";
let key: CryptoKey;
let fetchKeys: ReturnType<typeof vi.fn<(url: string | URL | Request) => Promise<Response>>>;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  key = pair.privateKey;
  const jwk = { ...await exportJWK(pair.publicKey), kid: "fixture-key", alg: "RS256" };
  fetchKeys = vi.fn(async (url: string | URL | Request) => {
    expect(String(url)).toBe(issuer + "/cdn-cgi/access/certs");
    return Response.json({ keys: [jwk] });
  });
});

async function token(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: issuer, aud: ["elsewhere", testEnv.CF_ACCESS_AUD], exp: now + 120, nbf: now - 60,
    email: "OPERATOR@example.invalid", ...overrides,
  }).setProtectedHeader({ alg: "RS256", kid: "fixture-key" }).sign(key);
}

function request(assertion?: string, method = "GET") {
  const headers = new Headers({ "Cf-Access-Authenticated-User-Email": "operator@example.invalid" });
  if (assertion) headers.set("Cf-Access-Jwt-Assertion", assertion);
  return new Request("https://scores.example.invalid/watch", { method, headers });
}

describe("Access middleware", () => {
  it("passes only signed, current assertions for the configured application and identity", async () => {
    for (const [name, value] of Object.entries(testEnv)) vi.stubEnv(name, value);
    vi.stubGlobal("fetch", fetchKeys);
    const valid = await token();
    for (const [assertion, expected] of [
      [valid, 200],
      [await token({ exp: 0 }), 401],
      [await token({ aud: "wrong-audience" }), 401],
      [await token({ iss: "https://another.cloudflareaccess.com" }), 401],
      [await token({ email: "unknown@example.invalid" }), 401],
      [await token({ nbf: Math.floor(Date.now() / 1000) + 120 }), 401],
      [await token({ exp: undefined }), 401],
      [valid.split(".").slice(0, 2).join(".") + ".AQ", 401],
      [undefined, 401],
    ] as const) {
      const response = await proxy(request(assertion));
      expect(response.status).toBe(expected);
      expect(response.headers.get(passThrough)).toBe(expected === 200 ? "1" : null);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    const response = await proxy(request(valid, "POST"));
    expect(response.status).toBe(405);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetchKeys).toHaveBeenCalledTimes(1);
    expect(String(fetchKeys.mock.calls[0]?.[0])).toBe(issuer + "/cdn-cgi/access/certs");
  });

  it("validates startup config and confines the development bypass to the bound loopback origin", () => {
    expect(() => readConfig({ ...testEnv, CF_ACCESS_AUD: undefined })).toThrow();
    expect(() => readConfig({ ...testEnv, CF_ACCESS_ALLOWED_EMAILS: "*@example.invalid" })).toThrow();
    expect(() => readConfig({ ...testEnv, CF_ACCESS_TEAM_DOMAIN: "not-cloudflare.invalid" })).toThrow();
    expect(() => readConfig({
      ...testEnv, NODE_ENV: "development", AT_SCORES_DEV: "1", __NEXT_PRIVATE_ORIGIN: "http://0.0.0.0:3000",
    })).toThrow();
    expect(() => readConfig({
      ...testEnv, NODE_ENV: "production", AT_SCORES_DEV: "1", __NEXT_PRIVATE_ORIGIN: "http://127.0.0.1:3000",
    })).toThrow();
    expect(readConfig({
      ...testEnv, NODE_ENV: "development", AT_SCORES_DEV: "1", __NEXT_PRIVATE_ORIGIN: "http://127.0.0.1:3000",
    }).dev).toBe(true);
  });
});

it("skips Access only for the loopback development request", async () => {
  for (const [name, value] of Object.entries({
    NODE_ENV: "development",
    AT_SCORES_DEV: "1",
    __NEXT_PRIVATE_ORIGIN: "http://127.0.0.1:3000",
    AUTO_TRADER_URL: "http://127.0.0.1:3001",
    AUTO_TRADER_READ_TOKEN: "fixture-only",
    CF_ACCESS_TEAM_DOMAIN: undefined,
    CF_ACCESS_AUD: undefined,
    CF_ACCESS_ALLOWED_EMAILS: undefined,
  })) vi.stubEnv(name, value);
  const local = await proxy(new Request("http://127.0.0.1:3000/"));
  expect(local.headers.get(passThrough)).toBe("1");
  expect((await proxy(request())).status).toBe(401);
});
