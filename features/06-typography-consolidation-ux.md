# Feature 06: Typography Consolidation And UX Refresh

## Product Value

LintSense turns noisy typography into a compact, usable scale instead of creating a text style for every minor source variation.

## User Outcome

- Safe 1–2 px typography variants are consolidated automatically before Apply.
- Family, weight, italic, case, and decoration boundaries remain intact.
- Similar leading and tracking values can share one representative style.
- Review shows the reduction from raw styles to the proposed system.
- Refine exposes every automatic decision with Undo and impact details.

## Safety Rules

- Never merge across font family, font style, italic state, text case, or decoration.
- A consolidation cluster must fit entirely inside the configured 2 px size tolerance; transitive chains cannot exceed it.
- Numeric line heights must remain close in rendered pixels. `AUTO` only matches `AUTO`.
- Letter spacing must remain close after conversion to pixels.
- The highest-usage compatible token survives, with deterministic tie-breaking.
- Recommended typography merges start applied but remain reversible until Figma Apply starts.

## UX Direction

- Linear-inspired professional tool: dark neutral surfaces, compact rows, crisp dividers, restrained lime accent.
- Review emphasizes “found → proposed” counts and consolidation decisions instead of a long undifferentiated specimen list.
- Refine promotes optimization status above token editing and keeps detailed impact progressively disclosed.
- Avoid gradients, decorative glow, oversized cards, and redundant headings.

## Acceptance Criteria

- 14 px and 16 px compatible styles can consolidate; 14 px, 16 px, and 18 px cannot become one transitive 4 px cluster.
- Different families, weights, case, or decoration never consolidate.
- Large leading or tracking differences remain separate.
- Safe typography suggestions are recommended and selected by default.
- Undo restores the immutable source-derived system.
- Review and Refine clearly display raw count, proposed count, and reduction.
- Existing color, semantic-role, snapshot, health, provider, and Apply behavior remains intact.

## Verification

- Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build`.
- Inspect the built plugin UI at a representative compact Figma-plugin viewport.
- Complete a human Figma walkthrough with same-family 14/15/16 px variants, a cross-weight variant, a case variant, and a large-leading variant.
