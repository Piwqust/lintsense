# Feature 04 Walkthrough: Snapshots And Change Log

## Purpose

Verify explicit local snapshot saves, bounded retention, conservative diff
classification, persistence across reopen, deletion, and non-fatal recovery
from empty or invalid storage.

This walkthrough does not test cloud sync, automatic snapshots, snapshot
restoration into Figma, or publication.

## Expected Inputs

- Feature spec: `features/04-snapshots-change-log.md`
- Branch or commit: Feature 04 implementation handoff
- Required environment: Existing Node.js dependencies, Figma desktop, and a
  disposable Figma file
- Required accounts or services: None
- Human actions expected: Save, reopen, compare, and delete local snapshots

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
- Dirty and generated state is explained.

## 2. Install Or Prepare

Approval gate:

- Do not install dependencies or change system/global tooling.
- If dependencies are absent, return the blocker.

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
  blocker is returned explicitly.
- Tests cover schema validation, cap 10, stable ordering, every diff category,
  unique source-ID overlap, ambiguity, corrupt storage, and storage failures.
- Generated `dist/` churn is reported separately.

## 4. Start Local Services

No local service is needed.

Expected result:

- The relay and provider services remain stopped.
- Snapshot operations use only Figma `clientStorage`.

## 5. Establish Controlled Verification State

State setup:

1. Import `manifest.json` as a development plugin.
2. Open a disposable Figma file and generate an Instant Draft.
3. Open Versions before saving anything.
4. Record the current token names, source IDs, primitive values, and semantic
   aliases needed for the controlled changes.

Expected result:

- Versions shows a clear valid-empty-history state.
- `Save Snapshot` is available only with a finalized system.
- No snapshot is created automatically.

## 6. Manual Flow

1. Save the first snapshot.
2. Confirm one newest-first entry and `No previous snapshot`.
3. Change one color value.
4. Rename one color primitive or text token while preserving its source IDs.
5. Change one semantic Light or Dark alias.
6. Save the second snapshot.
7. Inspect the default diff against the immediately preceding snapshot.
8. Close and reopen the plugin.
9. Confirm both valid snapshots reload.
10. Delete one snapshot, reopen again, and confirm deletion persists.

Expected result:

- The second diff reports the expected rename, value change, and alias change.
- Added and removed groups contain only unmatched records.
- Reopen preserves valid history but does not restore provider credentials.
- Delete updates storage only after success.

## 7. Boundary Flow

1. Run the automated 11-save fixture and confirm only the newest 10 remain.
2. Run fixtures with empty `fromIds`, one old token overlapping multiple new
   tokens, multiple old tokens overlapping one new token, and cross-domain
   overlap.
3. Confirm each ambiguous case is added plus removed, not renamed.
4. Run fake-storage cases for missing value, corrupt non-array root, mixed
   valid/invalid entries, unsupported schema version, read rejection, write
   rejection, and delete rejection.
5. Confirm failed writes/deletes leave visible history unchanged.

Expected result:

- Retention evicts the oldest entry deterministically.
- Valid entries survive alongside invalid entries.
- Corrupt root/read failure is distinguishable from valid empty history.
- Loading invalid data does not silently clear or overwrite storage.
- Errors are actionable and do not expose raw stored data.

## 8. Cleanup

Commands or manual cleanup:

```text
Delete disposable snapshots created for the walkthrough when practical.
Close or discard the disposable Figma file.
Report any retained local snapshot state and generated dist output.
```

Expected result:

- Controlled history is removed or explicitly documented.
- No external state or local service remains.
- Worktree changes are limited to the implementation and explained build output.

## Result Packet

Return one of:

- Defect found: `docs/process/handoff-packets/walkthrough-defect.md`
- Ready or not ready: `docs/process/handoff-packets/walkthrough-readiness.md`
