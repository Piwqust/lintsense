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

/** @deprecated Legacy migration input only. Never persist, return to the UI, or log. */
export interface LegacyPluginSettings {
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
  provider: 'copy-paste' | 'anthropic' | 'openai' | 'cerebras' | 'gemini' | 'groq' | 'grok' | 'deepseek' | 'openrouter' | 'local'
  /** Legacy single key field — kept for backward-compat read; new code reads from
   *  `apiKeys[provider]` first and falls back here when empty. */
  apiKey: string
  /** Per-provider API keys (bring-your-own-key, never logged). Keyed by the
   *  provider value above (sans `'copy-paste'`). */
  apiKeys?: Partial<Record<'anthropic' | 'openai' | 'cerebras' | 'gemini' | 'groq' | 'grok' | 'deepseek' | 'openrouter' | 'local', string>>
  /** Per-provider model selection — same keying as `apiKeys`. */
  models?: Partial<Record<'anthropic' | 'openai' | 'cerebras' | 'gemini' | 'groq' | 'grok' | 'deepseek' | 'openrouter' | 'local', string>>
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

export type Provider = 'copy-paste' | 'anthropic' | 'openai' | 'cerebras' | 'gemini' | 'groq' | 'grok' | 'deepseek' | 'openrouter' | 'local'

export type LiveProvider = Exclude<Provider, 'copy-paste'>

export type PolicyRuleCode = 'color-budget' | 'semantic-budget' | 'text-style-budget' | 'color-family-budget' | 'semantic-vocabulary'

export interface PolicyException {
  id: string
  rule: PolicyRuleCode
  target: string
  reason: string
}

export interface TokenPolicy {
  version: 1
  maxColorPrimitives: number
  maxSemanticRoles: number
  maxTextStyles: number
  maxColorStepsPerFamily: number
  enforceSemanticVocabulary: boolean
  semanticPrefixes: string[]
  exceptions: PolicyException[]
}

export type DeviationKind =
  | 'new-color'
  | 'new-text-style'
  | 'duplicate-semantic-role'
  | 'unsupported-semantic-role'
  | 'policy-limit'
  | 'unbound-color'
  | 'unbound-text'
  | 'unused-managed-item'
  | 'theme-gap'
export type DeviationTarget = 'colors' | 'type' | 'semantic' | 'policy' | 'library'
export type DeviationAction = 'accept' | 'map' | 'merge' | 'ignore' | 'approve-exception' | 'review'

export interface DeviationResolution {
  id: string
  fingerprint: string
  action: 'dismissed'
}

export interface Deviation {
  id: string
  fingerprint: string
  kind: DeviationKind
  target: DeviationTarget
  level: 'warn' | 'info'
  title: string
  detail: string
  impact: string
  actions: DeviationAction[]
  sourceId?: string
  relatedNames?: string[]
  policyFindingId?: string
}

export interface DeviationInbox {
  all: Deviation[]
  visible: Deviation[]
  dismissed: number
}

export interface AiReviewCacheEntry {
  itemId: string
  itemFingerprint: string
  policyFingerprint: string
  action: 'keep' | 'assign'
  target?: string
  confidence: number
  reasonCode: string
}

/** Cached AI decision for one merge suggestion, keyed by the suggestion's
 *  evidence fingerprint so unchanged suggestions are never re-sent. */
export interface AiMergeCacheEntry {
  itemId: string
  itemFingerprint: string
  apply: boolean
  confidence: number
  reasonCode: string
}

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

/** Persisted plugin settings. Credentials are intentionally not part of this contract. */
export interface PluginSettings {
  scale: 'tailwind' | 'numeric' | 'radix'
  neutralFamily: 'neutral' | 'gray' | 'slate' | 'zinc' | 'stone'
  mergeDeltaE: number
  semantic: boolean
  hidePrimitives: boolean
  rebindLayers: boolean
  createStyles: boolean
  themeMode: 'single' | 'light-dark'
  customRules: string
  provider: Provider
  models: Partial<Record<LiveProvider, string>>
  baseUrl: string
  temp: string
  devMode: boolean
  locale: 'en' | 'ru'
  lastColors: number
  lastType: number
  policy: TokenPolicy
  deviationResolutions: DeviationResolution[]
  aiReviewCache: AiReviewCacheEntry[]
  aiMergeCache: AiMergeCacheEntry[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isProvider(value: unknown): value is Provider {
  return typeof value === 'string' && PROVIDERS.includes(value as Provider)
}

const SETTING_KEYS = [
  'scale',
  'neutralFamily',
  'mergeDeltaE',
  'semantic',
  'hidePrimitives',
  'rebindLayers',
  'createStyles',
  'themeMode',
  'customRules',
  'baseUrl',
  'temp',
  'devMode',
  'locale',
  'lastColors',
  'lastType',
] as const

const POLICY_RULES: readonly PolicyRuleCode[] = [
  'color-budget',
  'semantic-budget',
  'text-style-budget',
  'color-family-budget',
  'semantic-vocabulary',
]

function sanitizePolicy(value: unknown): TokenPolicy | undefined {
  if (!isRecord(value) || value.version !== 1) return undefined
  const numericKeys = ['maxColorPrimitives', 'maxSemanticRoles', 'maxTextStyles', 'maxColorStepsPerFamily'] as const
  if (numericKeys.some((key) => typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 1)) return undefined
  if (typeof value.enforceSemanticVocabulary !== 'boolean' || !Array.isArray(value.semanticPrefixes) || !Array.isArray(value.exceptions)) {
    return undefined
  }
  const semanticPrefixes = value.semanticPrefixes.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  const exceptions: PolicyException[] = []
  for (const item of value.exceptions) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      typeof item.rule !== 'string' ||
      !POLICY_RULES.includes(item.rule as PolicyRuleCode) ||
      typeof item.target !== 'string' ||
      typeof item.reason !== 'string' ||
      item.reason.trim().length === 0
    ) {
      continue
    }
    exceptions.push({
      id: item.id,
      rule: item.rule as PolicyRuleCode,
      target: item.target,
      reason: item.reason.trim(),
    })
  }
  return {
    version: 1,
    maxColorPrimitives: Math.round(value.maxColorPrimitives as number),
    maxSemanticRoles: Math.round(value.maxSemanticRoles as number),
    maxTextStyles: Math.round(value.maxTextStyles as number),
    maxColorStepsPerFamily: Math.round(value.maxColorStepsPerFamily as number),
    enforceSemanticVocabulary: value.enforceSemanticVocabulary,
    semanticPrefixes: [...new Set(semanticPrefixes.map((item) => item.trim().toLowerCase()))],
    exceptions,
  }
}

function sanitizeDeviationResolutions(value: unknown): DeviationResolution[] {
  if (!Array.isArray(value)) return []
  const resolutions: DeviationResolution[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.fingerprint !== 'string' || item.action !== 'dismissed') {
      continue
    }
    resolutions.push({ id: item.id, fingerprint: item.fingerprint, action: 'dismissed' })
  }
  return resolutions.slice(-250)
}

