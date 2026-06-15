# Feature 01: Provider Matrix And Relay Stabilization

## Product Value

LintSense users can generate a design system with any advertised AI provider through a predictable, private, and supportable transport path. Provider choice must not persist credentials, leak request content, or fail because stale settings select an unsupported route.

## User Or Owner Story

As a Figma designer using my preferred AI provider,

I want LintSense to preserve non-secret provider preferences while keeping credentials session-only and selecting the correct direct or relay transport,

So that generation works without exposing keys or requiring me to understand iframe CORS behavior.

## Scope

- Define one canonical provider capability contract for provider identity, transport, default model, model suggestions, credential requirement, and response extraction.
- Keep provider credentials in UI session memory only; sanitize and migrate persisted settings without exposing legacy values.
- Route Anthropic and Local directly and require hosted providers to use the fixed loopback relay at `http://localhost:8787`.
- Harden the bundled relay with provider-aware upstream validation, origin checks, safe headers, bounded requests/responses, timeout handling, redirect rejection, and redacted errors/logging.
- Align provider UI, error states, model overrides, manifest permissions, tests, and documentation with the approved contracts.

## Out Of Scope

- Publishing `lintsense-relay` to npm or claiming it is available through `npx`.
- Custom relay URLs, custom relay ports, remote relays, hosted LintSense infrastructure, or arbitrary upstream proxies.
- Provider account setup, billing, model entitlement management, or agent-run live provider requests.
- Adding providers or domains beyond the currently advertised matrix.
- Merge intelligence, token health, snapshots, or other later roadmap candidates.

## Dependencies

- Prior features: Existing v2 generation flow and the partial C01 changes on branch `v3-ds-specialist`.
- External services: Figma runtime; optional human-run Anthropic, Local, OpenAI, and Gemini checks.
- Human setup: The human starts the relay and enters any real credentials directly in the plugin during live walkthrough steps.

## Design And Architecture Notes

### C01-A: Settings And Provider Contract

- Use one canonical capability map instead of duplicating provider metadata across types, core logic, and UI.
- Transport values should distinguish no-network, direct, local, and relay-required behavior.
- Persist only non-secret settings. Credentials must stay in component/session state and must not enter `PluginSettings`, `figma.clientStorage`, copied settings, diagnostics, reports, or logs.
- On load/save, remove legacy credential fields from persisted settings without returning or printing their values.
- Preserve provider choice, model choice, Local base URL, locale, theme, and other non-secret preferences.
- Local generation must use the active Local credential and model values rather than legacy global fields.
- Model suggestions must allow a free-text override where provider model availability can vary.

### C01-B: Relay Hardening

- Keep the relay loopback-only at `127.0.0.1:8787` / `localhost:8787`.
- The relay envelope must identify the provider; derive or validate the permitted upstream host and path from that identity.
- Permit HTTPS upstreams only. Reject redirects instead of following them automatically.
- Allow only headers needed by the selected provider and never log headers, bodies, prompts, or credential-bearing query strings.
- Accept Figma's null-origin browser request and non-browser local requests; reject unrelated webpage origins.
- Enforce request-body, upstream-response, and timeout limits with actionable redacted errors.
- Expose a testable server or request-handler boundary so validation can be exercised without opening sockets.

### C01-C: UI, Documentation, And Verification

- Hosted providers always explain and use the fixed relay path; Anthropic and Local never inherit stale relay state.
- Provider switching must preserve non-secret per-provider model choices without carrying credentials across providers.
- Errors must distinguish relay unavailable, Local unavailable, rejected upstream, invalid credential, rate limit, malformed response, and timeout where the available response permits.
- Remove hosted upstream domains from the Figma manifest when the plugin no longer contacts them directly.
- Documentation must describe local repo execution truthfully and must not claim unpublished package availability or unsupported relay customization.

## Human-In-The-Loop Gates

MUST involve human:

- Starting the relay or another local service.
- Entering or using real provider credentials.
- Running real external provider calls.
- Adding providers or domains, publishing the relay, configuring a remote/custom relay, changing remotes, pushing, or publishing the plugin.

SHOULD involve human:

- Changes to provider labels, default model suggestions, error wording, or the live release-test matrix.

Agent may decide:

- Internal provider metadata shape, helper boundaries, validation constants, test fixtures, and UI implementation details consistent with this spec.

## Acceptance Criteria

