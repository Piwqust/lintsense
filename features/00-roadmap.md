# Feature Roadmap

Init status: initialized

This roadmap translates the existing v3 plan into coordinator-sized product slices. The coordinator planning lane should promote one candidate at a time into a stable feature spec with acceptance criteria, an automated test plan, and a manual Figma walkthrough.

## Roadmap Rules

Each roadmap candidate should include:

- Product value.
- User-visible or owner-visible outcome.
- Likely scope and non-goals.
- Human-in-loop gates.
- Known risks or open architecture questions.

The coordinator planning lane later turns selected candidates into feature specs with acceptance criteria, automated test plans, and walkthrough definitions. Name feature specs as `features/NN-short-kebab-title.md`.

## Candidate Index

| Candidate | Product value | User/owner outcome | Likely scope | Non-goals | Human gates | Risks/open questions | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C01: Provider matrix and relay stabilization | Users can choose a supported model provider instead of being limited by Figma iframe CORS. | Every advertised provider has coherent settings, request/response handling, actionable errors, and relay guidance. | Provider builders/extractors, session-only credentials, fixed loopback transport, hardened relay, UI settings, manifest permissions, tests, and docs. | Hosted key management, billing, provider accounts, publishing the relay package, custom/remote relays, or a remote proxy service. | Real provider keys, external calls, starting the relay, adding domains. | Provider APIs and model lists change; real calls are not covered by pure tests. | Automated gates complete; human live walkthrough pending |
| C02: Reversible merge intelligence | Users can consolidate noisy tokens with confidence instead of accepting opaque destructive changes. | Each merge shows rationale, dry-run impact, conflicts, and Undo before Apply. | Family clustering, tiered rationale, font/mode/alias safety, merge journal, Refine UI, focused tests. | Undoing Figma writes after Apply or automatic acceptance of distinct-value merges. | Merge aggressiveness, semantic naming behavior, destructive-looking UX. | Alias cycles, mode mismatches, and layer-binding counts can be subtle. | Agent-complete; human disposable-file walkthrough pending |
| C03: Token health dashboard | Users can see whether the generated system is usable and where raw design drift remains. | Coverage, contrast, naming, orphan, unused-token, and alias-chain findings are visible in Refine/Done. | Pure audit metrics, shared types, grouped UI, tests. | Full accessibility certification or automatic remediation. | Metric thresholds and prioritization. | Scores can imply false precision without clear explanations. | Agent-complete; human UI walkthrough pending |
| C04: Snapshots and change log | Maintainers can understand how the design system changed between scans. | Save bounded local snapshots and inspect added, removed, renamed, value, and alias changes. | Pure diff logic, `clientStorage` messages, bounded persistence, Versions UI, tests. | Cloud sync, collaboration, branching, or long-term backups. | Retention defaults and rename heuristics. | Figma storage limits and false rename matches. | Agent-complete; human persistence/reopen walkthrough pending |
| C05: Release hardening | The v3 branch is ready for real-document evaluation and eventual release. | Automated checks pass and a disposable Figma file completes the documented walkthrough without secret leakage or unsafe writes. | Cross-feature review, error/empty states, relay health, manual walkthrough, docs, release checklist. | Publishing or production deployment without explicit approval. | Real provider testing, Figma Community submission, package publishing. | Automated tests do not cover live Figma writes or upstream network behavior. | Automated gates complete; human Figma/live-provider walkthrough pending |
| C06: Typography consolidation and UX refresh | Users get a compact, usable type scale instead of a text style for every minor source variation. | Safe 1-2 px variants consolidate by default, the reduction is visible, and every decision remains reversible before Apply. | Bounded typography similarity, representative selection, recommendation defaults, Review/Refine information architecture, Linear-inspired visual refresh, tests, and walkthrough. | Cross-family or cross-weight normalization, automatic role redesign, or undoing Figma writes after Apply. | Merge aggressiveness and visual direction. | Transitive clustering and leading/tracking normalization can erase intent unless bounded carefully. | Agent-complete; human disposable-file walkthrough pending |
| C07: Fast design-system manager | LintSense manages compact color Variables and literal Text Styles without depending on AI for the core workflow. | Policy-driven growth control, deviation Inbox, optional compact AI review, reconciliation, and continuous drift management. | Source of truth: `features/07-design-system-manager-fast-core.md`; implementation starts with Typography Styles Only. | Spacing, radius, effects, shadows, gradients, typography Variables, hosted backend, or automatic deletion. | Existing generated-variable cleanup, AI data scope, and future destructive migrations. | Existing snapshots use internal typography axes; migration must preserve compatibility while stopping Figma publication. | Slices 1–7 agent-complete; all automated gates pass; combined human Figma walkthrough pending |