function sanitizeAiReviewCache(value: unknown): AiReviewCacheEntry[] {
  if (!Array.isArray(value)) return []
  const entries: AiReviewCacheEntry[] = []
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.itemId !== 'string' ||
      typeof item.itemFingerprint !== 'string' ||
      typeof item.policyFingerprint !== 'string' ||
      (item.action !== 'keep' && item.action !== 'assign') ||
      (item.target !== undefined && typeof item.target !== 'string') ||
      typeof item.confidence !== 'number' ||
      !Number.isFinite(item.confidence) ||
      typeof item.reasonCode !== 'string'
    ) {
      continue
    }
    entries.push({
      itemId: item.itemId,
      itemFingerprint: item.itemFingerprint,
      policyFingerprint: item.policyFingerprint,
      action: item.action,
      ...(typeof item.target === 'string' ? { target: item.target } : {}),
      confidence: Math.min(1, Math.max(0, item.confidence)),
      reasonCode: item.reasonCode,
    })
  }
  return entries.slice(-250)
}

function sanitizeAiMergeCache(value: unknown): AiMergeCacheEntry[] {
  if (!Array.isArray(value)) return []
  const entries: AiMergeCacheEntry[] = []
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.itemId !== 'string' ||
      typeof item.itemFingerprint !== 'string' ||
      typeof item.apply !== 'boolean' ||
      typeof item.confidence !== 'number' ||
      !Number.isFinite(item.confidence) ||
      typeof item.reasonCode !== 'string'
    ) {
      continue
    }
    entries.push({
      itemId: item.itemId,
      itemFingerprint: item.itemFingerprint,
      apply: item.apply,
      confidence: Math.min(1, Math.max(0, item.confidence)),
      reasonCode: item.reasonCode,
    })
  }
  return entries.slice(-250)
}

/**
 * Selects only canonical non-secret settings and migrates the legacy active
 * `model` field. Legacy credential and relay fields are never returned.
 */