- Copy-paste and Instant Draft make no network request.
- Persisted settings contain no credential fields or values after load/save migration.
- Closing and reopening the plugin clears credentials while preserving non-secret provider and model preferences.
- Legacy persisted credentials are deleted without being displayed, copied, logged, or returned to the UI.
- Every advertised provider has an exhaustive capability entry, request builder, response extractor, model input, transport rule, and actionable failure path.
- Anthropic and Local always use direct transport; hosted providers always use the fixed relay.
- Provider switching cannot silently apply stale relay behavior or another provider's credential.
- Local generation reads the Local model and optional credential selected in the current session.
- Hosted model suggestions allow a free-text model override.
- The relay rejects unknown providers, protocols, hosts, paths, origins, headers, redirects, oversized bodies/responses, and timed-out upstreams.
- Relay responses, errors, and logs do not expose request bodies, prompts, headers, credential values, or credential-bearing query strings.
- The Figma manifest contains only domains the plugin contacts directly.
- README and relay documentation provide truthful local run instructions and do not claim unpublished `npx` availability.
- `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, relay syntax checks, and focused relay tests pass.

## Manual Test Flows

### Flow 1: Session-Only Credentials

1. Open the plugin and select a credentialed provider.
2. Enter a fake sentinel credential and change the provider/model preferences.
3. Close and reopen the plugin.
4. Confirm the credential is empty while non-secret choices remain.
5. Copy settings or diagnostics and confirm the sentinel value is absent.

### Flow 2: Direct Transport

1. With human-controlled credentials or Local configuration, select Anthropic and then Local.
2. Generate against each human-prepared endpoint.
3. Confirm neither path attempts to call the relay and errors point to the selected direct endpoint.

### Flow 3: Hosted Relay Transport

1. Start the relay manually.
2. Select OpenAI and Gemini in turn, entering credentials only in the plugin.
3. Generate and confirm both requests use `http://localhost:8787`.
4. Confirm no credential or prompt content appears in relay logs.

### Flow 4: Relay Boundaries

1. Stop the relay and confirm the plugin reports an actionable relay-unavailable error.
2. Exercise invalid credential, rate-limit, and malformed-response cases where the human test setup permits.
3. Send focused local test requests for disallowed origin/upstream, redirect, oversized payload, and timeout behavior.
4. Confirm each request is rejected with a redacted error.

## Automated Test Plan

- Unit tests: Provider capability exhaustiveness, builders, extractors, transport selection, provider switching, per-provider model behavior, settings sanitization, and legacy migration.
- Relay tests: Injected/fake upstream transport covering provider envelope validation, origin policy, protocols, hosts, paths, headers, redirects, limits, timeout, and error redaction without opening a real provider connection.
- UI-focused logic tests: Session-only credential behavior and persistence payloads where practical in the existing test harness.
- Regression gates: Existing pure logic tests plus typecheck, lint, format check, and production build.

## Walkthrough Requirements

- Required environment: Node.js project dependencies already available, Figma desktop, disposable Figma file, and loopback port 8787 available.
- Required accounts or services: Human-controlled Anthropic, Local OpenAI-compatible server, OpenAI, and Gemini access for live flows.
- Human actions needed: Start the relay/local server, enter credentials, initiate live provider calls, and inspect Figma network permission prompts.
- Evidence to capture: Automated check output, provider-state screenshots, relay health response, redacted logs, persistence/reopen result, and error-state screenshots.
- Suggested walkthrough focus: Credential persistence boundary, transport correctness after provider switching, relay rejection behavior, and truthful setup documentation.

## Implementation Notes

- Suggested files or modules: `src/shared/types.ts`, `src/shared/messages.ts`, `src/code.ts`, `src/core/ai.ts`, `src/ui/aiClient.ts`, `src/ui.tsx`, `src/ui/i18n.ts`, `manifest.json`, `relay/`, `test/sanity.ts`, and relevant README files.
- Existing patterns to follow: Pure request builders and extractors in `src/core`, thin fetch orchestration in `src/ui`, exhaustive TypeScript unions, and zero-dependency Node relay code.
- Generated artifacts to watch: `dist/` output from test/build commands; report generated churn separately.

## Implementation Readiness Check

This feature is ready for implementation:

- Scope is bounded as three sequential internal slices.
- Acceptance criteria are testable.
- Privacy, transport, manifest, and walkthrough decisions are approved.
- Live external checks remain human-run.
- The approved walkthrough is `docs/walkthroughs/feature-01-provider-matrix-relay.md`.
