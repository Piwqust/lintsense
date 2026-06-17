# Project Brief

Init status: initialized

## Snapshot

- Project name: LintSense
- One-sentence idea: Turn colors and typography found in a Figma document into compact color Variables and reusable Text Styles, then manage future drift.
- Primary user: Figma designers and design-system maintainers working with inconsistent or legacy files.
- Current milestone: v3 Design System Specialist and Manager.
- Repository: `C:/Users/wheny/Desktop/CODE/LintSense_v2`.
- GitHub: `origin` is configured as `https://github.com/Piwqust/lintsense.git`; pushing or creating GitHub resources still requires human approval.
- Last updated: 2026-06-16

## Product Intent

LintSense scans a Figma page, selection, or file; extracts color and typography usage; proposes compact color Variables and literal Text Styles; and applies them without forcing a manual inventory. It should help teams turn inconsistent source files into a maintainable design-system foundation while keeping the designer in control of naming, merging, themes, optional AI review, and layer rebinding.

## Success Criteria

- A user can scan, review, refine, apply, and export a color-and-type design system from a real Figma document.
- Live AI works through supported direct providers, local OpenAI-compatible servers, or the optional loopback relay without storing or logging API keys.
- Merge suggestions remain font-safe, explain their rationale, preview their impact, detect conflicts, and can be reversed before Apply.
- The plugin exposes actionable token-health findings and can compare saved design-system snapshots.
- A configurable growth policy limits token proliferation without destructive automatic changes.
- A local deviation Inbox and optional compact AI review focus attention on unresolved semantic work.
- Typecheck, lint, formatting, pure-logic tests, and production build pass before handoff.

## Non-Goals

- Spacing, radius, effect, shadow, or gradient token extraction.
- Publishing font family, weight, size, line height, or letter spacing as Figma Variables.
- Importing and normalizing an existing external design system.
- A hosted LintSense backend, account system, billing system, or cloud secret storage.
- Expanding scan scope beyond the existing selection, page, and whole-file modes.
- Automatic production publishing or Figma Community submission.

## Users And Workflows

Primary workflow:

- Scan a Figma document, review extracted colors and typography, triage deviations, refine names/themes/merges, apply Variables and Text Styles, and optionally rebind layers.

Secondary workflows:

- Export DTCG JSON.
- Use Anthropic, hosted providers through the relay, or a local OpenAI-compatible model.
- Audit token health and compare the current system with earlier snapshots.

## Architecture And Stack

Preferred stack:

- TypeScript, React 18, esbuild, and the Figma Plugin API.
- Node.js 18+ for the optional zero-dependency local relay.

Interfaces:

- Figma sandbox entrypoint in `src/code.ts`.
- React UI iframe: `src/ui.tsx` bootstraps the 2.5 "System Studio" interface in `src/ui2/` (the retired "Spectrum" `src/ui/` tree was removed at the 2.5 cut-over).
- Loopback relay in `relay/index.js`.

Data model or storage:

- Pure design-system and inventory contracts in `src/shared/types.ts`.
- Figma `clientStorage` for local plugin settings and bounded snapshots.
- No external database.

External services:

- Optional, user-selected AI providers: Anthropic, OpenAI, Cerebras, Gemini, Groq, xAI, DeepSeek, OpenRouter, and local OpenAI-compatible servers.
- Figma runtime and document APIs.
- No MCP servers or workspace connectors are approved for this project.

Provider transport boundary:

- Anthropic and Local use direct requests.
- Hosted providers use the bundled loopback relay at `http://localhost:8787`.
- Custom or remote relay URLs are not part of the current milestone.

## Data, Privacy, And Risk

Sensitive data:

- User-supplied provider API keys.
- Figma document inventory and contextual layer names included in AI prompts.

Secret handling:

- Agents do not request, read, store, or pass provider keys.
- Humans enter keys through the plugin or provider-controlled UI.
- Provider credentials live in UI session memory only and are not persisted in Figma storage.
- Legacy persisted credentials are removed during settings migration without displaying or logging them.
- Secret-dependent commands require a separately approved local/provider path that does not print values.

Risky operations:

- Creating or changing Figma variables, styles, modes, and layer bindings.
- Sending generated prompts to an external AI provider.
- Starting the local relay or publishing packages/plugins.

Recovery and backup expectations:

- Preserve the user's dirty worktree and never overwrite unrelated changes.
- Keep merge changes reversible before Apply.
- Keep snapshot history bounded in `figma.clientStorage`.
- Require a manual Figma walkthrough for document-writing behavior.

## Human-In-The-Loop Gates

MUST involve human:

- Adding providers or domains, changing privacy/data-retention behavior, handling real API keys, starting external or local services, publishing packages/plugins, deploying, creating remotes, or pushing.
- Broad product-scope changes such as adding new token domains or changing what document data is sent to AI.

SHOULD involve human:

- Naming defaults, theme behavior, merge aggressiveness, visual/UI direction, roadmap priority, and destructive-looking rebinding UX.

Agent may decide:

- Low-risk implementation details consistent with this brief, feature specs, and existing code.
- Test fixtures, internal helper boundaries, and documentation corrections that do not change product behavior or external access.

## Agent Orchestration Model

Recommended default:

- Coordinator, architect, one bounded implementation worker, and a walkthrough agent for the first formal slice.
- Later lanes may use a smaller team; add a reviewer for correctness, security, contract, or regression risk.

Specialists to add only when useful:

- Analyst
- Architect
- Reviewer
- Walkthrough/test guide
- Deployment guide
- UI/UX reviewer

Custom recurring roles:

- None currently.

## Delivery Plan

Implemented slices:

- C01 provider matrix and fixed loopback relay.
- C02 reversible merge preview, conflicts, document-impact estimation, and Undo.
- C03 token-health dashboard.
- C04 bounded local snapshots and change log.

Remaining release work:

- Complete Feature 08, the Mobbin-backed UI redesign that turns the plugin into a persistent manager workspace.
- Execute the approved human Figma and live-provider walkthroughs.
- Keep publication, remotes, pushes, and deployment as separate approvals.

## Testing And Walkthrough

Automated checks:

- `npm run typecheck`
- `npm run lint`
- `npm run format:check`
- `npm test`
- `npm run build`

Manual walkthrough expectations:

- Import `manifest.json` in Figma desktop and exercise scan, Overview, Inbox, Library, Changes, Apply, export, provider error handling where relevant, and relay health only when explicitly approved.

Definition of done:

- Relevant automated checks pass, the exact user workflow is manually verified when Figma APIs are touched, no secrets are stored or logged, docs match shipped behavior, and remaining risks are recorded.

## Open Questions

- Which additional providers, if any, should receive human-run live checks during release hardening after C01?
