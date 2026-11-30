# AT Scores

- Keep the service read-only. Expose GET/HEAD pages and call only auto_trader's token-gated read APIs.
- Keep tokens on the server. Keep credentials, assertions and real market holdings or snapshots out of logs, fixtures and Git.
- Verify Cloudflare Access assertions at the origin. A development bypass may bind only to an IP loopback address.
- Set `Cache-Control: no-store` on every application response.
- Use synthetic fixtures and preserve unknown values and exclusion reasons from the scoring contract.
