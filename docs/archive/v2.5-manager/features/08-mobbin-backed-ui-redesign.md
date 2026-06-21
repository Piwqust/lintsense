# Feature 08: Mobbin-Backed UI Redesign

## Product Value

LintSense becomes a compact design-system manager instead of a wizard-shaped
token generator. Designers can scan a file, understand what changed, triage the
important deviations, edit the proposed library, and apply the final system
without losing context.

## User Or Owner Story

As a Figma designer or design-system maintainer,

I want LintSense to organize scan results, unresolved decisions, library edits,
and Apply impact into a stable workspace,

So that I can confidently turn a messy file into a smaller color-and-type
system without inspecting every raw value.

## Scope

- Replace the current `Scan -> Review -> Generate -> Refine -> Done` rail with
  a manager workspace: `Start`, then `Overview | Inbox | Library | Changes`.
- Make "found -> consolidated -> applied" visible across color and typography.
- Promote the Deviation Inbox and compact semantic AI review into a first-class
  Inbox route.
- Move semantic colors, primitives, and Text Styles into a searchable Library
  with an inspector pattern suitable for the Figma plugin viewport.
- Move staged Apply preview, blockers, Apply result, and snapshots into Changes
  with `Plan` and `History` subviews.
- Move provider configuration out of the primary flow and into Settings or an
  advanced compatibility path.
- Add a reducer/selectors layer for UI state, route permissions, async request
  lifecycle, and derived change summaries.
- Improve accessibility, keyboard behavior, focus management, live regions, and
  360x480 / 420x640 viewport fit.

## Out Of Scope

- New token domains such as spacing, radius, shadows, effects, or gradients.
- Typography Variables.
- Hosted backend, analytics, accounts, billing, or cloud storage.
- Provider expansion, relay changes, or starting local services.
- Automatic deletion of Variables or styles.
- Figma Community submission, publishing, remote creation, or pushing.
- Rewriting clustering, merge, reconciliation, snapshot, or Apply algorithms
  unless a UI state boundary requires a narrow adapter.

## Dependencies

- Prior features: Feature 06 typography consolidation and Feature 07 fast
  design-system manager.
- External services: none required for implementation. Mobbin was used only as
  design reference research.
- Human setup: Figma desktop is required only for the disposable-file walkthrough.

## Mobbin Reference Matrix

Use these references as pattern input, not as screens to copy:

