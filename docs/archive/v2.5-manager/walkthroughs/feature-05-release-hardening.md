# Feature 05 Walkthrough: Release Hardening

## Purpose

Verify the integrated LintSense v3 branch with complete local quality gates, an
independent cross-feature review, offline and approved live-provider flows, and
a disposable-file Figma Apply.

This walkthrough does not publish the plugin or relay, create a remote, push,
deploy, install tooling, or give credentials to agents.

## Expected Inputs

- Feature spec: `features/05-release-hardening.md`
- Branch or commit: Feature 05 implementation/review handoff
- Required environment: Existing project dependencies, Figma desktop,
  disposable Figma file, and loopback port 8787 for relay checks
- Required accounts or services: Human-controlled Anthropic, Local
  OpenAI-compatible, OpenAI, and Gemini access for the approved live matrix
- Human actions expected: Resolve formatting policy, start/stop local services,
  enter credentials, initiate live calls, import the plugin, and perform the
  final document-writing flow

Never paste secrets, tokens, magic links, database URLs, or provider keys into
chat or docs.

## 1. Verify Worktree

```powershell
Get-Location
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 status --short --branch
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 rev-parse HEAD
```

Expected result:

- Worktree is `C:\Users\wheny\Desktop\CODE\LintSense_v2`.
- Branch and HEAD exactly match the reviewed handoff.
- Source, documentation, generated output, and unrelated pre-existing changes
  are distinguished.
- No remote or push action is required.

## 2. Install Or Prepare

Approval gate:

- Do not run `npm install` or install/change system or global tooling.
- If dependencies or required runtimes are missing, return a blocker.
- Resolve the repository formatting decision before claiming
  `Release-verified`.

Commands:

```powershell
Test-Path node_modules
node --version
```

Expected result:

- Existing dependencies and a compatible Node.js runtime are available.
- An explicit formatting decision is recorded.
- A formatting waiver, if approved only for internal evaluation, limits the
  final status to `Verified with follow-ups`.

## 3. Run Automated Checks

Commands:

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
node --check relay/index.js
node relay/test.js
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 diff --check
```

Expected result:

- Every command passes for `Release-verified`.
- Test output covers providers/settings, relay boundaries, merge replay, Health,
  snapshots, storage failures, preview/Apply/export integration, and prior
  regressions.
- Generated `dist/` churn is recorded separately.
- No command contacts a live provider or requires a secret.

## 4. Start Local Services

Human approval and action required.

Commands:

```powershell
node relay/index.js
```

Optional Local provider:

```text
Start the human-selected existing OpenAI-compatible local service using its
already approved controls.
```

Expected result:

- Relay binds only to loopback port 8787 and exposes its documented health
  behavior.
- Relay logs contain no headers, bodies, prompts, credentials, or
  credential-bearing query strings.
- The Local service remains human-controlled.

## 5. Establish Controlled Verification State

State setup:

1. Import `manifest.json` as a development plugin in Figma desktop.
2. Open a disposable file containing representative colors, text styles, nearby
   merge candidates, an opacity sibling, and Light/Dark semantic roles.
3. Record the initial variable collections, styles, and representative layer
   bindings.
4. Keep a distinctive fake sentinel credential for persistence testing only;
   never send it to a provider.
5. Confirm Versions starts from a known history state or document any retained
   local entries.

Expected result:

- The plugin opens without an unexpected hosted-provider request.
- The test file is disposable and initial document state is known.
- No real credential appears in chat, docs, repository files, or logs.

## 6. Manual Flow

### Offline Core Flow

1. Stop the relay and provider services.
2. Run Copy-paste and Instant Draft.
3. Refine names and apply/undo at least three merge suggestions, including Undo
   of the middle suggestion.
4. Inspect Health and confirm separate explained metrics.
5. Save a snapshot, make controlled value/name/alias changes, and save another.
6. Inspect the grouped diff.
7. Preview document impact and export DTCG JSON.
8. Confirm no Figma document write occurs before Apply.

### Approved Live Provider Flow

1. The human starts the relay and optional Local service.
2. The human enters credentials directly in the plugin.
3. Run Anthropic direct and Local direct; confirm the relay receives neither.
4. Run OpenAI and Gemini; confirm both use `http://localhost:8787`.
5. Inspect parsed results, provider switching, and redacted relay output.

### Apply And Reopen Flow

1. Apply the final curated system to the disposable file.
2. Confirm merge controls are sealed.
3. Compare Apply results and developer verification with the previewed system.
4. Inspect variables, styles, modes, and representative layer bindings.
5. Close and reopen the plugin.
6. Confirm credentials are empty, non-secret settings persist, and valid
   snapshots reload.

Expected result:

- Offline behavior needs no network.
- Direct and relay transports match the approved contract.
- Preview, export, Apply, and verification refer to the same curated system.
- Writes occur only after explicit Apply.
- Session-only credentials clear on reopen.

## 7. Boundary Flow

1. Stop the relay and attempt hosted generation.
2. Confirm an actionable relay-unavailable error.
3. Exercise invalid credential, rate limit, malformed response, and timeout
   where the human setup permits.
4. Confirm relay tests reject unknown provider, unrelated browser origin,
   non-HTTPS/disallowed upstream, unsafe headers, redirects, oversized
   request/response, and timeout.
5. Inspect merge opacity, font/weight, mode, alias-cycle, missing-source, and
   duplicate conflicts.
6. Inspect Health zero-denominator and malformed-reference fixtures.
7. Inspect snapshot empty, corrupt, unsupported-version, ambiguous-rename, and
   storage-failure fixtures.
8. Exercise an empty scan/system state and a partial Apply error where existing
   fixtures permit.

Expected result:

- Every failure is actionable and redacted.
- Unsafe merges cannot apply.
- Health never shows a false perfect/composite score.
- Snapshot failures do not destroy valid history or claim false success.
- Unrelated offline features remain usable after provider or storage errors.

## 8. Cleanup

Commands or manual cleanup:

```text
Stop the relay and Local service with their existing terminal controls.
Delete disposable snapshots when practical.
Close or discard the disposable Figma file.
Remove no user files; report generated dist output and any retained local state.
```

Expected result:

- No local service remains running.
- No credential is persisted in Figma settings, snapshots, repository files,
  logs, diagnostics, or test artifacts.
- Disposable document and snapshot state is removed or documented.
- Final worktree state is explained.

## Result Packet

Return one of:

- Defect found: `docs/process/handoff-packets/walkthrough-defect.md`
- Ready or not ready: `docs/process/handoff-packets/walkthrough-readiness.md`

Readiness interpretation:

- `Release-verified` requires every automated gate and the complete human flow.
- An explicit formatting waiver or pending human-only flow can produce only
  `Verified with follow-ups`.
- Any blocking correctness, privacy, storage, or document-write defect is `Not
  merge-ready`.
