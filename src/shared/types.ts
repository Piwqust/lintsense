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

export type Provider = 'copy-paste' | 'anthropic' | 'openai' | 'cerebras' | 'gemini' | 'groq' | 'grok' | 'deepseek' | 'openrouter' | 'local'

export type LiveProvider = Exclude<Provider, 'copy-paste'>

const PROVIDERS: readonly Provider[] = [
  'copy-paste',
  'anthropic',
  'openai',
  'cerebras',
  'gemini',
  'groq',
  'grok',
  'deepseek',
  'openrouter',
  'local',
]

/** Color-step naming scale. Mirrors core/naming's `Scale` structurally so the two
 *  are assignable without this leaf module importing core. */
export type NamingScale = 'tailwind' | 'numeric' | 'radix'

/** Persisted plugin settings. The V3 surface persists only these non-secret
 *  fields; credentials are intentionally not part of this contract. */
export interface PluginSettings {
  provider: Provider
  models: Partial<Record<LiveProvider, string>>
  locale: 'en' | 'ru'
  rebindLayers: boolean
  /** Explicit UI theme; absent/'system' follows the OS preference. */
  theme?: 'system' | 'light' | 'dark'
  /** Naming knobs threaded into the AI prompt (all optional, validated on read). */
  scale?: NamingScale
  neutralFamily?: string
  customRules?: string
  keyColors?: KeyColors
  /** Snap font sizes onto a clean ramp during refinement (default on). */
  snapSizes?: boolean
  /** Correct contradictory color roles from placement during refinement (default on). */
  correctRoles?: boolean
}

const NAMING_SCALES: readonly NamingScale[] = ['tailwind', 'numeric', 'radix']
const NEUTRAL_FAMILY_NAMES: readonly string[] = ['neutral', 'gray', 'slate', 'zinc', 'stone']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isProvider(value: unknown): value is Provider {
  return typeof value === 'string' && PROVIDERS.includes(value as Provider)
}

/**
 * Selects only the canonical non-secret V3 settings from a (possibly manager-era)
 * stored object, discarding every field V3 no longer uses. The legacy active
 * `model` field is migrated into `models[provider]`. Credentials and relay fields
 * are never returned.
 */
export function sanitizePersistedSettings(value: unknown): Partial<PluginSettings> | null {
  if (!isRecord(value)) return null
  const clean: Partial<PluginSettings> = {}
  if (isProvider(value.provider)) clean.provider = value.provider

  const models: Partial<Record<LiveProvider, string>> = {}
  if (isRecord(value.models)) {
    for (const provider of PROVIDERS) {
      if (provider === 'copy-paste') continue
      const model = value.models[provider]
      if (typeof model === 'string') models[provider] = model
    }
  }
  if (clean.provider && clean.provider !== 'copy-paste' && typeof value.model === 'string' && models[clean.provider] === undefined) {
    models[clean.provider] = value.model
  }
  clean.models = models

  if (value.locale === 'en' || value.locale === 'ru') clean.locale = value.locale
  if (typeof value.rebindLayers === 'boolean') clean.rebindLayers = value.rebindLayers

  if (value.theme === 'system' || value.theme === 'light' || value.theme === 'dark') clean.theme = value.theme
  if (typeof value.scale === 'string' && NAMING_SCALES.includes(value.scale as NamingScale)) clean.scale = value.scale as NamingScale
  if (typeof value.neutralFamily === 'string' && NEUTRAL_FAMILY_NAMES.includes(value.neutralFamily))
    clean.neutralFamily = value.neutralFamily
  if (typeof value.customRules === 'string') clean.customRules = value.customRules.slice(0, 1000)
  if (typeof value.snapSizes === 'boolean') clean.snapSizes = value.snapSizes
  if (typeof value.correctRoles === 'boolean') clean.correctRoles = value.correctRoles
  const keyColors = sanitizeKeyColors(value.keyColors)
  if (keyColors) clean.keyColors = keyColors
  return clean
}

/** Keep only well-formed #rrggbb entries from a stored keyColors object. */
function sanitizeKeyColors(value: unknown): KeyColors | null {
  if (!isRecord(value)) return null
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : undefined)
  const out: KeyColors = {}
  if (hex(value.brand)) out.brand = value.brand as string
  if (hex(value.background)) out.background = value.background as string
  if (hex(value.text)) out.text = value.text as string
  return Object.keys(out).length ? out : null
}

/** Figma line-height: a pixel/percent value, or AUTO. */
export type LineHeight = { readonly unit: 'PIXELS' | 'PERCENT'; readonly value: number } | { readonly unit: 'AUTO' }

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
  // Structural placement evidence (filled during extraction). `roles` are the
  // structural jobs this color does on the canvas, ranked by frequency
  // (background, surface, border, text, icon, fill); `nearText` is a couple of
  // representative labels sitting on/next to it. Both help the AI name by where the
  // value actually lives, not just by its hue.
  roles?: string[]
  nearText?: string[] // representative nearby/contained text labels
  // For a TEXT color, the surface it sits on, ranked: 'dark'/'light' tone plus
  // 'brand' for a saturated surface. The decisive signal for naming on-* text roles
  // (white text on:dark → text/on-inverse, on:brand → text/on-brand).
  onSurface?: string[]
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
  // Element archetypes this text sits inside (button, input, card…), ranked by
  // frequency — structural evidence for the role even when the layer name is
  // generic. A label inside a Button is a label, not a heading, however big it is.
  roles?: string[]
  pages?: string[] // page names where it appears (set during extraction)
}

