# Feature 08 Walkthrough: Mobbin-Backed UI Redesign

## Purpose

Verify the redesigned manager workspace, local-first flow, Inbox triage, Library
editing, staged Changes, post-Apply state, history, and compact accessibility.
This walkthrough does not approve publishing, provider live calls, or any
destructive cleanup outside a disposable file.

## Expected Inputs

- Feature spec: `features/08-mobbin-backed-ui-redesign.md`
- Branch or commit: implementation branch for Feature 08
- Required environment: Figma desktop with `manifest.json` imported as a
  development plugin
- Required accounts or services: none
- Human actions expected: run the plugin against a disposable Figma file

Never paste secrets, tokens, magic links, database URLs, or provider keys into
chat or docs.

## 1. Verify Worktree

```bash
pwd
git status --short --branch
git rev-parse HEAD
```

Expected result:

- Worktree is `C:/Users/wheny/Desktop/CODE/LintSense_v2`.
- Branch/commit matches the implementation handoff.
- Unexpected dirty state is explained before testing.

## 2. Install Or Prepare

Approval gate:

- If this step installs dependencies, accesses the network, creates external
  resources, changes system/global state, or touches production-like services,
  stop and get human approval before running commands.

Commands:

```bash
npm install
```

Expected result:

- Dependencies are already present or installation was explicitly approved.

## 3. Run Automated Checks

Commands:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
git diff --check
```

Expected result:

- All checks pass.
- Any unavailable check is reported with the exact reason.

## 4. Start Local Services

Commands:

```bash
# None.
```

Expected result:

- No relay, provider service, or external account is required.

## 5. Establish Controlled Verification State

State setup:

1. Create a disposable Figma file.
2. Add:
   - at least three repeated solid colors;
   - one semantic-looking action color;
   - same-family compatible typography variants;
   - one protected typography variant with a different weight or decoration.
3. Record the original text values.

Expected result:

- The file has enough color and typography evidence to exercise Overview,
  Inbox, Library, Changes, Apply, and snapshot history.

## 6. No-AI Manager Flow

1. Open LintSense.
2. Confirm the initial view is Start, not a multi-step AI generation rail.
3. Scan the page.
4. Confirm the workspace shows `Overview | Inbox | Library | Changes`.
5. Confirm Overview shows found, consolidated, and applied/not-applied state.
6. Confirm AI is not required to reach Library or Changes.

Expected result:

- The deterministic local draft is available without provider setup.
- The primary route does not present full-system AI generation as required.

## 7. Inbox And Drift Flow

1. Open Inbox.
2. Review at least one color, typography, or policy deviation.
3. Dismiss one item.
4. Apply the system and save a snapshot.
5. Add a new raw color or text treatment.
6. Rescan and return to Inbox.

Expected result:

- Inbox rows show evidence and safe local actions.
- Dismissed unchanged items stay hidden.
- Changed evidence returns as a visible deviation.
- Compact AI review, if shown, includes only unresolved semantic items and
  allowlisted targets.

## 8. Library Editing Flow

1. Open Library.
2. Switch between semantic colors, primitives, and Text Styles.
3. Rename one semantic role and one Text Style.
4. Inspect aliases, modes, evidence, or suggestions through the inspector.
5. Undo or change a merge where available.

Expected result:

- Edits update the draft without writing to Figma.
- Long names and Russian labels remain readable.
- Protected typography variants remain separate.

## 9. Changes And Apply Flow

1. Open Changes.
2. Inspect the Plan subview.
3. Confirm preview counts for Variables, Text Styles, and layer rebinding.
4. Introduce an invalid name or blocker if practical.
5. Confirm Apply is disabled until blockers are fixed.
6. Apply the valid system.
7. Inspect the applied state and save a snapshot.

Expected result:

- Changes shows staged writes, blockers, and Apply progress.
- Apply result is sealed; duplicate Apply of the same stale change set is not
  offered as a normal action.
- No document writes occur before Apply.

## 10. History Flow

1. Open Changes -> History.
2. Select the latest snapshot.
3. Compare it with the previous snapshot if available.
4. Delete a disposable snapshot if practical.

Expected result:

- Snapshot load/save/delete states are visible.
- Diffs are grouped and readable.
- Storage warnings preserve existing data.

## 11. Accessibility And Compact Viewport

1. Resize the plugin to approximately 420x640.
2. Resize to approximately 360x480.
3. Traverse Start, routes, Settings, and any inspector/drawer using keyboard
   only.
4. Use Escape to close sheets or drawers.
5. Confirm focus returns to the opener.
6. Enable reduced motion at OS/browser level if practical and repeat one route
   transition.

Expected result:

- No page-level horizontal scroll appears.
- Focus is always visible.
- Route tabs and segmented controls are keyboard-operable.
- Errors and progress are announced or exposed through accessible status
  regions.

## 12. Boundary Flow

1. Start a large whole-file scan.
2. Cancel while progress is visible.
3. Start another scan.
4. Navigate routes while preview or Apply progress is pending.

Expected result:

- Cancelled or stale scan results do not replace the latest valid inventory.
- Stale preview or merge-impact responses do not alter the current draft.
- Blocking errors remain visible across route changes.

## 13. Cleanup

Commands or manual cleanup:

```bash
# Remove or close the disposable Figma file if desired.
```

Expected result:

- Local test artifacts are removed or documented.
- Any remaining disposable Variables, styles, or snapshots are explicitly
  reported.

## Result Packet

Return one of the existing walkthrough packets:

- Defect found: `docs/process/handoff-packets/walkthrough-defect.md`
- Ready or not ready result: `docs/process/handoff-packets/walkthrough-readiness.md`
