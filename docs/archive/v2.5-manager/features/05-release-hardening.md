# Feature 05: Release Hardening

## Product Value

The LintSense v3 branch can be evaluated against a real disposable Figma
document with known automated coverage, truthful setup guidance, explicit
human-controlled network steps, and no hidden release blockers.

## User Or Owner Story

As the LintSense owner,

I want one cross-feature verification pass and release checklist,

So that I can decide whether v3 is ready for real-document evaluation without
confusing automated completion with publication or live-provider approval.

## Scope

- Freeze Feature 01 through Feature 04 behavior and verify their integration.
- Run all repository quality gates and focused relay checks.
- Perform independent correctness, privacy, storage, and regression review.
- Verify empty, unavailable, error, and recovery states across providers,
  merges, Health, snapshots, Apply, and export.
- Align user-facing documentation with shipped provider, relay, merge, health,
  and snapshot behavior.
- Execute the approved disposable-file Figma walkthrough.
- Produce an evidence-based readiness result with blockers and follow-ups.

## Out Of Scope

- New features, providers, domains, token types, merge policies, health metrics,
  snapshot heuristics, or storage backends.
- Installing or changing system/global tooling.
- Creating remotes, pushing, publishing the relay or plugin, Figma Community
  submission, deployment, DNS, billing, or production resources.
- Agent access to real credentials or agent-run live provider calls.
- Using a production or irreplaceable Figma document.

## Dependencies

- Prior features: Features 01, 02, 03, and 04 have implementation handoffs and
  no unresolved blocking review findings.
- External services: Optional human-controlled Anthropic, Local
  OpenAI-compatible, OpenAI, and Gemini endpoints for the already approved live
  matrix.
- Human setup: Figma desktop, a disposable test file, optional approved local
  provider service, loopback port 8787, and any credentials entered only by the
  human.

## Design And Architecture Notes

### Readiness Levels

- `Agent-complete`: source review and all available local automated checks pass;
  human-only Figma/live-provider steps may remain.
- `Verified with follow-ups`: no blocking local defect remains, but an approved
  non-blocking limitation or explicit human-only check is pending.
- `Release-verified`: automated gates pass and the complete approved human
  walkthrough passes against the recorded branch/commit.
- Publication is a separate future human decision and is never implied by
  `Release-verified`.

### Quality Gates

- Required commands:
  `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`,
  `npm run build`, `node --check relay/index.js`, `node relay/test.js`, and
  `git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 diff --check`.
- Missing dependencies or tooling are blockers returned to the human; this
  feature does not install them.
- Repository-wide formatting debt must be fixed in an explicitly approved
  formatting lane before `Release-verified`.
- If the human explicitly waives pre-existing formatting debt for internal
  evaluation, the maximum result is `Verified with follow-ups`, not
  `Release-verified`.
- Generated `dist/` churn is recorded separately and must not hide source
  changes.

### Cross-Feature Review

- Provider review: session-only credentials, legacy secret removal, exhaustive
  capability contract, fixed relay routing, direct Anthropic/Local routing,
  manifest domains, relay allowlists, limits, redirect rejection, and redaction.
- Merge review: immutable base, all conflict codes, deterministic replay,
  non-LIFO Undo, safe defaults, read-only preview, and sealed controls after
  Apply starts.
- Health review: exact denominators, unavailable states, no composite score,
  stable findings, and no document writes.
- Snapshot review: schema validation, cap 10, conservative rename matching,
  corruption recovery, storage failures, and no sensitive payloads.
- Apply/export review: final curated system is the one previewed, applied, and
  exported; document writes occur only after explicit Apply.

### Documentation Truth

- Documentation must describe fixed loopback relay execution with
  `node relay/index.js`.
- It must not claim unpublished `npx` availability, custom/remote relay support,
  hosted manifest domains, persisted credentials, cloud snapshots, automatic
  remediation, or publication.
- Known limitations and human-only live checks remain visible.

## Human-In-The-Loop Gates

MUST involve human:

- Resolve repository-wide formatting debt or explicitly approve the limited
  internal-evaluation waiver described above.
- Start the relay or Local provider service.
- Enter or use real provider credentials and initiate live external calls.
- Import the development plugin and perform Figma document-writing checks.
- Approve any remote, push, publication, Figma Community submission,
  deployment, external resource, or new provider/domain.

SHOULD involve human:

- Decide which optional providers beyond the approved Anthropic, Local, OpenAI,
  and Gemini matrix receive live checks.
- Judge final visual polish, error wording, and destructive-looking Apply or
  rebind UX.

Agent may decide:

- Test fixture details, review ordering, evidence filenames, and low-risk
  documentation corrections that do not change product behavior.

## Acceptance Criteria

- The exact tested worktree, branch, and commit/HEAD are recorded.
- Every required automated command passes for `Release-verified`.
- A formatting waiver, when explicitly approved, is documented and limits the
  result to `Verified with follow-ups`.