export interface ExistingColorVariable {
  id: string
  name: string
  canonicalName?: string
  collection: string
  managed: boolean
  hidden: boolean
  modeValues: Record<string, string>
  used: number
}

export interface ExistingTextStyle {
  id: string
  name: string
  canonicalName?: string
  managed: boolean
  remote: boolean
  fontFamily: string
  fontStyle: string
  fontSize: number
  lineHeight: LineHeight
  letterSpacing: LetterSpacing
  textCase: string
  textDecoration: string
  used: number
}

export interface ExistingLibraryInventory {
  colorVariables: ExistingColorVariable[]
  textStyles: ExistingTextStyle[]
}

export interface BindingInventory {
  boundColorPaints: number
  unboundColorPaints: number
  boundTextSegments: number
  unboundTextSegments: number
  unboundColorSamples?: string[]
  unboundTextSamples?: string[]
}

export interface Inventory {
  meta: {
    pageName: string
    nodesScanned: number
    scope: string
    pages?: string[]
    /** Why the scan came back empty, so the UI can tailor the empty state. */
    reason?: 'empty_selection' | 'empty_page' | 'empty_file'
    bindings?: BindingInventory
  }
  colors: RawColor[]
  type: RawTextToken[]
  library?: ExistingLibraryInventory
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

/** Analysis-only color family. It never participates in destructive clustering. */
export interface ColorFamilyCluster {
  family: string
  opacityBucket: number
  members: { id: string; lightness: number }[]
}

/** Analysis-only typography family grouped on a single weight/style axis. */
export interface TypeWeightCluster {
  fontFamily: string
  fontStyle: string
  italic: boolean
  textCase: string
  textDecoration: string
  members: { id: string; fontSize: number }[]
}

// ---------------------------------------------------------------------------
// Stage 3 — design system (AI output or heuristic fallback)
//
// Two-tier, two-collection model:
//   Primitives collection — raw values, hidden from publishing:
//     colorPrimitives  (neutral/0..1000, blue/500, …)
//     fontFamilies / fontWeights / fontSizes  (internal typography lookup axes)
//   Semantic collection — the tokens designers actually use:
//     semanticColors   (aliases pointing at a color primitive)
//     textTokens       (role/size composites with resolved literal style values)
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

/** Internal typography lookup axes used for generation, merge, and validation. */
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
 * internal typography axes; fontFamily/fontStyle/fontSize are the resolved
 * literal values used for rendering, export, and Text Style creation.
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
  tier: 'recommended' | 'optional'
  /** Safe local typography consolidations and exact redundant roles may start selected. */
  defaultSelected?: boolean
  /** AI's self-reported certainty in [0, 1]. Attached only when the reply provides
   *  a valid value; the V3 verdict surfaces it and derives a label from `tier`
   *  when it is absent. A present-but-malformed confidence is rejected at parse. */
  confidence?: number
}

export type MergeConflictCode =
  | 'dest-missing'
  | 'source-missing'
  | 'font-mismatch'
  | 'mode-mismatch'
  | 'opacity-mismatch'
  | 'alias-cycle'
  | 'duplicate-after-merge'

export interface MergeConflict {
  code: MergeConflictCode
  message: string
  item?: string
}

export interface MergeTokenCounts {
  colorPrimitives: number
  semanticColors: number
  textTokens: number
  fontFamilies: number
  fontWeights: number
  fontSizes: number
  lineHeights: number
  letterSpacings: number
}

export interface MergeAliasChange {
  role: string
  mode: 'light' | 'dark'
  from: string
  to: string
}

export interface MergeAxisRemoval {
  axis: 'fontFamilies' | 'fontWeights' | 'fontSizes' | 'lineHeights' | 'letterSpacings'
  key: string
}

/** Pure structural impact for one suggestion. */
export interface MergeDryRun {
  suggestionId: string
  wouldFold: string[]
  sourceIdsMoved: string[]
  aliasesRepointed: MergeAliasChange[]
  removedAxisKeys: MergeAxisRemoval[]
  before: MergeTokenCounts
  after: MergeTokenCounts
  conflicts: MergeConflict[]
  canApply: boolean
}

export interface MergeJournalEntry {
  suggestionId: string
  beforeFingerprint: string
  afterFingerprint: string
  removedValues: { kind: MergeKind; name: string; value: unknown }[]
  survivorState: { before: unknown; after: unknown }
  aliasChanges: MergeAliasChange[]
  removedAxes: MergeAxisRemoval[]
  /** Exact immutable snapshot used only by stale-safe single-entry revert. */
  beforeSystem: DesignSystem
}

export interface MergeReplay {
  system: DesignSystem
  journal: MergeJournalEntry[]
  appliedSuggestionIds: string[]
  dryRuns: Record<string, MergeDryRun>
}

export type MergeRevertResult = { ok: true; system: DesignSystem } | { ok: false; reason: 'stale-journal'; system: DesignSystem }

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

export interface ApplyProgress {
  phase: 'tokens' | 'rebind'
  done: number
  total: number
}

/** Read-only dry run shown before Apply: how many layers/styles would change. */
export interface PreviewResult {
  rebindColors: number // fill/stroke paints that would bind to a variable
  rebindText: number // text segments that would take a text style
  styles: number // distinct paint styles that would be bound to a variable
}

/** Read-only comparison of the exact document-binding plan before and after
 *  one merge suggestion. `changed` counts bindings whose future target differs. */
export interface MergeDocumentImpact {
  before: PreviewResult
  after: PreviewResult
  changed: PreviewResult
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
  reusedManaged: number
  reusedUserOwned: number
  renamedConflicts: number
  deprecatedManaged: number
  errors: string[]
}
