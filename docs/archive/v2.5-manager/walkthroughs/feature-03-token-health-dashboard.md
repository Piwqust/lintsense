# Feature 03 Walkthrough: Token Health Dashboard

## Purpose

Verify that Health reports exact, explainable metrics and actionable findings
for complete, partial, empty, and malformed inputs without calculating a
composite score or writing to the Figma document.

This walkthrough does not certify accessibility, repair tokens automatically,
or add new token domains.

## Expected Inputs

- Feature spec: `features/03-token-health-dashboard.md`
- Branch or commit: Feature 03 implementation handoff
- Required environment: Existing Node.js dependencies, Figma desktop, and a
  disposable Figma file
- Required accounts or services: None
- Human actions expected: Import the development plugin and inspect controlled
  Health states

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
- Branch and HEAD match the implementation handoff.
- Existing dirty state and generated files are explained before testing.

## 2. Install Or Prepare

Approval gate:

- Do not install dependencies or change system/global tooling.
- If `node_modules` is absent, return the blocker instead of running
  `npm install`.

Commands:

```powershell
Test-Path node_modules
```

Expected result:

- Existing dependencies are available.
- No network access or local service is required.

## 3. Run Automated Checks

Commands:

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 diff --check
```

Expected result:

- Every command exits successfully, or a known repository-wide formatting
  blocker is returned without hiding Feature 03 file results.
- Test output covers exact coverage counts, zero denominators, naming
  consistency, contrast count, drift findings, malformed input, and empty
  input.
- Generated `dist/` churn is reported separately.

## 4. Start Local Services

No local service is needed.

Expected result:

- The relay and provider services remain stopped.
- Health inspection performs no network request.

## 5. Establish Controlled Verification State

State setup:

1. Import `manifest.json` as a development plugin in Figma desktop.
2. Open a disposable file containing:
   - at least three distinct colors;
   - at least three text styles;
   - one text color with insufficient contrast against the canvas background.
3. Generate an Instant Draft so no provider or relay is involved.
4. Record the expected raw color and typography counts before inspecting Health.

Expected result:

- Refine opens with a generated system and inventory.
- The expected denominators are known.
- No document writes have occurred.

## 6. Manual Flow

1. Open Health in Refine.
2. Confirm color coverage, type coverage, and naming consistency show numerator,
   denominator, and percentage.
3. Confirm contrast failures and drift counts are separate values.
4. Confirm findings are grouped in `error`, `warn`, then `info` order.
5. Introduce one invalid or duplicate editable token name.
6. Confirm naming consistency decreases and the corresponding finding appears.
7. Continue to Done and compare the read-only Health summary with Refine.

Expected result:

- Refine and Done report the same system/inventory state.
- No single composite score or accessibility certification appears.
- Editing a name changes only the expected naming metric and finding.

## 7. Boundary Flow

1. Exercise the automated fixture with one uncovered color ID and one uncovered
   typography ID; confirm exact numerator changes.
2. Exercise absent-inventory and zero-item fixtures.
3. Confirm unavailable percentages display `Not available`, not `0%`, `100%`,
   `NaN`, or infinity.
4. Exercise dangling Light/Dark aliases, unused typography axes, duplicate
   source IDs, unknown source IDs, and malformed chain-like aliases.
5. Expand and collapse Health while observing the disposable document.

Expected result:

- Duplicate or unknown source IDs do not inflate coverage.
- Malformed references produce findings without crashing unaffected metrics.
- Empty states are deliberate and stable.
- Health inspection does not create variables, styles, bindings, or other
  document changes.

## 8. Cleanup

Commands or manual cleanup:

```text
Close or discard the disposable Figma file.
Report generated dist output without deleting unrelated user files.
```

Expected result:

- No local service remains running.
- Disposable document changes are discarded or explicitly reported.
- Remaining worktree state matches the handoff plus explained generated churn.

## Result Packet

Return one of:

- Defect found: `docs/process/handoff-packets/walkthrough-defect.md`
- Ready or not ready: `docs/process/handoff-packets/walkthrough-readiness.md`
