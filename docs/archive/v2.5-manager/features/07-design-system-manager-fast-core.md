# Feature 07: Fast Design System Manager

## Status

Planning and delivery source of truth.

- Slices 1–7 are agent-complete.
- A combined human Figma walkthrough is pending.

## Product Direction

LintSense becomes a focused design-system manager for two domains:

- color tokens implemented as Figma Variables;
- typography implemented as Figma Text Styles with literal values.

Spacing, radius, shadows, effects, and gradients are not token domains for this
product. Typography values remain available inside LintSense for analysis,
comparison, consolidation, snapshots, and export, but LintSense does not publish
font family, weight, size, line height, or letter spacing as Figma Variables.

The product must remain useful without AI. Deterministic local logic performs
inventory, clustering, validation, impact estimation, application, and history.
AI handles only ambiguous semantic decisions and explanations.

## User Outcome

A designer can scan a file, receive a compact color and typography system,
review deviations, apply safe changes, and return later to see only new drift.
The workflow stays fast when no AI provider is available.

## Product Boundaries

### Color

- Primitive color Variables.
- Semantic color aliases.
- Light and Dark modes.
- Duplicate detection and conservative consolidation.
- Layer and local paint-style rebinding.
- Naming, coverage, contrast, drift, snapshots, and migration previews.

### Typography

- Figma Text Styles only.
- Literal family, style, size, line height, letter spacing, case, and decoration.
- Safe consolidation inside matching family, weight/style, italic, case, and
  decoration boundaries.
- Layer rebinding to Text Styles.
- No typography Variables.

### Explicit Non-Goals

- Spacing tokens.
- Radius tokens.
- Shadow, effect, or gradient tokens.
- Automatic deletion of existing user Variables or styles.
- A hosted LintSense backend.
- AI that writes directly to the Figma document.
- A general-purpose chat interface.

## Operating Principles

1. Local algorithms complete the core workflow without AI.
2. AI receives clusters and unresolved decisions, not the full document.
3. Every AI result passes schema validation and deterministic safety checks.
4. Every document change has a preview before Apply.
5. Exact duplicates may be automatic; intent-changing decisions remain visible.
6. Repeated scans process deltas instead of rebuilding everything blindly.
7. Existing user-owned Variables and styles are never silently repurposed or
   deleted.

## Target Architecture

```text
Figma inventory
  -> local normalization
  -> color and typography clusters
  -> policy engine
  -> deterministic decisions
  -> ambiguity queue
  -> optional GPT-OSS 120B or copy-paste review
  -> validated recommendations
  -> impact preview
  -> human confirmation
  -> Apply
  -> snapshot and future drift comparison
```

## AI Strategy

### Supported Paths

- GPT-OSS 120B through the existing Local OpenAI-compatible transport.
- Copy-paste using the same request and response contract.
- No-AI deterministic fallback.

Provider expansion is not required for this direction.

### AI Responsibilities

- Choose among allowed semantic roles for ambiguous clusters.
- Detect likely semantic duplicates that numeric comparison cannot prove.
- Explain a recommendation with a short reason code.
- Identify likely gaps in the controlled semantic vocabulary.

### Local Responsibilities

- Exact and near-value comparison.
- Usage counting and representative selection.
- Typography compatibility.
- Contrast and alias validation.
- Merge safety and deterministic replay.
- Snapshot diffing.
- Figma writes and rebinding.

### Compact Request Contract

AI requests contain only unresolved clusters:

```json
{
  "policyVersion": "1",
  "items": [
    {
      "id": "color-cluster-7",
      "value": "#2563eb",
      "usage": 184,
      "contexts": ["Primary Button", "CTA", "Active Tab"],
      "allowedRoles": ["brand/primary", "action/primary", "accent/default"]
    }
  ]
}
```

The response is constrained:

```json
{
  "decisions": [
    {
      "id": "color-cluster-7",
      "action": "assign",
      "target": "action/primary",
      "confidence": 0.91,
      "reasonCode": "repeated-primary-action-context"
    }
  ]
}
```

Long prose, complete-system regeneration, arbitrary token names, and direct
document actions are rejected.

### Performance Controls

- Deduplicate source nodes into clusters before prompt construction.
- Send at most two short context samples per cluster by default.
- Ask the model to choose from an allowlist.
- Cache decisions by a fingerprint of value, contexts, usage, policy version,
  and current target.
- Resend only new or changed clusters.
- Enforce item and prompt-size limits.
- Use a timeout and continue with local recommendations on failure.
- Keep one parser and validator for Local and copy-paste responses.

