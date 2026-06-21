# Feature 02 Walkthrough

## Purpose

Verify merge suggestion quality, dry-run accuracy, safety conflicts, deterministic Apply/Undo, and the boundary that prevents document writes before the final Figma Apply.

## Expected Inputs

- Feature spec: `features/02-reversible-merge-intelligence.md`
- Branch or commit: Implementation handoff from `v3-ds-specialist`
- Required environment: Existing Node.js dependencies, Figma desktop, disposable Figma file
- Required accounts or services: None
- Human actions expected: Import the plugin and perform the final disposable-file Apply flow

Never paste secrets, tokens, magic links, database URLs, or provider keys into chat or docs.

## 1. Verify Worktree

```powershell
Get-Location
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 status --short --branch
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 rev-parse HEAD
```

Expected result:

- Worktree and branch match the implementation handoff.
- Existing dirty state and generated artifacts are explained.

## 2. Prepare

```powershell
Test-Path node_modules
```

Expected result:

- Existing dependencies are available.
- No installation or network access is required.

## 3. Run Automated Checks

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 diff --check
```

Expected result:

- All checks pass, or a pre-existing repository-wide formatting limitation is explicitly separated from Feature 02 files.

## 4. Establish Controlled State

1. Import `manifest.json` as a development plugin.
2. Open a disposable Figma file.
3. Prepare colors with nearby shades plus an opacity sibling.
4. Prepare text styles with same-family near sizes, different weights, and case/decoration variants.
5. Generate Light/Dark roles where two roles share Light but differ in Dark.

Expected result:

- Refine shows safe suggestions and leaves unsafe relationships separate.

## 5. Manual Flow

1. Expand color, size, and role suggestion cards.
2. Inspect rationale, tier, specimen, dry-run counts, conflicts, and layer-impact wording.
3. Apply three compatible suggestions.
4. Undo the middle suggestion.
5. Confirm remaining suggestions replay deterministically.
6. Undo all and confirm the system matches its initial state.

Expected result:

- No hidden mutation occurs, and source IDs, aliases, modes, and axes restore exactly.

## 6. Boundary Flow

1. Inspect an opacity mismatch, cross-weight relationship, and Light/Dark role mismatch.
2. Confirm each is absent or blocked with the correct conflict.
3. Verify that expanding cards and computing impact does not change the Figma document.
4. Start final Apply.
5. Confirm merge controls are sealed afterward.

Expected result:

- Unsafe merges cannot apply and no document write occurs before Apply.

## 7. Cleanup

```text
Discard or close the disposable Figma file and report any generated dist output.
```

Expected result:

- No test service or persistent external state remains.

## Result Packet

- Defect: `docs/process/handoff-packets/walkthrough-defect.md`
- Readiness: `docs/process/handoff-packets/walkthrough-readiness.md`
