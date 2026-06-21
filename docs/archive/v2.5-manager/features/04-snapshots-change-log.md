# Feature 04: Snapshots And Change Log

## Product Value

LintSense maintainers can save a bounded local history of generated systems and
understand what changed between scans without exporting data or using a cloud
service.

## User Or Owner Story

As a design-system maintainer,

I want to save local snapshots and compare the current system with earlier
states,

So that I can review additions, removals, renames, value changes, and alias
changes before applying or sharing the next version.

## Scope

- Add a pure, versioned snapshot and diff contract.
- Save snapshots explicitly from the completed workflow.
- Persist, load, and delete snapshots in Figma `clientStorage` under
  `lintsense.snapshots`.
- Retain at most 10 valid snapshots and evict the oldest first after a
  successful save.
- Show an empty Versions state, snapshot history, and a grouped diff against the
  previous snapshot by default.
- Detect conservative renames using unique source-ID overlap within one token
  domain.
- Handle malformed entries, unsupported versions, empty storage, and storage
  read/write/delete failures without crashing or claiming false success.

## Out Of Scope

- Cloud sync, accounts, collaboration, branching, remote backup, or cross-device
  history.
- Automatic snapshots on scan, generation, merge, Apply, or plugin close.
- Long-term archival guarantees, snapshot import/export, or more than 10
  retained entries.
- Restoring a snapshot into the Figma document or undoing Figma Apply.
- Fuzzy name matching, value-similarity rename inference, or cross-domain
  renames.
- External services, publication, analytics, or new token domains.

## Dependencies

- Prior features: Feature 03 and the final curated `DesignSystem`.
- External services: None.
- Human setup: Figma desktop is required for persistence/reopen verification.

## Design And Architecture Notes

### Snapshot Schema

- Store an array at `lintsense.snapshots`.
- Each valid entry has the exact minimum shape
  `{ schemaVersion: 1, id: string, createdAt: string, system: DesignSystem }`.
- `createdAt` is a UTC ISO 8601 timestamp. `id` is generated locally and is
  unique within the retained history.
- Initial schema version is `1`.
- Snapshot data contains no provider credentials, settings, prompts, inventory
  context, diagnostics, or document content beyond the design-system contract.
- The complete design-system snapshot may retain modes and suggestions for
  faithful local history, but diff classification ignores `suggestedMerges`.
- Saving is an explicit user action. A failed write must leave the in-memory
  history unchanged and show an actionable, non-secret error.
- On successful save, append the new snapshot, sort deterministically by
  creation time with ID as tie-breaker, then retain the newest 10.

### Storage Recovery

- Missing storage value means an empty history.
- A non-array root value is corrupt: return an empty usable history plus a
  non-fatal storage warning. Do not overwrite it merely by loading.
- For an array, validate entries independently. Skip malformed entries and
  unsupported schema versions, preserve valid entries, and report how many were
  skipped without exposing raw stored content.
- Storage read failure returns an empty unavailable state plus an actionable
  error. It is distinct from a valid empty history.
- Delete of an existing snapshot persists the remaining valid history. Delete
  of a missing ID is idempotent and returns the unchanged history.
- Write/delete failure must not optimistically remove, add, or evict entries in
  the UI.
- The feature must not clear all history automatically to recover from one bad
  entry.

### Diff Model

- Compare token records only within the same domain:
  `colorPrimitive`, `semanticColor`, `fontFamily`, `fontWeight`, `fontSize`,
  `lineHeight`, `letterSpacing`, or `textToken`.
- First match records with the same stable name/key inside their domain.
- For unmatched color primitives and text tokens only, a rename candidate
  requires non-empty `fromIds` overlap.
- Accept a rename only when overlap produces exactly one candidate new record
  for the old record and exactly one candidate old record for the new record
  within that domain.
- Ambiguous overlap, empty overlap, and cross-domain overlap remain `removed`
  plus `added`.
- Do not infer semantic or axis renames from value similarity.
- Matched pairs may produce more than one change category. A renamed token whose
  value also changed appears in `renamed` and `valueChanged`.
- `valueChanged` covers primitive values, typography-axis values, and text-token
  resolved/axis fields.
- `aliasChanged` covers a same matched semantic role whose Light alias or
  effective Dark alias changed.
- Added and removed contain only unmatched records.
- Diff functions are pure, deterministic, and do not mutate snapshots.

### UI And Message Boundary

- Add typed `save-snapshot`, `load-snapshots`, and `delete-snapshot` messages
  with success/error responses.
- Load history when the Versions surface needs it; do not block the base plugin
  workflow if history is unavailable.
- Show `Save Snapshot` only where a finalized system exists.
- Disable duplicate save clicks while one storage operation is pending.
- The Versions panel shows newest first and compares a selected snapshot with
  the immediately preceding older valid snapshot by default.
- The first valid snapshot has a clear `No previous snapshot` state.
- Diff groups show domain, old/new names where relevant, and safe summaries;
  raw snapshot JSON is not required in the UI.

## Human-In-The-Loop Gates

MUST involve human:

- Any change to the approved retention cap of 10 or to privacy/data-retention
  behavior.
