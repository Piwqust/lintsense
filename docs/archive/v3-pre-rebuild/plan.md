# LintSense v3 - Design System Specialist & Manager

Branch: `v3-ds-specialist` (off `v2`).

This file preserves the original nine-phase implementation sequence. Feature
specs under `features/` are the source of truth when a phase conflicts with a
later approved decision. The original promise that every phase must be one
isolated commit is superseded: commit boundaries follow the active feature lane
and the implementation owner's safe handling of the existing dirty worktree.

## Goals

1. Support the approved provider matrix through direct or fixed loopback
   transports without persisting credentials.
2. Make merge suggestions explainable, conflict-aware, previewable, and
   reversible before Figma Apply.
3. Add actionable token-health reporting and bounded local design-system
   snapshots with change history.
4. Complete automated and human-controlled release-hardening checks without
   publishing or deploying anything.

Out of scope remains unchanged: spacing, radius, effect, shadow, or gradient
tokens; importing an external design system; new scan scopes; hosted LintSense
infrastructure; automatic publishing.

## Approved Architecture Decisions

- Pure request builders and response extractors remain in `src/core/ai.ts`;
  fetch orchestration remains thin in `src/ui/aiClient.ts`.
- Provider credentials live only in UI session memory. They are not members of
  persisted `PluginSettings`, are not returned from storage migration, and are
  not logged or copied into diagnostics.
- Anthropic and Local use direct transport. Every hosted provider uses the
  bundled relay at the fixed loopback address `http://localhost:8787`.
- Custom relay URLs, remote relays, and a relay settings toggle are not part of
  this milestone.
- The Figma manifest lists only domains contacted directly by the plugin. It
  does not list hosted provider upstream domains.
- The relay is provider-aware and allowlisted. It validates provider, upstream
  protocol/host/path, origin, headers, body size, response size, timeout, and
  redirects, and it redacts errors and logs.
- The relay is run from this repository with `node relay/index.js`. The project
  must not claim unpublished `npx` availability.
- Existing merge font-safety guards remain. Merge behavior is layered on top of
  an immutable base and is reversible only before Figma Apply.
- Snapshots live only in `figma.clientStorage` under `lintsense.snapshots`, use
  a versioned local schema, and retain at most 10 entries.
- Token health exposes individual metrics and findings. It does not calculate
  an opaque composite health score.

## Phased Implementation

### Phase 1 - Provider Matrix And Types

Status: implemented as part of Feature 01; original persistence and transport
details below are superseded by approved C01 decisions.

- Keep the complete provider identity and capability matrix.
- Keep provider model preferences in persisted settings.
- **Superseded:** do not add persisted `apiKey`, `apiKeys`, `useRelay`, or
  `relayUrl` fields. Legacy credential fields are migration input only and are
  removed without displaying, returning, or logging their values.
- Add and test provider-specific builders and extractors, including Gemini's
  distinct request and response shape.
- Hosted provider requests target only the fixed loopback relay. Anthropic and
  Local remain direct.
- **Superseded:** do not add hosted provider upstream domains to
  `manifest.json`.

### Phase 2 - Provider UI

Status: implemented as part of Feature 01; original credential and relay UI
details are superseded.

- Expose all approved providers and per-provider model choices, including
  free-text model overrides where availability varies.
- Keep credentials in component/session state, separated by provider.
- Preserve non-secret provider and model preferences across reopen.
- **Superseded:** do not store credentials under settings and do not expose a
  relay toggle or editable relay URL.
- Explain that hosted providers require the fixed local relay while Anthropic
  and Local are direct.

### Phase 3 - Hardened Local Relay

Status: implemented as part of Feature 01; the original generic proxy contract
is superseded.

- Keep a zero-dependency Node.js 18+ loopback service in `relay/`.
- Use a provider-aware request envelope and an allowlisted upstream contract.
- Bind only to loopback, accept the required Figma null-origin and local
  non-browser requests, and reject unrelated browser origins.
- Reject unknown providers, non-HTTPS upstreams, disallowed hosts/paths/headers,
  redirects, oversized requests/responses, and timed-out upstreams.
- Never log headers, request bodies, prompts, credentials, or
  credential-bearing query strings.
- Expose testable request-handler boundaries without requiring sockets.
- **Superseded:** do not use permissive CORS `*`, arbitrary upstream URLs, or
  verbatim unsafe error forwarding.
- **Superseded:** documentation must describe `node relay/index.js`; it must not
  claim the unpublished package can be run with `npx`.

### Phase 4 - Merge Clustering Overhaul

