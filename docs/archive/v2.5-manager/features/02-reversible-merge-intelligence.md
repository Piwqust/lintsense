# Feature 02: Reversible Merge Intelligence

## Product Value

LintSense users can consolidate noisy color and typography tokens with a clear explanation, an exact dry-run impact, conflict detection, and Undo before writing anything to Figma.

## User Or Owner Story

As a designer reviewing a generated design system,

I want to inspect and apply merge suggestions one at a time,

So that I can simplify the system without accidentally changing font identity, opacity, theme behavior, or semantic intent.

## Scope

- Analyze color families and typography weight families without automatically collapsing scales or weights.
- Improve color, size, and semantic-role suggestions with stable tiers and non-empty rationales.
- Add pure dry-run conflict and impact analysis for each suggestion.
- Add deterministic Apply and Undo backed by a merge journal and immutable base system.
- Show dry-run impact, conflicts, swatch/specimen preview, Apply, and Undo in Refine.
- Estimate document-binding impact before Apply without changing the document.
- Seal merge editing after the Figma Apply step starts.

## Out Of Scope

- Undoing Figma variable, style, or layer writes after Apply.
- Automatically accepting merges between distinct values, shades, sizes, weights, opacities, or modes.
- Replacing the existing token model with nested aliases or a general graph.
- New token domains such as spacing, radii, effects, or gradients.

## Dependencies

- Feature 01 provider and relay stabilization.
- Existing merge parsing, normalization, overlay, preview, and Figma apply paths.
- Existing `DesignSystem`, `Inventory`, and `MergeSuggestion` contracts.

## Design And Architecture Notes

### Analysis

- `clusterColorFamilies` groups color primitives for suggestion analysis by hue family, opacity bucket, and ordered lightness. It must not feed the destructive near-duplicate clustering path.
- Cross-shade color suggestions are optional. Near-duplicate values may be recommended only when existing safety thresholds and usage evidence support them, but they still require explicit Apply.
- `clusterTypeByWeight` groups compatible typography styles for axis analysis. It must never suggest folding one weight into another.
- Semantic synonym matching may propose roles such as `surface/raised` and `surface/elevated`, but role merges require identical Light and Dark targets.
- Exact redundant semantic roles may be preselected. All distinct-value suggestions default to unapplied.

### Dry Run And Conflicts

Add a pure `MergeDryRun` contract with:

- `wouldFold`
- `sourceIdsMoved`
- `aliasesRepointed`
- `removedAxisKeys`
- before/after token counts
- `conflicts`
- `canApply`

Supported conflict codes:

- `dest-missing`
- `source-missing`
- `font-mismatch`
- `mode-mismatch`
- `opacity-mismatch`
- `alias-cycle`
- `duplicate-after-merge`

Conflict detection must be defensive even when the current two-tier color model cannot normally create alias cycles.

### Journal And Undo

- Keep an immutable base `DesignSystem`.
- A `MergeJournalEntry` records suggestion ID, before/after fingerprints, removed values, survivor state, alias changes, and removed axes.
- Apply replays active suggestion IDs in stable order from the immutable base.
- Undo may remove any active suggestion, not only the latest, and must replay deterministically.
- `revertMerge` refuses stale journal entries whose after fingerprint does not match.
- The base system and suggestion objects must never be mutated.

### Document Impact

- Structural dry-run is synchronous and pure.
- For the expanded suggestion card, the sandbox may compare read-only layer matching against the before/after system.
- UI wording must distinguish current state from future Apply impact: no document binding changes happen during Refine.

## Human-In-The-Loop Gates

MUST involve human:

- None beyond the existing requirement that a human performs the final Figma document-writing walkthrough.

SHOULD involve human:

- Future changes to default merge aggressiveness or automatic acceptance.
- Changes that allow cross-weight, cross-opacity, or mode-changing merges.

Agent may decide:

