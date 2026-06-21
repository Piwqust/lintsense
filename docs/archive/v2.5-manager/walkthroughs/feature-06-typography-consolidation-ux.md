# Feature 06 Walkthrough

## Prepare

Create a disposable Figma file with:

- Same-family, same-weight text at 14 px, 15 px, and 16 px with compatible leading.
- An 18 px style on the same axis.
- A different weight, uppercase style, underlined style, and different font family.
- Same-size styles with both close and clearly different line heights.

## Verify Review

1. Scan the page.
2. Confirm the summary shows raw typography count, proposed count, and reduction.
3. Confirm compatible groups show their source sizes and retained representative.
4. Disable one group and confirm the proposed count updates.
5. Confirm cross-family, cross-weight, case, decoration, and large-leading variants are absent from safe groups.

## Verify Refine

1. Generate an Instant Draft and open Refine.
2. Confirm safe typography optimizations start applied.
3. Undo and reapply individual optimizations.
4. Inspect impact details and confirm the document remains unchanged.
5. Confirm token counts and typography rows update deterministically.

## Verify Apply

1. Apply to the disposable file.
2. Confirm the final number of Figma text styles matches the Refine result.
3. Confirm compatible layers rebind to the retained styles.
4. Confirm protected variants remain distinct.
