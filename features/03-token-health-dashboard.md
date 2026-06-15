# Feature 03: Token Health Dashboard

## Product Value

LintSense users can see how completely the generated system represents the
scanned document and which naming, reference, contrast, or drift problems still
need attention before Apply.

## User Or Owner Story

As a designer reviewing a generated design system,

I want explicit health metrics and actionable findings,

So that I can distinguish missing coverage and structural problems from a clean
system without trusting an unexplained score.

## Scope

- Extend the pure audit boundary to return both findings and a structured
  `HealthMetrics` block.
- Calculate color and typography inventory coverage from source IDs.
- Calculate naming consistency across editable token-name domains.
- Count contrast failures and surface structural drift: unaliased primitives,
  dangling/orphan semantic roles, unused typography axes, and alias chains
  deeper than the supported model.
- Show metric counts, percentages where available, and findings grouped by
  severity in the review workflow.
- Keep the existing developer audit/report behavior compatible.
- Cover normal, empty, partial, and malformed inputs with pure tests.

## Out Of Scope

- A single composite health score or pass/fail grade.
- Accessibility certification, contrast remediation, or replacement for a
  full accessibility audit.
- Automatic token deletion, renaming, alias repair, merge application, or Figma
  document writes.
- New token domains, analytics, telemetry, external storage, or network calls.
- Changing the approved merge or Apply behavior.

## Dependencies

- Prior features: Feature 02 must provide the final curated pre-Apply
  `DesignSystem`.
- External services: None.
- Human setup: Figma desktop and a disposable file are required only for the
  final UI walkthrough.

## Design And Architecture Notes

### Audit Contract

- Keep audit computation pure and Figma-free.
- Return a report shaped as `{ metrics, findings }`. Existing callers that need
  only findings must remain easy to adapt or retain a compatibility wrapper.
- `HealthMetrics` must expose:
  - `colorCoverage` and `typeCoverage` as
    `{ covered: number, total: number, pct: number | null }`;
  - `namingConsistency` as
    `{ valid: number, total: number, pct: number | null }`;
  - `contrastFailureCount`;
  - `drift` counts for unaliased primitives, orphan semantic roles, each
    typography-axis category, and alias chains.
- Findings keep stable `level`, `code`, and `message` fields. Metric cards must
  derive from structured values rather than parsing messages.
- Audit input is the current curated `DesignSystem` plus the originating
  `Inventory` when available.

### Metric Definitions

- `colorCoverage`: `covered / total`, where `total` is the number of distinct
  raw color IDs in the inventory and `covered` is the number present in any
  color primitive `fromIds`.
- `typeCoverage`: `covered / total`, using distinct raw typography IDs and text
  token `fromIds`.
- Duplicate source IDs count once. Unknown `fromIds` do not increase the
  numerator.
- Percentage is rounded for display only; tests compare exact counts and a
  deterministic numeric percentage.
- When an inventory is absent or the relevant total is zero, percentage is
  `null` and the UI says `Not available`. It must not display `0%` or `100%`.
- `namingConsistency`: valid unique names divided by all names across color
  primitives, semantic colors, and text tokens. A name is valid only when it
  passes the existing token-name validator and is not a case-insensitive
  duplicate in its domain. With no names, percentage is `null`.
- `contrastFailureCount` counts the audit's AA text-role failures under the
  existing contrast rule. It does not claim WCAG certification.
- Drift counts are explicit: unaliased color primitives, dangling/orphan
  semantic roles, unused typography-axis entries, and unsupported alias-chain
  findings.

### Structural Drift

- A semantic role is orphaned when its Light alias or explicit Dark alias does
  not resolve to a color primitive.
- A color primitive is unaliased when no Light or Dark semantic role references
  it.
- A typography-axis entry is unused when no text token references its key.
- The current model supports direct semantic-to-primitive aliases only. If
  malformed or future-compatible input implies a chain deeper than one hop,
  report it as drift; do not resolve or rewrite the chain.
- Preserve existing finding codes. New drift codes are
  `unused-font-family`, `unused-font-weight`, `unused-font-size`,
  `unused-line-height`, `unused-letter-spacing`, and `alias-chain`.
- Invalid data produces findings and partial metrics where calculation remains
  safe. The audit must not throw for missing references, duplicate names, empty
  arrays, or absent optional axes.

### UI Boundary

- Show a Health section in Refine and a read-only summary in Done.
- Display color coverage, type coverage, naming consistency, contrast failures,
  and drift counts separately. Do not combine them into a single score.
- Every percentage displays its numerator and denominator.
- Group findings in `error`, `warn`, and `info` order with stable empty states.
- Health inspection is read-only and performs no Figma document writes.