- Internal clustering helpers, fingerprints, journal representation, conflict-message wording, and details-panel layout consistent with this spec.

## Acceptance Criteria

- Family analysis does not collapse a legitimate color scale.
- No suggestion applies across opacity buckets, font families, weights, italic state, text case, or text decoration.
- Role merges with different Light or Dark aliases produce `mode-mismatch` and cannot apply.
- Missing destinations or sources, duplicate results, and stale journal state are handled without mutation.
- Every visible suggestion has a non-empty rationale and stable tier.
- Distinct-value suggestions require explicit Apply; exact redundant roles may start selected.
- Dry-run reports the exact structural removals, alias repoints, moved source IDs, removed axes, and count changes.
- Applying and undoing any suggestion sequence is deterministic and restores the original system.
- Non-LIFO Undo produces the same result as replaying the remaining active suggestions from base.
- Hover or focus preview shows the affected color or typography specimen.
- Document-impact preview performs no writes.
- Merge Apply/Undo controls are disabled once Figma Apply begins.
- Existing merge, prompt, provider, and apply behavior remains covered by tests.

## Manual Test Flows

### Flow 1: Safe Color Merge

1. Generate an Instant Draft from a fixture containing nearby colors in one family and an opacity sibling.
2. Expand the suggested color merge.
3. Confirm rationale, tier, swatches, dry-run counts, and document-impact wording.
4. Apply and Undo the suggestion.
5. Confirm the opacity sibling is never included.

### Flow 2: Typography Safety

1. Use compatible near-size tokens with different weights and one same-weight near-size pair.
2. Confirm cross-weight folding is absent or blocked.
3. Apply and Undo the compatible size merge.
4. Confirm font family, weight, case, decoration, and source IDs restore exactly.

### Flow 3: Theme Conflict

1. Open a Light/Dark system with two semantic roles sharing Light but differing in Dark.
2. Inspect the role suggestion.
3. Confirm `mode-mismatch` blocks Apply with an actionable message.

### Flow 4: Journal Replay

1. Apply at least three compatible suggestions.
2. Undo the middle suggestion.
3. Confirm the other two remain applied and the result matches deterministic replay.
4. Start Figma Apply and confirm merge controls are sealed.

## Automated Test Plan

- Unit tests for family grouping, alpha boundaries, cross-weight rejection, and semantic synonyms.
- Parser tests for non-empty rationale, tiers, font/style/case/decoration safety, and unresolved names.
- Conflict tests for every conflict code.
- Dry-run tests proving no mutation.
- Apply/revert and non-LIFO replay round trips.
- Dark alias repoint and mode-mismatch fixtures.
- Stale journal fingerprint rejection.
- Read-only document-impact matching tests where the existing sandbox helpers allow a pure fixture.

## Walkthrough Requirements

- Required environment: Existing Node.js dependencies and Figma desktop with a disposable test file.
- Required accounts or services: None.
- Human actions needed: Import the development plugin and run final Apply against disposable layers.
- Evidence to capture: Suggestion cards, conflicts, Apply/Undo state, layer-impact preview, post-Apply sealed state, and automated check output.
- Suggested walkthrough focus: Safety boundaries, deterministic Undo, mode handling, and no document writes before Apply.

## Implementation Notes

- Suggested modules: `src/core/cluster.ts`, `src/core/heuristic.ts`, `src/core/prompt.ts`, `src/core/merge.ts`, `src/shared/types.ts`, `src/shared/messages.ts`, `src/sandbox/apply.ts`, `src/code.ts`, `src/ui.tsx`, `src/ui/i18n.ts`, and `test/sanity.ts`.
- Preserve existing font-safety checks and immutable overlay patterns.
- Keep the active feature spec and walkthrough stable during implementation.

## Implementation Readiness Check

This feature is ready for implementation:

- Scope and non-goals are explicit.
- Conservative merge defaults are recorded.
- Conflict and journal contracts are bounded.
- Automated and manual acceptance paths are defined.
