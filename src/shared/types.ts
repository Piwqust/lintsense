// Core data contracts shared across the sandbox and UI.
// These mirror the documented pipeline: Inventory (extraction) -> MergeGroups
// (clustering) -> DesignSystem (AI/heuristic output) -> ApplyResult.

/** Where a scan reads nodes from. */
export type ScanScope = 'page' | 'selection' | 'file'

/** Colors the user designates up front in Review (hex values), so role detection
 *  isn't left to guessing. Each overrides the corresponding semantic role. */
export interface KeyColors {
  brand?: string
  background?: string
  text?: string
}

/** Persisted plugin settings (stored via figma.clientStorage). */
export interface PluginSettings {
  /** Color-step naming scale: Tailwind 50–950, numeric 100–900, or radix-like 1–12. */
  scale: 'tailwind' | 'numeric' | 'radix'
  /** Family word used for the neutral/gray ramp. */
  neutralFamily: 'neutral' | 'gray' | 'slate' | 'zinc' | 'stone'
  mergeDeltaE: number
  semantic: boolean
  hidePrimitives: boolean
  rebindLayers: boolean
  createStyles: boolean
  /** Single default mode, or an auto-derived Light + Dark pair on the Semantic
   *  collection. */
  themeMode: 'single' | 'light-dark'
  customRules: string
  provider:
    | 'copy-paste'
    | 'anthropic'
    | 'openai'
    | 'cerebras'
    | 'gemini'
    | 'groq'
    | 'grok'
    | 'deepseek'
    | 'openrouter'
    | 'local'
  /** Legacy single key field — kept for backward-compat read; new code reads from
   *  `apiKeys[provider]` first and falls back here when empty. */
  apiKey: string
  /** Per-provider API keys (bring-your-own-key, never logged). Keyed by the
   *  provider value above (sans `'copy-paste'`). */
  apiKeys?: Partial<Record<
    | 'anthropic'
    | 'openai'
    | 'cerebras'
    | 'gemini'
    | 'groq'
    | 'grok'
    | 'deepseek'
    | 'openrouter'
    | 'local',
    string
  >>
  /** Per-provider model selection — same keying as `apiKeys`. */
  models?: Partial<Record<
    | 'anthropic'
    | 'openai'
    | 'cerebras'
    | 'gemini'
    | 'groq'
    | 'grok'
    | 'deepseek'
    | 'openrouter'
    | 'local',
    string
  >>
  /** Legacy single model field — read fallback for `models[provider]`. */
  model: string
  /** Base URL for the local / OpenAI-compatible backend (Ollama, LM Studio, …). */
  baseUrl: string
  /** Route hosted providers through a local CORS relay (ships in `relay/`).
   *  Off by default — direct calls work for Anthropic + local servers. */
  useRelay?: boolean
  /** Where the relay listens. Defaults to http://localhost:8787 when off. */
  relayUrl?: string
  temp: string
  devMode: boolean
  locale: 'en' | 'ru'
  /** Last-run memory shown on the Scan landing (0 = never run). */
  lastColors: number
  lastType: number
}

/** Figma line-height: a pixel/percent value, or AUTO. */
export type LineHeight =
  | { readonly unit: 'PIXELS' | 'PERCENT'; readonly value: number }
  | { readonly unit: 'AUTO' }

/** Figma letter-spacing: always a pixel/percent value. */
export interface LetterSpacing {
  readonly unit: 'PIXELS' | 'PERCENT'
  readonly value: number
}

// ---------------------------------------------------------------------------
// Stage 1 — extraction inventory
// ---------------------------------------------------------------------------

export interface RawColor {
  id: string // 'c0'
  hex: string // '#2d6cdf'
  opacity: number
  // `gradient` counts appearances as a gradient stop. It is deliberately NOT part
  // of brand/role scoring (colorTotal = fill+stroke+text) — a gradient color is
  // captured as a token but never skews role detection (see extract.collectGradient).
  usage: { fill: number; stroke: number; text: number; gradient?: number }
  samples: string[] // node names where it appears
  contexts?: string[] // nearest component/frame names (for purpose-based naming)
  pages?: string[] // page names where it appears (set during extraction)
}

