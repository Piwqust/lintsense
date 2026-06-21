# Feature 01 Walkthrough

## Purpose

Verify that every advertised provider follows the approved transport contract, credentials remain session-only, the loopback relay rejects unsafe traffic, and user-facing setup/error guidance matches shipped behavior. This walkthrough does not publish the relay or plugin and does not give credentials to agents.

## Expected Inputs

- Feature spec: `features/01-provider-matrix-relay.md`
- Branch or commit: Implementation handoff from `v3-ds-specialist`
- Required environment: Existing Node.js dependencies, Figma desktop, disposable Figma file, loopback port 8787
- Required accounts or services: Human-controlled Anthropic, Local OpenAI-compatible, OpenAI, and Gemini access
- Human actions expected: Start local services, enter credentials, and initiate real provider requests

Never paste secrets, tokens, magic links, database URLs, or provider keys into chat or docs.

## 1. Verify Worktree

```powershell
Get-Location
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 status --short --branch
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 rev-parse HEAD
```

Expected result:

- Worktree is `C:\Users\wheny\Desktop\CODE\LintSense_v2`.
- Branch is `v3-ds-specialist`.
- Commit and expected dirty/generated state match the implementation handoff.

## 2. Install Or Prepare

Approval gate:

- Do not install dependencies or change system/global tooling during this walkthrough.
- If dependencies are missing, return the blocker to the coordinator.

Commands:

```powershell
Test-Path node_modules
node --check relay/index.js
```

Expected result:

- Existing dependencies are available.
- Relay source passes the Node syntax check.

## 3. Run Automated Checks

Commands:

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

Expected result:

- All commands exit successfully.
- Generated `dist/` churn is reported separately from source changes.
- Focused provider, migration, transport, and relay tests are present in the test output.

## 4. Start Local Services

Human approval and action required.

Commands:

```powershell
node relay/index.js
```

Optional Local-provider service:

```text
Start the human-selected existing Local OpenAI-compatible service with its approved CORS settings.
```

Expected result:

- Relay binds only to loopback port 8787 and reports a health endpoint.
- Logs do not print headers, request bodies, prompts, URLs with query credentials, or credential values.
- The Local service is started and controlled by the human.

## 5. Establish Controlled Verification State

State setup:

1. Import `manifest.json` as a development plugin in Figma desktop.
2. Open a disposable Figma file containing a small set of colors and text styles.
3. Open LintSense and note the initial provider/model settings.
4. Use a distinctive fake sentinel credential for persistence checks only; do not send it to a provider.

Expected result:

- The plugin loads without unexpected network requests.
- Copy-paste and Instant Draft remain usable without the relay or provider credentials.

## 6. Manual Flow

1. Verify Copy-paste and Instant Draft while the relay is stopped; confirm no provider request occurs.
2. Enter the fake sentinel credential, change provider/model preferences, close the plugin, and reopen it.
3. Confirm the credential is empty while approved non-secret preferences remain; copy settings/diagnostics and confirm the sentinel is absent.
4. With human-entered credentials, run Anthropic direct and confirm the relay receives no request.
5. With the human-started Local service, run Local direct and confirm the relay receives no request.
6. Start the relay, then run OpenAI and Gemini through the plugin.
7. Confirm hosted requests use `http://localhost:8787`, produce a valid parsed result, and leave relay logs redacted.
8. Switch repeatedly between direct and hosted providers and confirm stale transport or credentials do not carry across.

Expected result:

- Session-only credential and provider transport acceptance criteria pass.
- Provider/model controls and success/error states remain coherent after switching.

## 7. Boundary Flow

1. Stop the relay and attempt hosted generation.
2. Confirm the UI reports relay unavailability rather than unsupported direct CORS.
3. Restart the relay and exercise invalid credential, rate-limit, and malformed-response behavior where the human setup permits.
4. Run the focused automated relay cases for unknown provider, unrelated browser origin, non-HTTPS upstream, disallowed host/path/header, redirect, oversized request/response, and timeout.
5. Inspect relay output after each case.

Expected result:

- Each unsafe or failed request is rejected with an actionable, redacted error.
- No error or log exposes credentials, prompts, headers, bodies, or credential-bearing query strings.

## 8. Cleanup

Commands or manual cleanup:

```text
Stop the relay and Local service using their existing terminal controls.
Close the disposable Figma file or discard its test changes.
Remove any generated test-only files not already ignored, and report remaining dist output.
```

Expected result:

- No local service remains running.
- No real credential is stored in Figma settings, repository files, logs, or test artifacts.
- Remaining worktree state is explained in the readiness or defect packet.

## Result Packet

Return one of:

- Defect found: `docs/process/handoff-packets/walkthrough-defect.md`
- Ready or not ready: `docs/process/handoff-packets/walkthrough-readiness.md`
