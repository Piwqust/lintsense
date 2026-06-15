# LintSense relay

The bundled zero-dependency relay lets the LintSense Figma iframe call hosted AI providers through the fixed loopback address `http://localhost:8787`.

Anthropic, Ollama on `localhost:11434`, and LM Studio on `localhost:1234` are direct connections and never use this relay.

## Run from this repository

Requires Node.js 18 or newer and the existing repository checkout.

```bash
node relay/index.js
```

The relay always binds `127.0.0.1:8787`. Ports, bind addresses, remote relays, and arbitrary upstreams are not configurable.

## Security boundary

- Accepts browser requests only from Figma's `null` origin; requests without an `Origin` header are allowed for local tooling.
- Requires a known provider identity and an exact HTTPS host/path for that provider.
- Allows only the provider's required request headers.
- Rejects redirects, oversized requests, oversized responses, and timed-out upstreams.
- Logs only provider identity, status, and redacted event codes.
- Never logs or returns request bodies, prompts, headers, credentials, query strings, or upstream error details.
- Keeps no state and writes nothing to disk.

## Endpoints

`GET /health` returns a minimal liveness response.

`POST /proxy` accepts the internal LintSense envelope:

```json
{
  "provider": "openai",
  "url": "https://api.openai.com/v1/chat/completions",
  "headers": {
    "content-type": "application/json",
    "authorization": "Bearer <session credential>"
  },
  "body": {
    "model": "gpt-4o",
    "messages": []
  }
}
```

The provider, URL, and headers must match the built-in contract. Relay-level failures return a redacted `{ "ok": false, "error": "<code>" }` response.

## Local tests

Tests exercise the request handler directly and do not open a socket:

```bash
node relay/test.js
```