## Information Model

The existing `DesignSystem` remains compatible during migration. Typography
axis tables may stay as internal normalized lookup data while `TextToken`
continues to carry resolved literal values.

Future policy data:

```text
TokenPolicy
  semantic vocabulary
  naming preset
  color-family limits
  maximum color primitives
  maximum text styles
  merge tolerances
  approved exceptions
  policy version

Deviation
  new raw value
  duplicate
  unsupported role
  unbound layer
  unused managed item
  theme gap
  policy limit exceeded

Recommendation
  local or AI origin
  confidence
  evidence
  proposed action
  deterministic validation result
  impact preview
```

## Delivery Plan

### Slice 1: Typography Styles Only

Goal: stop publishing typography Variables without destabilizing the current
generator, merge engine, or snapshots.

Work:

- Apply creates color Variables and Text Styles.
- Apply does not create or bind font family, weight, size, line-height, or
  letter-spacing Variables.
- Text Styles keep literal typography values.
- DTCG typography composites contain literal values and no font-axis aliases.
- Existing generated typography Variables are left untouched in this slice.
- Tests verify the export contract and static Apply behavior.

Acceptance:

- A system containing typography produces Text Styles without new typography
  Variables.
- Text Styles retain family, style, size, line height, letter spacing, case, and
  decoration.
- Color Variable behavior is unchanged.
- Layer rebinding still targets Text Styles.
- Exported typography remains complete and contains no
  `{primitive.font.*}` references.

### Slice 2: Policy Engine

Goal: control growth before adding more automation.

Work:

- Controlled semantic vocabulary.
- Limits for color primitives, semantic roles, and Text Styles.
- Project merge tolerances.
- Approved exceptions with reasons.
- Policy-versioned findings.

Acceptance:

- Limits produce findings, not destructive automatic actions.
- Existing systems can be evaluated before adopting a policy.
- Policy changes invalidate only affected cached recommendations.

Implemented:

- Versioned deterministic policy evaluation.
- Configurable budgets for primitives, semantic roles, Text Styles, and color
  family steps.
- Controlled semantic prefixes.
- Persisted exceptions that require a reason.
- Semantic AI cache invalidation only when review-relevant vocabulary changes.

### Slice 3: Deviation Inbox

Goal: turn repeated scans into a manageable review queue.

Work:

- New colors and text styles.
- Unbound layers.
- Duplicate or unsupported roles.
- Unused LintSense-managed items.
- Policy-limit warnings.
- Accept, merge, map, ignore, and approve-exception actions.

Acceptance:

- Resolved items do not return unless their fingerprint changes.
- Every action shows document impact.
- Inbox works without AI.

Implemented:

- Uncovered scanned colors and Text Styles.
- Semantic roles with duplicate effective Light/Dark targets.
- Fingerprinted dismissals that return when evidence changes.
- Restore-all control.
- Unbound color paints and text segments with concrete sample layers.
- Unused managed Variables and Text Styles.
- Policy-limit and vocabulary findings.
- Theme gaps.
- Accept, map, merge, review, ignore, and reasoned policy-exception actions.
- Structural or document-impact copy before each action.

### Slice 4: Compact AI Reviewer

Goal: use GPT-OSS 120B only for unresolved semantic work.

Work:

- Ambiguity scoring.
- Compact cluster prompt.
- Allowlisted decision schema.
- Local/copy-paste shared validator.
- Fingerprint cache.
- Timeout and deterministic fallback.

Acceptance:

- No full inventory is required for a normal AI review.
- Invalid, missing, or late responses do not block Apply.
- AI cannot create an unapproved role or bypass merge safety.
- The UI clearly distinguishes local and AI recommendations.

Implemented:

- Ambiguous semantic roles only; no full inventory or typography payload.
- Up to two aggregated contexts and five allowlisted role candidates per item.
- One parser and validator for Local and copy-paste responses.
- Rejection of invented targets, duplicate IDs, invalid confidence, and invalid
  reason codes.
- Fingerprint cache keyed by item evidence and relevant semantic policy.
- Local timeout behavior inherited from the bounded provider client.
- Validated recommendations apply only through the existing rename overlay.

### Slice 5: Existing System Reconciliation

Goal: manage an existing system instead of always creating a new one.

Work:

- Inventory local color Variables, collections, modes, and Text Styles.
- Match by managed marker, name, value, source usage, and compatibility.
- Recommend reuse, alias, rename, deprecate, or create.
- Never overwrite same-named user-owned items.

