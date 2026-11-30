import { NextResponse } from "next/server";
import { accessVerifier } from "./lib/access";
import { readConfig } from "./lib/config";

let verify: ReturnType<typeof accessVerifier> | undefined;

export async function proxy(request: Request) {
  const cfg = readConfig(process.env);
  const headers = { "Cache-Control": "no-store" };
  if (!cfg.dev) verify ??= accessVerifier(cfg);
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const authorized = cfg.dev
    ? /^127\.0\.0\.1(?::\d+)?$/.test(host)
    : await verify?.(request.headers.get("Cf-Access-Jwt-Assertion"));
  if (!authorized) {
    return new NextResponse("Access denied", { status: 401, headers });
  }
  if (!["GET", "HEAD"].includes(request.method)) {
    return new NextResponse("Method not allowed", { status: 405, headers: { ...headers, Allow: "GET, HEAD" } });
  }
  return NextResponse.next({ headers });
}
