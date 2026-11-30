# AT Scores

AT Scores is a mobile-first, read-only view of auto_trader candidate scoring. Choose a market and run to inspect ranking, evidence readiness and exclusions. A symbol page shows the stored factors and level plan at the run cutoff. Watch and Retro are placeholders.

The Next.js App Router renders score data on the server from the token-gated [candidate-scoring v1 contract](https://github.com/mgh3326/auto_trader/pull/2831). The process keeps up to 16 immutable run details in memory by run ID and fetches the run list on each request. The run picker shows the latest 100 runs per market. A bookmarked run can be opened by ID.

## Configuration

| Variable | Required value |
| --- | --- |
| `AUTO_TRADER_URL` | HTTPS origin for the upstream API |
| `AUTO_TRADER_READ_TOKEN` | Token for the upstream candidate-scoring read gate |
| `CF_ACCESS_TEAM_DOMAIN` | Bare team hostname such as `team.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | Access application audience |
| `CF_ACCESS_ALLOWED_EMAILS` | Comma-separated exact email addresses |

Serve behind Cloudflare Access. The origin middleware validates the signed assertion using the team’s JWKS, a 30-second clock tolerance, and the email allowlist. Startup validates these settings. The read token lives in server environment only. Application responses use `Cache-Control: no-store`. Incoming browser methods are limited to GET and HEAD. The service has no database connection or trading mutations.

## Run

Use Node.js 22.18 or later and pnpm via Corepack.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm lint
pnpm test
pnpm build
pnpm start
```

Use `pnpm dev` for local development with Access enabled. For a loopback-only development session, `pnpm dev:loopback` binds to `127.0.0.1` and permits skipping Access. Set the upstream URL and token in either mode. With the bypass, a loopback HTTP origin can serve synthetic contract responses. The fixtures under `test/` come from the upstream v1 examples and contain only synthetic data.

The Dockerfile runs Next.js standalone output as the non-root Node user on port 8080. Runtime configuration is supplied through the same environment variables.