export interface RawTextToken {
  id: string // 't0'
  fontFamily: string
  fontStyle: string
  fontSize: number
  lineHeight: LineHeight
  letterSpacing: LetterSpacing
  textCase: string
  textDecoration: string
  usage: number
  samples: string[]
  contexts?: string[] // nearest component/frame names (for purpose-based naming)
  pages?: string[] // page names where it appears (set during extraction)
}

export interface Inventory {
  meta: {
    pageName: string
    nodesScanned: number
    scope: string
    pages?: string[]
    /** Why the scan came back empty, so the UI can tailor the empty state. */
    reason?: 'empty_selection' | 'empty_page' | 'empty_file'
  }
  colors: RawColor[]
  type: RawTextToken[]
}

// ---------------------------------------------------------------------------
// Stage 2 — clustering
// ---------------------------------------------------------------------------

export interface MergeGroup {
  id: string // 'g0'
  kind: 'color' | 'type'
  members: string[] // RawColor/RawTextToken ids
  reason: string
  metric?: number // e.g. max ΔE within the group
}

// ---------------------------------------------------------------------------
// Stage 3 — design system (AI output or heuristic fallback)
//
// Two-tier, two-collection model:
//   Primitives collection — raw values, hidden from publishing:
//     colorPrimitives  (neutral/0..1000, blue/500, …)
//     fontFamilies / fontWeights / fontSizes  (the typography axes)
//   Semantic collection — the tokens designers actually use:
//     semanticColors   (aliases pointing at a color primitive)
//     textTokens       (role/size composites that reference the font axes)
// ---------------------------------------------------------------------------

/** Tier-1 raw color, e.g. { name: 'blue/500', value: '#0088ff' }. */
export interface ColorPrimitive {
  name: string
  value: string // hex
  fromIds: string[] // RawColor ids collapsed here
  pages?: string[] // pages this color appears on (filled by annotatePages)
}

/** Tier-2 semantic color: a role name aliased to a primitive by name. When the
 *  system has multiple modes, `alias` is the default/Light value and `darkAlias`
 *  (when set) is the primitive the role resolves to in the Dark mode. */
export interface SemanticColor {
  name: string // 'brand/primary', 'text/default'
  alias: string // a ColorPrimitive.name, e.g. 'blue/500'
  darkAlias?: string // a ColorPrimitive.name used in the Dark mode (defaults to alias)
}

/** Typography axis primitives (kept out of token names). */
export interface FontFamilyToken {
  key: string // 'sans', 'brand', 'mono'
  value: string // Figma font family, e.g. 'SF Pro'
}
export interface FontWeightToken {
  key: string // 'regular', 'medium', 'semibold', 'bold', 'heavy'
  value: string // Figma font style string, e.g. 'Semibold'
}
export interface FontSizeToken {
  key: string // 'xs', 'sm', 'md', 'lg', 'xl', '2xl', …
  value: number
}
export interface LineHeightToken {
  key: string
  value: number // only support numeric line heights as variables for now
}
export interface LetterSpacingToken {
  key: string
  value: number
}

/**
 * A composite text style named only by role/size. The *Key fields reference the
 * typography primitives (for variable binding); fontFamily/fontStyle/fontSize
 * are the resolved literal values (for rendering + loadFontAsync), filled in
 * from the primitive tables at parse/generate time so they always match.
 */
export interface TextToken {
  name: string // 'body/md', 'heading/lg', 'body/md-strong'
  fromIds: string[]
  familyKey: string // -> FontFamilyToken.key
  weightKey: string // -> FontWeightToken.key
  sizeKey: string // -> FontSizeToken.key
  lineHeightKey?: string
  letterSpacingKey?: string
  fontFamily: string // resolved literal
  fontStyle: string // resolved literal (Figma style string)
  fontSize: number // resolved literal
  lineHeight: LineHeight
  letterSpacing: LetterSpacing
  textCase?: string
  textDecoration?: string
  pages?: string[] // pages this text style appears on (filled by annotatePages)
}

