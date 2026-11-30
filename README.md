# AT Scores

AT Scores is a mobile-first, read-only view of auto_trader candidate scoring. The score board shows market and run history, ranking, readiness and exclusions. Expand a row to preview its factors or open the symbol page to see the stored factor inputs and level plan at the run cutoff. Watch and Retro are placeholders.

SvelteKit renders the first page on the server. Browser navigation changes markets, and the score board sorts, filters and expands rows locally. Server loads call the token-gated [candidate-scoring v1 API](https://github.com/mgh3326/auto_trader/pull/2831). The process keeps up to 16 immutable run details in memory by run ID and retrieves the latest 100 runs for the selected market.

## Configuration

| Variable | Required value |
| --- | --- |
| `AUTO_TRADER_URL` | HTTPS origin for the upstream API |
| `AUTO_TRADER_READ_TOKEN` | Token for the upstream candidate-scoring read gate |
| `CF_ACCESS_TEAM_DOMAIN` | Bare team hostname such as `team.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | Access application audience |
| `CF_ACCESS_ALLOWED_EMAILS` | Comma-separated exact email addresses |

Serve behind Cloudflare Access. The server hook validates the signed assertion with the team's JWKS, 30-second clock tolerance and the email allowlist. Startup validates configuration. The private read token is used only from the server load call path. Application responses use `Cache-Control: no-store`. Routes accept GET and HEAD. There are no database connections or trading mutations.

## Run

Use Node.js 22.22.2 or later and pnpm via Corepack. The check command uses gitleaks from PATH or runs the pinned version via Go.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
pnpm start
```

Use `pnpm dev` for local development with Access enabled. The development server binds to `127.0.0.1`. Use `pnpm dev:loopback` to bypass Access on that listener and allow a loopback HTTP upstream. Both commands require the upstream URL and token. The fixtures under `test/` match the synthetic examples at upstream PR head `f80f7bee98eca1810c97f58f6722be245850a8d5`.

The Dockerfile runs the SvelteKit Node adapter output as the non-root Node user on port 8080. Runtime configuration uses the same environment variables. Outside Docker, the listener defaults to `127.0.0.1:8080`. Set `HOST`, `PORT` and the public HTTPS `ORIGIN` when running behind a proxy.

## Container image

`.github/workflows/image.yml` publishes `ghcr.io/mgh3326/rowskim` for each commit on `main`. The push runs only after the `check` job passes for that same commit.

| Tag | Meaning |
| --- | --- |
| `sha-<7>` | The commit, short SHA. Set on every publish. |
| `deploy` | Moving tag on the `main` head. The `promote` job moves it by digest after the `sha-<7>` image is pushed, and only while that commit is still the `main` tip. A rerun of an older run leaves it alone. |

The image is built for `linux/amd64` and `linux/arm64` and has no provenance attestation. Its OCI labels are `org.opencontainers.image.revision` (full commit SHA) and `org.opencontainers.image.source`. The image contains no secrets and takes no build arguments.

Image contract:

- The listener is `HOST=0.0.0.0` and `PORT=8080`. Change `PORT` to move it.
- `ORIGIN` is the public HTTPS origin. Set it when the service sits behind a proxy.
- Supply the five variables in the Configuration table at run time. The process exits at startup when one is missing or invalid. No value is baked into the image.
- The process runs as the non-root `node` user.
- Health: `GET /healthz` (and `HEAD`) returns `200 ok` with `Cache-Control: no-store`. This route is the one exception to Cloudflare Access: it runs before the Access check and makes no upstream call. Any other method returns `405`. Every other route still requires a verified assertion.