export function sanitizePersistedSettings(value: unknown): Partial<PluginSettings> | null {
  if (!isRecord(value)) return null
  const clean: Partial<PluginSettings> = {}
  for (const key of SETTING_KEYS) {
    if (value[key] !== undefined) Object.assign(clean, { [key]: value[key] })
  }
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
  const policy = sanitizePolicy(value.policy)
  if (policy) clean.policy = policy
  clean.deviationResolutions = sanitizeDeviationResolutions(value.deviationResolutions)
  clean.aiReviewCache = sanitizeAiReviewCache(value.aiReviewCache)
  clean.aiMergeCache = sanitizeAiMergeCache(value.aiMergeCache)
  return clean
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
// Local snapshots and deterministic change log
// ---------------------------------------------------------------------------

export type SnapshotDomain =
  | 'colorPrimitive'
  | 'semanticColor'
  | 'fontFamily'
  | 'fontWeight'
  | 'fontSize'
  | 'lineHeight'
  | 'letterSpacing'
  | 'textToken'

export interface DesignSystemSnapshot {
  schemaVersion: 1
  id: string
  createdAt: string
  system: DesignSystem
  inventoryState?: SnapshotInventoryState
}

export interface SnapshotInventoryState {
  fingerprint: string
  colorFingerprints: string[]
  textFingerprints: string[]
  colorCount: number
  textCount: number
  policyExceptionCount: number
}

export type SnapshotWarningCode = 'corrupt-root' | 'skipped-entries'
export type SnapshotStorageErrorCode = 'read-failed' | 'save-failed' | 'delete-failed'
export type SnapshotOperation = 'load' | 'save' | 'delete'

export interface SnapshotHistory {
  /** Newest first for direct rendering and previous-version lookup. */
  snapshots: DesignSystemSnapshot[]
  skipped: number
  warning?: SnapshotWarningCode
}

export interface SnapshotChangeRef {
  domain: SnapshotDomain
  name: string
}

export interface SnapshotRenameChange {
  domain: 'colorPrimitive' | 'textToken'
  beforeName: string
  afterName: string
}

export interface SnapshotValueChange {
  domain: Exclude<SnapshotDomain, 'semanticColor'>
  beforeName: string
  afterName: string
  before: string
  after: string
}

export interface SnapshotAliasChange {
  domain: 'semanticColor'
  name: string
  lightBefore: string
  lightAfter: string
  darkBefore: string
  darkAfter: string
}

export interface SnapshotDiff {
  added: SnapshotChangeRef[]
  removed: SnapshotChangeRef[]
  renamed: SnapshotRenameChange[]
  valueChanged: SnapshotValueChange[]
  aliasChanged: SnapshotAliasChange[]
}

export interface ContinuousManagerReport {
  baseline: 'snapshot' | 'legacy-snapshot' | 'none'
  unchanged: boolean
  currentFingerprint: string
  newColorFingerprints: string[]
  newTextFingerprints: string[]
  tokenTrend: {
    colorPrimitives: number
    semanticRoles: number
    textStyles: number
    policyExceptions: number
  }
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

export type ReconciliationAction = 'reuse' | 'reuse-user-owned' | 'create' | 'rename-create' | 'deprecate'
export type ReconciliationDomain = 'primitive' | 'semantic' | 'text'

export interface ReconciliationItem {
  id: string
  domain: ReconciliationDomain
  proposedName: string
  existingName?: string
  action: ReconciliationAction
  reason: string
}

export interface ReconciliationReport {
  items: ReconciliationItem[]
  counts: Record<ReconciliationAction, number>
  conflicts: number
}

export interface LegacyTypographyCleanupCandidate {
  id: string
  name: string
  collection: string
}

export interface LegacyTypographyCleanupPreview {
  candidates: LegacyTypographyCleanupCandidate[]
}

export interface LegacyTypographyCleanupResult {
  removed: number
  skipped: number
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

export interface HealthRatio {
  covered: number
  total: number
  pct: number | null
}

export interface NamingConsistencyMetric {
  valid: number
  total: number
  pct: number | null
}

export interface HealthDriftMetrics {
  unaliasedPrimitives: number
  orphanSemanticRoles: number
  unusedFontFamilies: number
  unusedFontWeights: number
  unusedFontSizes: number
  unusedLineHeights: number
  unusedLetterSpacings: number
  aliasChains: number
}

export interface HealthMetrics {
  colorCoverage: HealthRatio
  typeCoverage: HealthRatio
  namingConsistency: NamingConsistencyMetric
  contrastFailureCount: number
  drift: HealthDriftMetrics
}

export interface HealthReport {
  metrics: HealthMetrics
  findings: AuditFinding[]
}

export interface PolicyFinding {
  id: string
  rule: PolicyRuleCode
  target: string
  level: 'warn' | 'info'
  message: string
  excepted: boolean
  exceptionReason?: string
}

export interface PolicyMetrics {
  colorPrimitives: { count: number; limit: number }
  semanticRoles: { count: number; limit: number }
  textStyles: { count: number; limit: number }
  largestColorFamily: { family: string | null; count: number; limit: number }
  unsupportedSemanticRoles: number
  activeExceptions: number
}

export interface PolicyReport {
  policyVersion: 1
  fingerprint: string
  metrics: PolicyMetrics
  findings: PolicyFinding[]
}