- Any external sync, import/export, account, publication, or remote-storage
  proposal.
- Final Figma persistence/reopen/delete walkthrough.

SHOULD involve human:

- Changes to rename heuristics, automatic snapshot timing, snapshot labels, or
  Versions information hierarchy.

Agent may decide:

- Internal schema/type names, local ID generation, validation helpers, stable
  diff ordering, and error wording consistent with this specification.

## Acceptance Criteria

- Snapshots are written only after explicit user action.
- Storage uses `lintsense.snapshots`, schema version `1`, and no external
  service.
- Snapshot records contain the design system and required metadata but no
  credentials, prompts, settings, inventory context, or diagnostics.
- Successful saves retain exactly the newest 10 valid snapshots and evict the
  oldest first.
- Empty storage and the first snapshot render deliberate empty/no-previous
  states.
- Valid entries survive alongside malformed or unsupported entries.
- A corrupt root, read failure, write failure, and delete failure are
  distinguishable and non-fatal.
- Loading corrupt data does not silently overwrite or delete it.
- Failed writes do not alter visible history or report success.
- Delete is persistent; deleting a missing ID is idempotent.
- Diff matching never crosses token domains.
- Rename detection applies only to unmatched color primitives and text tokens
  with non-empty, bidirectionally unique `fromIds` overlap.
- Ambiguous overlap produces added/removed records, not a rename.
- Same-name or renamed matched pairs can report value changes.
- Semantic Light or effective Dark alias changes are reported in
  `aliasChanged`.
- Diff output is deterministic and does not mutate either snapshot.
- Reopening the plugin reloads the same valid retained history.
- Existing settings migration, provider credentials, Health, merge, Apply, and
  export behavior remain unaffected.

## Manual Test Flows

### Flow 1: Save And Compare

1. Complete a generated system and save the first snapshot.
2. Confirm Versions shows one entry and `No previous snapshot`.
3. Change a controlled color value, semantic alias, and text token name while
   preserving its source IDs; save again.
4. Confirm the diff groups the expected rename, value change, and alias change.

### Flow 2: Persistence And Delete

1. Close and reopen the plugin.
2. Confirm both snapshots reload in newest-first order.
3. Delete one snapshot and reopen again.
4. Confirm the deletion persists and the remaining history is usable.

### Flow 3: Retention And Ambiguity

1. Use automated fixtures or a controlled local test path to save more than 10
   snapshots.
2. Confirm only the newest 10 remain.
3. Compare fixtures where one old token overlaps multiple new tokens.
4. Confirm the result is removed plus added and not renamed.

### Flow 4: Empty And Failure States

1. Open Versions with no saved snapshots.
2. Confirm a clear empty state.
3. Exercise injected storage read/write failure and corrupt-entry fixtures in
   automated tests.
4. Confirm the plugin workflow remains usable and errors do not expose raw
   stored content.

## Automated Test Plan

- Schema tests: valid version `1`, immutable copy, stable ordering, and rejection
  of malformed/unsupported entries.
- Retention tests: zero, one, 10, and 11 entries; oldest-first eviction; equal
  timestamp tie-breaking.
- Diff tests: every domain, added/removed, same-name value change, semantic
  Light/Dark alias change, valid rename, rename plus value change, empty
  `fromIds`, ambiguous overlap, and cross-domain overlap.
- Purity tests: inputs remain byte-equivalent after diff.
- Storage-handler tests with fake `clientStorage`: missing value, corrupt root,
  mixed valid/invalid array, read rejection, write rejection, delete rejection,
  existing delete, and missing-ID delete.
- Message-contract tests: exhaustive request/response handling and actionable
  errors.
- Regression gates: `npm run typecheck`, `npm run lint`,
  `npm run format:check`, `npm test`, `npm run build`, and
  `git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 diff --check`.

## Walkthrough Requirements

- Required environment: Existing Node.js dependencies, Figma desktop, and a
  disposable Figma file.
- Required accounts or services: None.
- Human actions needed: Save, reopen, compare, and delete local snapshots.
- Evidence to capture: Empty state, first snapshot, grouped diff, reopened
  history, deletion persistence, retention test output, and non-fatal error
  behavior.
- Suggested walkthrough focus: explicit saves, conservative rename inference,
  bounded retention, and storage recovery.

## Implementation Notes

- Suggested modules: new `src/core/snapshot.ts`, `src/shared/types.ts`,
  `src/shared/messages.ts`, `src/code.ts`, `src/ui.tsx`, `src/ui/i18n.ts`, and
  `test/sanity.ts`.
- Follow existing pure-core and typed-message boundaries.
- Keep storage validation separate from pure diff calculation.
- Generated `dist/` output from tests/build must be reported separately.

## Implementation Readiness Check

This feature is ready for implementation:

- Snapshot schema, cap, ordering, and recovery behavior are explicit.
- Rename inference is conservative and domain-bounded.
- Empty, corrupt, and failed-storage states are acceptance criteria.
- No external service, publication, or new product scope is required.
- The approved walkthrough is
  `docs/walkthroughs/feature-04-snapshots-change-log.md`.