/**
 * A same-purpose consolidation the AI proposes but does NOT bake into the base
 * system — the user curates these in Refine. `from`/`into` are names of items in
 * the built system (the kind says which list): color = ColorPrimitive names,
 * size = TextToken names, role = SemanticColor names. Applied deterministically
 * and reversibly by core/merge.ts.
 */
export type MergeKind = 'color' | 'size' | 'role'
export interface MergeSuggestion {
  id: string // 's0' (parser assigns if missing)
  kind: MergeKind
  from: string[] // names to fold away
  into: string // survivor name to keep
  rationale: string // one-sentence analysis/conclusion
  tier: 'recommended' | 'optional' // recommended => default ON
}

export interface DesignSystem {
  colorPrimitives: ColorPrimitive[]
  semanticColors: SemanticColor[]
  fontFamilies: FontFamilyToken[]
  fontWeights: FontWeightToken[]
  fontSizes: FontSizeToken[]
  lineHeights?: LineHeightToken[]
  letterSpacings?: LetterSpacingToken[]
  textTokens: TextToken[]
  /** AI/heuristic same-purpose merge proposals, curated in Refine. */
  suggestedMerges?: MergeSuggestion[]
  /** Ordered mode names for the Semantic collection, e.g. ['Light','Dark'].
   *  Absent/length-1 ⇒ single-mode (the v1 behavior). */
  modes?: string[]
}

// ---------------------------------------------------------------------------
// Stage 5 — apply result
// ---------------------------------------------------------------------------

export interface ApplyOptions {
  hidePrimitives: boolean
  /** After creating tokens, rebind matching page layers to them. */
  rebindLayers?: boolean
  /** ΔE tolerance used when matching a layer's color to a primitive. */
  mergeDeltaE?: number
  /** Rebind across every page in the file (set for a whole-file scan). */
  rebindAllPages?: boolean
  /** Create a paint style per semantic token. Off by default — variables are
   *  applied directly, so styles are mostly legacy and add clutter. */
  createStyles?: boolean
  /** Developer mode: after applying, re-read the document and return a
   *  VerifySnapshot so the work can be independently audited. */
  devMode?: boolean
}

/** Read-only dry run shown before Apply: how many layers/styles would change. */
export interface PreviewResult {
  rebindColors: number // fill/stroke paints that would bind to a variable
  rebindText: number // text segments that would take a text style
  styles: number // distinct paint styles that would be bound to a variable
}

export interface ApplyResult {
  collections: number
  variables: number
  paintStyles: number
  textStyles: number
  /** Modes written on the Semantic collection (1 = single; 2 = Light + Dark). */
  modes: number
  /** Layer paints (fills/strokes) rebound to color variables. */
  boundColors: number
  /** Text ranges rebound to text styles. */
  boundText: number
  /** Existing paint styles whose paints were bound to variables (so the layers
   *  keep their style and the style now resolves through a variable). */
  boundStyles: number
  /** Remote (library) paint styles that couldn't be bound — they're read-only. */
  skippedRemoteStyles: number
  errors: string[]
}

// ---------------------------------------------------------------------------
// Developer mode — independent post-apply verification + system audit
// ---------------------------------------------------------------------------

/** Re-read of the document AFTER apply (built in the sandbox), used to verify
 *  that what was written matches what was intended. */
export interface VerifySnapshot {
  /** The collections that now exist (Primitives / Semantic) with their sizes. */
  collections: { name: string; modeCount: number; variableCount: number }[]
  /** Every variable read back from those collections. */
  variables: { name: string; type: string; collection: string; hidden: boolean; value?: string }[]
  /** Color primitives whose written-back value differs from what was intended
   *  (catches setValueForMode / hex-conversion bugs). */
  valueMismatches: { name: string; expected: string; actual: string }[]
  /** Independent re-measurement of the rebind, not an echo of ApplyResult. */
  rebind: { scannedNodes: number; boundColorPaints: number; unboundMatchable: number }
  /** Remote (library) styles encountered that couldn't be edited. */
  remoteStylesSkipped: number
}

/** A pure system-level audit finding (no figma access needed). */
export interface AuditFinding {
  level: 'error' | 'warn' | 'info'
  code: string
  message: string
}