Source of truth: `features/02-reversible-merge-intelligence.md`.

- Add analysis-only color-family and typography-weight grouping.
- Keep family analysis separate from destructive near-duplicate clustering.
- Preserve distinct shades, opacities, families, weights, italic states, text
  cases, and decorations in the immutable base.
- Surface cross-shade and near-size candidates as optional suggestions.
- Exact redundant semantic roles may be recommended and preselected only when
  Light and Dark targets are identical.

### Phase 5 - Merge Prompt And Parsing Tiers

Source of truth: `features/02-reversible-merge-intelligence.md`.

- Require a non-empty rationale and stable `recommended` or `optional` tier.
- Reject or downgrade suggestions that violate font, weight, italic, case,
  decoration, opacity, or mode safety.
- Require explicit Apply for every distinct-value merge.

### Phase 6 - Dry Run, Conflict Detection, And Undo

Source of truth: `features/02-reversible-merge-intelligence.md`.

- Add pure structural dry runs with removals, moved source IDs, alias repoints,
  removed axes, before/after counts, conflicts, and `canApply`.
- Cover destination/source absence, font mismatch, mode mismatch, opacity
  mismatch, alias cycle, and duplicate-after-merge conflicts.
- Replay active suggestions in stable order from an immutable base.
- Support deterministic non-LIFO Undo and stale-journal rejection.
- Show rationale, tier, specimen, structural impact, read-only document impact,
  Apply, and Undo in Refine.
- Seal merge controls when Figma Apply begins. Undo of Figma document writes
  remains out of scope.

### Phase 7 - Token Health Dashboard

Source of truth: `features/03-token-health-dashboard.md`.

- Extend the pure audit boundary to return findings plus explicit health
  metrics.
- Report color and typography coverage from raw inventory source IDs, naming
  consistency, contrast failures, unaliased primitives, dangling/orphan roles,
  and unsupported alias-chain drift.
- Use `null`/unavailable for coverage percentages with a zero denominator.
- Group findings by severity and explain metric denominators.
- Do not present a composite score or imply accessibility certification.
- Show health information in the review workflow without changing document
  state.

### Phase 8 - Snapshots And Change Log

Source of truth: `features/04-snapshots-change-log.md`.

- Add a pure, versioned snapshot and diff module.
- Persist snapshots under `lintsense.snapshots` in `figma.clientStorage`.
- Save only on explicit user action; retain at most 10 snapshots and evict the
  oldest first.
- Match unchanged names within the same token domain first.
- Detect renames only for source-bearing color primitives and text tokens when
  non-empty `fromIds` overlap produces a unique old-to-new and new-to-old match
  within the same domain.
- Treat ambiguous overlap as added and removed, not renamed.
- Report added, removed, renamed, value-changed, and alias-changed records.
- Handle empty history, malformed entries, unsupported schema versions, storage
  read failures, and storage write failures without crashing or silently
  claiming success.

### Phase 9 - Tests, Documentation, And Release Hardening

Source of truth: `features/05-release-hardening.md`.

- Run the complete typecheck, lint, formatting, pure-logic test, relay test,
  build, and diff-whitespace gates.
- Cover merge replay, token-health metrics, snapshot retention/diff/migration,
  provider transport, settings migration, relay validation, and error paths.
- Align README and user-facing guidance with shipped behavior, including fixed
  loopback transport and repository-local relay execution.
- Perform the approved disposable-file Figma walkthrough.
- Live provider calls, local service startup, credentials, publication,
  remotes, pushes, and deployment remain human-controlled gates.
- Release hardening does not add features or publish the plugin or relay.

## Delivery And Reversibility

- Implement Features 02, 03, and 04 sequentially when they share
  `src/ui.tsx`, shared contracts, sandbox messages, or the primary sanity test.
- Use one implementation owner for overlapping files.
- Review and walkthrough workers verify the exact implementation HEAD.
- A feature may be reverted at its actual commit boundary. Do not assume the
  historical one-phase/one-commit plan when the dirty baseline makes that unsafe.
- `v2` remains untouched.

## Risks

- Provider APIs and model availability change; pure tests cannot prove live
  entitlement or upstream behavior.
- Health percentages can mislead when denominators or unavailable inventory are
  hidden, so every metric must expose its counts and availability.
- Snapshot rename inference can produce false matches unless overlap is unique
  within one token domain.
- Figma storage may be empty, full, malformed, or unavailable.
- Automated tests cannot prove real Figma document writes, network permission
  prompts, or live provider behavior; those remain explicit human walkthroughs.