| Need | References | Adapt | Avoid |
| --- | --- | --- | --- |
| Persistent workspace navigation | [Linear issue screen](https://mobbin.com/screens/7130e276-af60-4182-abbc-25c877b1d296), [Linear changes](https://mobbin.com/screens/6c14e085-9ff5-4e61-9a21-b04f1b0a3433) | Compact state tabs, clear current location, restrained density | Desktop sidebar chrome and broad SaaS navigation |
| Inbox triage | [Graphite Inbox flow](https://mobbin.com/flows/dece24f9-9579-4c71-a5ef-24c6b74ec39b), [Sentry issue screen](https://mobbin.com/screens/230a355d-3b80-430d-8d18-0b4fa6198768) | Evidence-first rows, severity/status, inline resolution actions | Incident-management vocabulary and noisy dashboards |
| Staged review and Apply boundary | [GitHub review screen](https://mobbin.com/screens/72783a50-4cc2-4e3d-83f9-048f9a2455cf), [Graphite AI reviews](https://mobbin.com/flows/8368996d-79ce-4216-8fda-f3c63af924b2) | Explicit pending changes, validation before submit, contextual AI review | Code-diff metaphors or general AI chat |
| Library editing | [Figma screen](https://mobbin.com/screens/718b4894-4b38-419f-9282-68f1d56d9653), [Ditto screen](https://mobbin.com/screens/1a04c588-a30a-4240-a924-678adf6ff30a) | Property-row density, list plus inspector, search and grouping | Copying Figma chrome verbatim |
| History and completion | [Zeplin history](https://mobbin.com/screens/aad1e120-f512-45c1-8e67-a283fe266927), [Notion version history](https://mobbin.com/flows/de3a1ad5-80d5-46bb-8bab-b2efd6e364ac), [Vercel completion](https://mobbin.com/screens/dbf5f0d3-546a-4f94-9e3c-0d62b00a79f8) | Grouped diffs, quiet success, next action | Marketing completion screens and collaborator activity |
| Settings | [Linear settings](https://mobbin.com/screens/d4e47b31-9152-40c7-a400-c6725e8de647), [Cloudflare settings flow](https://mobbin.com/flows/887e4e86-a014-4a8a-ab1f-0e5eefda5a15) | Grouped setting rows, impact-oriented helper copy | Sprawling enterprise settings pages |

## Design And Architecture Notes

The redesign preserves the existing sandbox message contract and storage
schemas at first. The UI state layer is the main structural change.

### Target Routes

- `Start`: scope selection, live selection count, previous scan summary,
  local-first privacy note, scan progress, cancellation.
- `Overview`: transformation strip, health/policy/drift summary, key colors,
  recommended next action.
- `Inbox`: deviation filters, evidence rows, safe local actions, dismissed item
  restore, compact semantic AI review.
- `Library`: `Semantic colors | Color primitives | Text styles`, search,
  compact rows, inspector drawer for evidence, aliases, modes, suggestions,
  reconciliation, and merge impact.
- `Changes`: `Plan | History`, staged structural changes, sandbox preview,
  blockers, export, sticky Apply, sealed post-Apply result, snapshots.
- `Settings`: focus-managed sheet grouped by General, Policy, Naming, Apply
  behavior, AI review, and Maintenance.

### State Model

Replace the visual stage as the primary state axis with:

```text
RunPhase =
  idle
  scanning
  preparing
  ready
  applying
  applied
  error
  cancelled

WorkspaceRoute =
  overview
  inbox
  library
  changes
```

Reducer invariants:

- A scan result can replace inventory only when its generation is current.
- Curation state cannot silently survive a draft rebuild when dependencies
  changed.
- Apply can run only for a valid, current `finalSystem` with no blockers.
- Applying seals merge controls and prevents duplicate Apply of the same staged
  change set.
- Snapshots, cleanup preview, AI cache, and settings remain backward compatible.
- Routes cannot hide blocking errors, active scan cancellation, or failed Apply.

`DraftChangeSet` is derived UI state, not a new persisted or sandbox message
contract in the initial implementation. It summarizes existing sources:
renames, alias overrides, merge replay, reconciliation, policy findings,
deviations, cleanup preview, sandbox preview, and Apply result.

### Visual System

- Surfaces: `#0f1011`, `#131416`, `#191b1e`, `#202328`.
- Text: `#f2f3f5`, secondary `#a4a8af`, faint `#747a84`.
- Accent: lime `#a3e635` only for focus, selection, success, and primary
  action.
- Warning/danger/info: restrained amber, red, and blue.
- Typography: 11px metadata, 12px body, 13px controls, 16px screen titles,
  20px transformation figures, tabular numerals for counts.
- Spacing: 4px base, 28/32/36px rows, 4/6/8px radii, crisp one-pixel dividers.
- Avoid gradients, glow, oversized hero art, nested card stacks, and generic
  dashboard tiles.

## Human-In-The-Loop Gates

MUST involve human:

- Starting a local relay or external service.
- Using real provider credentials.
- Pushing, publishing, creating external resources, or changing remotes.
- Changing AI prompt data scope beyond compact unresolved semantic items.
- Any new destructive behavior beyond the existing explicit cleanup preview and
  confirmation.

SHOULD involve human:

- Final IA and wireframe direction after the first shell/Overview checkpoint.
- Whether full-system AI generation remains as an advanced compatibility path
  for one release or is removed immediately.
- Cleanup placement and wording.
- Any visual direction that moves away from dense, calm, Linear-inspired tooling.

Agent may decide:

- Component boundaries, file splits, reducer action names, derived selectors,
  local test fixtures, and CSS token names consistent with this spec.
- Exact microcopy that does not alter privacy, AI scope, or destructive behavior.

## Acceptance Criteria

- The primary workflow no longer presents AI generation as a required stage.
- A user can scan, inspect Overview, triage Inbox, edit Library, review Changes,
  Apply, save a snapshot, and scan again without losing context.
- "Found -> consolidated -> applied" is visible for color and typography.
- Inbox exposes unresolved deviations before lower-priority diagnostic panels.
- Library editing preserves semantic, primitive, Text Style, merge, alias, and
  naming behavior from Features 06 and 07.
- Changes shows exact staged writes, preview counts, blockers, Apply progress,
  post-Apply result, skipped/errors, and snapshot history.
- Full-system AI generation remains a prominent, optional action on Overview
  (the advanced compatibility path), launched as an overlay over the workspace;
  it is never a required stage and never blocks the local-first flow.
  (Reconciled 2026-06-17: this supersedes the original "AI generation is absent
  from the primary route" criterion per the locked "Spectrum" redesign decision
  to keep full-system AI prominent for one release. No new AI data scope.)
- Compact AI review sends only unresolved semantic items, compact contexts, and
  allowlisted targets.
- Existing settings, snapshots, deviation resolutions, and AI cache entries load
  without data loss.
- No provider key is persisted or printed.
- No document writes occur outside Apply or explicitly confirmed cleanup.
- Stale scan, stale preview, stale merge-impact, and failed Apply responses
  cannot alter the visible current draft.
- The UI fits 360x480 and 420x640 without page-level horizontal scroll.
- Persistent navigation, segmented controls, sheets, drawers, progress, errors,
  and Apply can be used keyboard-only.
- Focus is visible, Escape closes sheets/drawers, focus returns to the opener,
  and progress/errors use live regions.
- Russian strings and long names do not break compact rows.

## Manual Test Flows

### Flow 1: No-AI Happy Path

1. Start from a disposable Figma file with colors and compatible typography.
2. Scan the page.
3. Confirm Overview shows found and consolidated counts.
4. Resolve or dismiss one Inbox item without AI.
5. Rename one semantic role and one Text Style in Library.
6. Review Changes and Apply.
7. Confirm result counts, save a snapshot, and rescan unchanged.

### Flow 2: Drift And Inbox

1. Apply and save a baseline snapshot.
2. Add a new raw color and text treatment.
3. Rescan.
4. Confirm the workspace routes to Inbox only when a visible deviation exists.
5. Hide the deviation, rescan unchanged, then alter evidence and rescan again.
6. Confirm hidden items return only when evidence changes.

### Flow 3: Boundary And Safety

1. Start a large whole-file scan and cancel it.
2. Start a new scan and continue to Changes.
3. Trigger validation blockers through invalid names.
4. Confirm Apply is disabled and errors remain visible while navigating routes.
5. Run cleanup preview for marked legacy typography Variables only in a
   disposable file.
6. Confirm deletion requires separate explicit confirmation.

## Automated Test Plan

- Unit tests:
  - reducer route permissions and phase transitions;
  - derived transformation counts;
  - Inbox badge/filter selectors;
  - `DraftChangeSet` grouping;
  - post-Apply sealing;
  - stale request rejection state handling.
- Migration or data tests:
  - legacy settings sanitization still removes credentials;
  - old snapshots remain readable;
  - old deviation resolutions and AI review cache remain valid.
- UI/static tests:
  - no undefined CSS variables in migrated screens;
  - no full-inventory AI prompt path in primary flow;
  - localized labels exist for new routes and actions.
- Existing gates:
  - `npm run typecheck`
  - `npm run lint`
  - `npm run format:check`
  - `npm test`
  - `npm run build`
  - `git diff --check`

## Walkthrough Requirements

- Required environment: Figma desktop with `manifest.json` imported as a
  development plugin.
- Required accounts or services: none.
- Human actions needed: create and inspect a disposable Figma file.
- Evidence to capture: route screenshots at 360x480 and 420x640, Apply result,
  snapshot/history state, and keyboard-only route traversal notes.
- Suggested walkthrough focus: local no-AI workflow, drift Inbox, Library edits,
  Changes preview, post-Apply sealed state, cleanup confirmation, and
  accessibility basics.

## Implementation Notes

- Suggested files:
  - `src/ui.tsx`
  - `src/ui/App.tsx`
  - `src/ui/state/workspace.ts`
  - `src/ui/state/selectors.ts`
  - `src/ui/model/changeSet.ts`
  - `src/ui/screens/Start.tsx`
  - `src/ui/screens/Overview.tsx`
  - `src/ui/screens/Inbox.tsx`
  - `src/ui/screens/Library.tsx`
  - `src/ui/screens/Changes.tsx`
  - `src/ui/styles.css`
  - `src/ui/i18n.ts`
  - `src/ui/components.tsx`
  - `build.mjs`
  - `test/ui-model.ts`
  - `test/sanity.ts`
- Existing patterns to preserve:
  - generation IDs for stale scan results;
  - preview nonce and merge-impact nonce checks;
  - session-only credentials;
  - explicit cleanup preview and confirmation;
  - deterministic local draft before optional AI review.
- Generated artifacts to watch:
  - `dist/` should not be committed unless already intended by the repo state.

## Implementation Slices And Checkpoints

1. Planning baseline: spec, walkthrough, roadmap, decision log, brief correction.
2. State foundation: reducer, selectors, route/phase tests, no visual change.
3. Shell and Overview: route nav, Start, Overview, design tokens, viewport base.
4. Inbox: Deviation Inbox and contextual AI review route.
5. Library: semantic, primitive, and Text Style editor route with inspector.
6. Changes: Plan, History, Apply result, snapshots, sealed post-Apply state.
7. Settings and AI migration: provider config to Settings/advanced path.
8. Accessibility, responsive, i18n, CSS extraction, verification, walkthrough.

Create a local checkpoint commit after each accepted slice.

## Implementation Readiness Check

This feature is ready for implementation when:

- Scope is bounded to UI/UX and state organization.
- Acceptance criteria are testable.
- Human gates are explicit.
- No external services or secrets are required.
- The walkthrough is specific enough for a disposable-file validation pass.
