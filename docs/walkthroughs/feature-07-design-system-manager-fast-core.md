# Feature 07 Walkthrough: Fast Design System Manager

## Purpose

Verify literal Text Styles, growth policy, the deviation Inbox, and compact AI
review together. This walkthrough does not approve cleanup of typography
Variables created by older versions.

## Expected Inputs

- Feature spec: `features/07-design-system-manager-fast-core.md`
- Branch: `codex/ds-manager-fast-core`
- Required environment: Figma desktop with `manifest.json` imported as a
  development plugin
- Required accounts or services: none
- Human actions expected: run the plugin against a disposable Figma file

## 1. Verify Worktree

```bash
git status --short --branch
git rev-parse HEAD
npm run build
```

Expected:

- The active branch is `codex/ds-manager-fast-core`.
- The build completes.

## 2. Prepare A Disposable File

Create:

- one solid color used by at least one layer;
- one text layer with a known family, style, size, line height, and letter
  spacing;
- a second compatible text variant if merge behavior should also be inspected.

Record the original text values.

## 3. Run LintSense

1. Scan the page.
2. Generate an Instant Draft.
3. Review the proposed color tokens and Text Styles.
4. Keep layer rebinding enabled.
5. Apply the system.

Expected:

- Color primitives and semantic aliases are created as Variables.
- Text Styles are created.
- No Variables named under `font/family`, `font/weight`, `font/size`,
  `font/line-height`, or `font/letter-spacing` are created.
- The text layer is rebound to a Text Style.

## 4. Inspect Text Style Values

Open the created Text Style and compare it with the recorded source values.

Expected:

- Family and style are correct.
- Font size is correct.
- Line height is correct.
- Letter spacing is correct.
- Case and decoration are preserved when present.
- Typography fields are not bound to Variables.

## 5. Reapply

Run the same scan and Apply again.

Expected:

- LintSense reuses its managed Text Styles.
- It does not create duplicate typography Variables.
- Color Variable behavior remains unchanged.

## 6. Existing Legacy Variables

Only when the disposable file already contains typography Variables created by
an older LintSense build:

1. Record their names.
2. Apply the current build.
3. Inspect them again.

Expected:

- The current build does not use them for new Text Styles.
- It does not delete them automatically.

## 7. Export

Export DTCG JSON.

Expected:

- Color aliases reference `primitive.color`.
- Typography values are literal.
- The export contains no `primitive.font` group or `{primitive.font.*}`
  references.

## 8. Growth Policy

1. Open Settings.
2. Lower the primitive, semantic-role, Text Style, or family-step limit below
   the current draft count.
3. Return to Refine.
4. Add an exception without a reason, then with a reason.

Expected:

- Refine shows deterministic findings and count/limit pairs.
- The empty reason does not create an exception.
- A reasoned exception downgrades only the selected finding.
- Removing the exception restores the warning.
- No Variables or styles are deleted automatically.

## 9. Deviation Inbox

1. Add a new raw color or text treatment to the disposable file.
2. Scan again and open Refine.
3. Hide the new deviation.
4. Scan unchanged, then alter its value or context and scan again.

Expected:

- The new uncovered item appears without an AI call.
- It stays hidden while its evidence is unchanged.
- It returns after the evidence changes.
- Restore all brings hidden current deviations back.

## 10. Compact Copy-Paste Review

1. Ensure an ambiguous generic semantic role is present.
2. Copy the compact prompt.
3. Inspect the prompt before sending it to a model.
4. Paste a valid allowlisted response.
5. Repeat with an invented target.

Expected:

- The prompt contains only unresolved semantic items, compact contexts, and
  allowed roles; it does not contain the full system or typography inventory.
- A valid response is cached and can be applied as a rename recommendation.
- An invented role is rejected and cannot change the draft.
- Reopening the same unchanged review reuses the cached decision.

## 11. Optional Local Review

Use only an already approved and running local OpenAI-compatible endpoint.
Starting a local service or providing a credential remains a human action.

Expected:

- The Local button uses the same prompt and validator as copy-paste.
- Failure or timeout leaves deterministic Refine and Apply available.

## 12. Existing-System Reconciliation

1. In the disposable file, create a user-owned color Variable and Text Style
   with names that the draft will also propose.
2. Give one item an exact matching value and one a different value.
3. Scan and inspect Existing system reconciliation.
4. Apply twice.

Expected:

- Exact compatible user-owned items may be reused without receiving a LintSense
  marker or being rewritten.
- A different same-named user item remains unchanged.
- LintSense creates a stable managed `/lintsense` alternative for the conflict.
- The second Apply reuses that managed alternative and creates no suffix chain.
- Managed items absent from the draft are marked deprecated, not deleted.

## 13. Continuous Drift

1. Apply and explicitly save a snapshot.
2. Scan the unchanged file and open Continuous manager.
3. Add one new raw color or text treatment and scan again.

Expected:

- The unchanged scan reports the same inventory fingerprint.
- The changed scan reports only the new or changed raw fingerprints.
- Token and policy-exception trends are relative to the approved snapshot.
- An older snapshot without inventory data shows a legacy-baseline explanation
  rather than an error.

## 14. Cancellation And Progress

1. Start a whole-file scan on a sufficiently large disposable file.
2. Cancel while progress is visible.
3. Start again and continue to Apply.

Expected:

- The cancelled scan does not replace the last valid inventory.
- A later result from the cancelled scan is ignored.
- Apply shows separate token-writing and layer-rebinding progress.
- The plugin remains responsive while processing large node sets.

## 15. Legacy Typography Cleanup

Use only disposable Variables carrying a LintSense description marker.

1. Create or retain marked legacy Variables under `font/family/*`,
   `font/weight/*`, `font/size/*`, `font/line-height/*`, or
   `font/letter-spacing/*`.
2. Create an unmarked user Variable with a similar name.
3. Open cleanup preview.
4. Confirm the listed candidates and run cleanup.

Expected:

- Preview lists only marked LintSense Variables in the legacy prefixes.
- The unmarked user Variable is absent.
- No deletion is possible before the separate confirmation.
- The sandbox revalidates every candidate and reports removed, skipped, and
  failed counts.

## Result

Record either:

- ready with the human walkthrough complete;
- blocked with the exact Figma behavior and reproduction steps.