- No test requires installing tooling, creating external resources, or exposing
  credentials.
- Copy-paste and Instant Draft work without network access.
- Provider credentials remain session-only and are absent from settings,
  snapshots, diagnostics, logs, repository files, and copied reports.
- Hosted providers use only the fixed loopback relay; Anthropic and Local remain
  direct; manifest permissions match those transports.
- Relay boundary and redaction tests pass.
- Merge preview, conflicts, Apply/Undo replay, and post-Apply sealing pass.
- Health metrics show correct counts, unavailable states, grouped findings, and
  no composite score.
- Snapshot empty state, save, previous-version diff, reopen, delete, cap 10,
  corruption handling, and storage failures pass.
- Empty scan/system states and provider/relay/storage failures are actionable
  and do not crash the plugin.
- The final system used by preview, export, and Apply is consistent.
- A disposable Figma file completes scan, generate, refine, Health, snapshot,
  preview, Apply, verification, and export flows without unexpected writes.
- Documentation matches shipped behavior and contains no publication claim.
- Remaining non-blocking limitations are recorded as follow-ups; blocking
  defects prevent a ready result.
- No remote, push, publication, deployment, paid service, or production resource
  is created.

## Manual Test Flows

### Flow 1: Offline Core Workflow

1. Keep the relay and all provider services stopped.
2. Import the development plugin into a disposable Figma file.
3. Scan, use Instant Draft, refine names and merges, inspect Health, save a
   snapshot, preview, export, and Apply.
4. Confirm no provider request occurs and all document writes wait for Apply.

### Flow 2: Approved Provider Matrix

1. The human starts the relay and any approved Local service.
2. The human enters credentials directly in the plugin.
3. Run Anthropic direct, Local direct, OpenAI through relay, and Gemini through
   relay.
4. Confirm transport correctness, parsed results, actionable failures, and
   redacted relay output.

### Flow 3: Cross-Feature State

1. Apply and Undo multiple merge suggestions, including a middle suggestion.
2. Inspect Health before and after controlled curation.
3. Save two snapshots and inspect rename/value/alias changes.
4. Reopen the plugin and confirm credentials clear while non-secret settings and
   valid snapshot history persist.

### Flow 4: Failure And Recovery

1. Stop the relay and confirm hosted generation reports relay unavailability.
2. Exercise invalid credential, malformed response, rate limit, and timeout
   where the human setup permits.
3. Verify empty Health/Versions states and automated corrupt-storage fixtures.
4. Confirm errors are actionable, redacted, and do not make unrelated plugin
   features unusable.

## Automated Test Plan

- Full repository gates listed in Quality Gates.
- Provider/settings tests: capability exhaustiveness, direct/relay routing,
  migration, session-only credentials, builders, extractors, and error mapping.
- Relay tests: provider/origin/upstream/header validation, request/response
  limits, redirects, timeout, health endpoint, and redaction.
- Merge tests: family boundaries, parser safety, every conflict code, dry-run
  purity, deterministic replay, non-LIFO Undo, stale journal, and mode handling.
- Health tests: all metrics, zero denominators, malformed references, empty
  systems, compatibility, and stable finding codes.
- Snapshot tests: schema, cap, ordering, every diff category, unique overlap,
  ambiguity, corruption, read/write/delete failures, and message exhaustiveness.
- Integration regression: final curated system identity across preview, export,
  Apply, developer verification, and Done surfaces.

## Walkthrough Requirements

- Required environment: Existing project dependencies, Figma desktop,
  disposable Figma file, and loopback port 8787 when live relay checks run.
- Required accounts or services: Human-controlled access only for the approved
  live matrix; none for offline and automated flows.
- Human actions needed: Resolve formatting policy, start/stop local services,
  enter credentials, initiate live calls, import the plugin, and approve any
  future publication separately.
- Evidence to capture: Command results, exact HEAD, provider transport states,
  redacted relay logs, merge/Health/Versions screens, persistence after reopen,
  Apply verification, export artifact summary, and cleanup state.
- Suggested walkthrough focus: privacy boundaries, no unexpected writes,
  cross-feature consistency, failure recovery, and truthful documentation.

## Implementation Notes

- This lane should prefer fixes over refactors and must not add product scope.
- Route source fixes to the existing implementation owner for overlapping
  files.
- Keep documentation corrections bounded to shipped behavior.
- Record generated output and manual test state separately from source changes.

## Implementation Readiness Check

This feature is ready for implementation:

- Readiness levels and formatting policy consequences are explicit.
- Automated and human-only gates are separated.
- Cross-feature acceptance and failure states are defined.
- Publication and external resources remain out of scope.
- The approved walkthrough is
  `docs/walkthroughs/feature-05-release-hardening.md`.