## Human-In-The-Loop Gates

MUST involve human:

- Any later proposal to send health data to an external service, add telemetry,
  or change privacy behavior.
- Any expansion into automatic remediation or new token domains.
- Final visual and document-state verification in Figma desktop.

SHOULD involve human:

- Changes to contrast thresholds, finding severity, metric prioritization, or
  the visible information hierarchy.
- Any proposal to add a composite score.

Agent may decide:

- Internal report type names, helper boundaries, stable finding codes, fixture
  data, and exact layout details consistent with this specification.

## Acceptance Criteria

- The audit returns structured metrics and findings without Figma API access.
- Color and type coverage use distinct known inventory IDs and cannot exceed
  `100%`.
- Unknown or duplicate `fromIds` cannot inflate coverage.
- Missing inventory and zero-item inventory produce unavailable percentages,
  not misleading `0%` or `100%` values.
- Naming consistency uses the existing validator, counts case-insensitive
  duplicates as inconsistent, and exposes valid and total counts.
- The report counts AA contrast failures without presenting certification.
- Unaliased primitives, dangling Light/Dark aliases, unused typography axes,
  and alias-chain drift have stable finding codes and structured counts.
- Empty systems render a deliberate empty/unavailable state and do not crash.
- Malformed references produce findings while unaffected metrics remain
  available.
- Existing developer audit output remains available after the contract change.
- Refine and Done show the same report for the same system and inventory.
- The UI exposes separate metrics with numerators and denominators and no
  composite score.
- Opening or inspecting Health does not send messages that write to Figma.
- Existing provider, merge, preview, Apply, and export behavior remains covered.

## Manual Test Flows

### Flow 1: Complete And Partial Coverage

1. Generate an Instant Draft from a disposable file with known colors and text
   styles.
2. Confirm the Health section shows covered and total counts for both domains.
3. Use a controlled fixture or generation result with one uncovered color and
   one uncovered text item.
4. Confirm both percentages and related findings change by the expected amount.

### Flow 2: Naming And Structural Drift

1. In Refine, introduce an invalid or duplicate editable token name.
2. Confirm naming consistency decreases and the related finding appears.
3. Inspect a controlled fixture containing a dangling Dark alias and unused
   typography-axis entry.
4. Confirm each issue is reported without blocking unrelated metrics.

### Flow 3: Empty And Unavailable Data

1. Open Health for an empty controlled system or inventory.
2. Confirm coverage and naming percentages say `Not available`.
3. Confirm the panel shows a deliberate empty state and no `NaN`, infinity, or
   false perfect score.

## Automated Test Plan

- Unit tests: exact coverage numerators/denominators, duplicate and unknown
  source IDs, percentage calculation, naming consistency, contrast count, every
  drift count, and stable severity/code mapping.
- Boundary tests: absent inventory, empty inventory, empty system, missing
  optional axes, dangling Light/Dark aliases, duplicate names, invalid names,
  and malformed chain-like aliases.
- Compatibility tests: existing audit findings remain represented in the new
  report or compatibility wrapper.
- UI-focused logic tests: deterministic section ordering, unavailable labels,
  numerator/denominator formatting, and no composite metric.
- Regression gates: `npm run typecheck`, `npm run lint`,
  `npm run format:check`, `npm test`, `npm run build`, and
  `git -c safe.directory=C:/Users/wheny/Desktop/CODE/LintSense_v2 diff --check`.

## Walkthrough Requirements

- Required environment: Existing Node.js dependencies, Figma desktop, and a
  disposable Figma file.
- Required accounts or services: None.
- Human actions needed: Import the development plugin and inspect controlled
  health states.
- Evidence to capture: Automated check output, complete and partial metric
  cards, grouped findings, empty/unavailable state, and proof that document
  state does not change while Health is inspected.
- Suggested walkthrough focus: denominator correctness, useful explanations,
  malformed-data resilience, and absence of an opaque score.

## Implementation Notes

- Suggested modules: `src/core/audit.ts`, `src/shared/types.ts`, `src/ui.tsx`,
  `src/ui/i18n.ts`, and `test/sanity.ts`.
- Reuse `validateTokenName`/`validateSystem`, existing contrast helpers, and
  current audit finding conventions.
- Keep calculations pure; the UI should receive raw counts and format them.
- Generated `dist/` output from tests/build must be reported separately.

## Implementation Readiness Check

This feature is ready for implementation:

- Metric definitions and zero-denominator behavior are explicit.
- The no-composite-score boundary is fixed.
- Empty and malformed states are acceptance criteria.
- No external service or new product scope is required.
- The approved walkthrough is
  `docs/walkthroughs/feature-03-token-health-dashboard.md`.