Acceptance:

- Reapplying does not create avoidable duplicates.
- Conflicts are visible before Apply.
- Deprecated is metadata and guidance, not automatic deletion.

Implemented:

- Scan-time inventory of local color Variables, collections, modes, literal
  Text Styles, managed markers, canonical names, and scoped usage.
- Deterministic reconciliation report for reuse, exact user-owned reuse,
  conflict-preserving create, normal create, and deprecation.
- Same-named user-owned items are never overwritten.
- Conflicts receive stable `/lintsense` names and retain a canonical marker so
  repeated Apply reuses them instead of creating suffix chains.
- Managed items absent from the draft are marked deprecated, not deleted.

### Slice 6: Continuous Manager

Goal: show drift since the last approved state.

Work:

- Compare current inventory with the latest approved snapshot.
- Process only changed fingerprints.
- Show newly introduced raw values and bypassed tokens.
- Track token-count trends and policy exceptions.

Acceptance:

- An unchanged file produces an empty or near-empty Inbox.
- New drift is attributable to concrete layers and styles.
- Snapshot corruption or absence degrades safely.

Implemented:

- Explicit snapshots optionally store bounded inventory fingerprints and policy
  exception counts while remaining compatible with older snapshots.
- Refine compares the current scan with the latest approved snapshot.
- Only new or changed raw color/text fingerprints are reported.
- Color, semantic-role, Text Style, and policy-exception trends are shown.
- Legacy or missing baselines degrade to token trends or a clear no-baseline
  state.

### Slice 7: Cleanup And Hardening

Goal: make migration and large-file behavior trustworthy.

Work:

- Optional previewed cleanup of obsolete LintSense-managed typography Variables.
- Large-document batching and progress.
- Cancellation and timeout behavior.
- Migration fixtures for old snapshots and generated collections.
- Full disposable-file walkthrough.

Acceptance:

- Cleanup never touches unmarked user-owned data.
- Cleanup requires explicit confirmation.
- Interrupted scans and AI calls preserve the last valid state.

Implemented:

- Preview and separate confirmation for legacy typography Variable cleanup.
- Cleanup revalidates every ID immediately before deletion and accepts only
  Variables carrying both the LintSense marker and a legacy `font/*` prefix.
- Scan cancellation with stale-result rejection.
- Existing scan batching plus Apply rebinding yields and progress.
- Provider timeout and deterministic fallback remain active.
- Old snapshots without inventory fingerprints remain readable.
- Test fixtures cover reconciliation, cleanup eligibility, delta fingerprints,
  Inbox actions, policy integration, and message contracts.

## UX Structure

1. **Overview**: coverage, counts, drift, and changes since the last snapshot.
2. **Inbox**: unresolved deviations and recommendations.
3. **Library**: color Variables and Text Styles.
4. **Changes**: selected actions, impact preview, and Apply.

AI appears as contextual actions such as "Review ambiguous roles" and "Explain
recommendation", not as a separate general chat.

## Success Metrics

- Percentage of color and typography usage covered.
- Raw values reduced to managed Variables and Text Styles.
- New deviations per repeated scan.
- Unused managed items.
- Approved exceptions.
- Avoided duplicate creation during reapply.
- AI requests, cache-hit rate, timeout rate, and accepted recommendations.
- Time from scan to review-ready result.
- Apply and rebinding success rates.

The primary product metric is:

> Coverage grows faster than the number of managed colors and Text Styles.

## Safety And Privacy

- AI is opt-in.
- Credentials remain session-only under the existing provider contract.
- Prompts use aggregated contexts and omit unnecessary node data.
- No secrets, full document dumps, or hidden text content are logged.
- AI output is advisory until deterministic validation and human confirmation.
- Deletion, external services, publishing, and live credentials remain explicit
  human gates.

## Verification Strategy

Every slice runs:

```text
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
git diff --check
```

Figma-writing slices also require a disposable-file walkthrough covering
creation, reapply, rebinding, conflict handling, and preservation of user-owned
styles and Variables.

## Immediate Execution

Slice 1 starts on branch `codex/ds-manager-fast-core` from
`v3-ds-specialist` at commit `35e05b80790e80a3d5b00a50440c356957ad088a`.

Previously generated typography Variables are never removed automatically.
Slice 7 exposes only a previewed, explicitly confirmed cleanup for marked
LintSense-owned legacy Variables.
