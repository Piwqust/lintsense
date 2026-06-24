// Stage 5 - apply. Runs in the sandbox. Builds two color-variable collections
// and literal text styles. Typography axes remain internal analysis data and are
// never published as Figma Variables.

import { deltaE2000, hexAlpha, hexToRgba, nearestColorIndex } from '../core/color'
import type { ApplyOptions, ApplyProgress, ApplyResult, DesignSystem, MergeDocumentImpact, PreviewResult, TextToken } from '../shared/types'

function rgbToHex(c: RGB): string {
  const h = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

// Disambiguate a managed token whose name collides with a USER-owned variable of the
// same name: append a plain numeric suffix (text/inner -> text/inner-2). The managed
// marker lives in the description (markDesc/isOurs), never in the visible name, so a
// token name never carries the plugin/project name.
export function uniqueManagedName(base: string, taken: Set<string>): string {
  let n = 2
  let candidate = `${base}-${n}`
  while (taken.has(candidate)) candidate = `${base}-${++n}`
  taken.add(candidate)
  return candidate
}

function rgbaHex(value: VariableValue | undefined): string | null {
  if (!value || typeof value !== 'object' || !('r' in value) || !('g' in value) || !('b' in value)) return null
  const color = value as RGBA
  const base = rgbToHex(color)
  if (!('a' in color) || color.a >= 0.999) return base
  return `${base}${Math.round(color.a * 255)
    .toString(16)
    .padStart(2, '0')}`
}

/** RGBA for a primitive's stored 8-digit hex, with the alpha snapped to whole
 *  percent. Color identity buckets, the `-a{pct}` name suffix, the cluster keys,
 *  and the prompt's opacityPct all already use whole-percent opacity — but the
 *  8-bit alpha byte does NOT: 0xA3 is 63.92%, not the 64% the name says. Writing
 *  the raw byte makes Figma render (and then truncate) a long fraction like
 *  "63.92156… %". Snapping the written value to pct/100 makes it match the name
 *  and display cleanly; the shift is sub-1%, imperceptible in design. */
export function primitiveRgba(hex: string): RGBA {
  const { r, g, b, a } = hexToRgba(hex)
  return { r, g, b, a: Math.round(a * 100) / 100 }
}

/** Resolve a collection's variable ids to a name->Variable map (async API). */
async function variablesByName(ids: readonly string[]): Promise<Map<string, Variable>> {
  const vars = await Promise.all(ids.map((id) => figma.variables.getVariableByIdAsync(id)))
  const map = new Map<string, Variable>()
  for (const v of vars) if (v) map.set(v.name, v)
  return map
}

// Stamped into the description of every style LintSense creates, so a later run
// reuses ITS OWN styles and never overwrites a user's same-named paint/text style.
const STYLE_MARK = 'LintSense'
const isOurs = (s: { description?: string } | null | undefined) => !!s && (s.description ?? '').includes(STYLE_MARK)
const canonicalMark = (name: string) => `Canonical: ${name}`
const markDesc = (pages?: string[], canonical?: string) =>
  [STYLE_MARK, canonical ? canonicalMark(canonical) : '', pages && pages.length ? `Used on: ${pages.join(', ')}` : '']
    .filter(Boolean)
    .join(' · ')
const hasCanonical = (item: { description?: string }, name: string) => (item.description ?? '').includes(canonicalMark(name))

const normStyle = (s: string) => s.toLowerCase().replace(/\s+/g, '')

/** family -> (normalized style -> actual installed style), so we can map a
 *  requested style onto whatever variant the user has (e.g. "Semibold" → the
 *  installed "Semi Bold"). */
async function buildFontIndex(): Promise<Map<string, Map<string, string>>> {
  const idx = new Map<string, Map<string, string>>()
  for (const f of await figma.listAvailableFontsAsync()) {
    const fam = f.fontName.family
    let m = idx.get(fam)
    if (!m) {
      m = new Map()
      idx.set(fam, m)
    }
    m.set(normStyle(f.fontName.style), f.fontName.style)
  }
  return idx
}

/** Installed FontName matching the requested family/style, ignoring case and
 *  spaces ("Semibold" → the installed "Semi Bold"). null when the exact weight
 *  isn't installed — we skip rather than silently substitute a different weight. */
function resolveFont(family: string, style: string, idx: Map<string, Map<string, string>>): FontName | null {
  const actual = idx.get(family)?.get(normStyle(style))
  return actual ? { family, style: actual } : null
}

export async function applySystem(
  system: DesignSystem,
  options?: ApplyOptions,
  onProgress?: (progress: ApplyProgress) => void,
): Promise<ApplyResult> {
  const hidePrimitives = options?.hidePrimitives ?? true
  const createStyles = options?.createStyles ?? false
  const result: ApplyResult = {
    collections: 0,
    variables: 0,
    paintStyles: 0,
    textStyles: 0,
    modes: 1,
    boundColors: 0,
    boundText: 0,
    boundStyles: 0,
    skippedRemoteStyles: 0,
    reusedManaged: 0,
    reusedUserOwned: 0,
    renamedConflicts: 0,
    deprecatedManaged: 0,
    errors: [],
  }

  const existingCollections = await figma.variables.getLocalVariableCollectionsAsync()
  let primitives = existingCollections.find((c) => c.name === 'Primitives')
  if (!primitives) {
    primitives = figma.variables.createVariableCollection('Primitives')
    result.collections++
  }
  let semantic = existingCollections.find((c) => c.name === 'Semantic')
  if (!semantic) {
    semantic = figma.variables.createVariableCollection('Semantic')
    result.collections++
  }

  // defaultModeId is always present on a collection (modes[0] could in theory be
  // empty if the API ever changed); this is the documented, safe accessor.
  const pMode = primitives.defaultModeId

  // Set up modes on the Semantic collection. Light = the (renamed) default mode;
  // Dark = a second mode when the system asks for it. addMode throws "Limited to
  // N modes only" on plans that cap modes (Starter = 1) — degrade to Light only
  // with a clear message rather than failing the whole apply.
  const lightModeId = semantic.defaultModeId
  let darkModeId: string | null = null
  if ((system.modes?.length ?? 1) > 1) {
    const [lightName, darkName] = system.modes!
    try {
      semantic.renameMode(lightModeId, lightName)
      const existingSecond = semantic.modes.find((m) => m.modeId !== lightModeId)
      if (existingSecond) {
        darkModeId = existingSecond.modeId
        semantic.renameMode(darkModeId, darkName)
      } else {
        darkModeId = semantic.addMode(darkName)
      }
      result.modes = 2
    } catch (err) {
      result.errors.push(`Dark mode needs a paid Figma plan — applied ${lightName} only (${errMsg(err)}).`)
      darkModeId = null
      result.modes = 1
    }
  }

  // Modes on the collection we don't explicitly write below — most commonly a Dark
  // mode left over from a prior Light+Dark apply that is now being re-applied as
  // single-mode. Mirror the Light value into each, so a stale mode never lingers
  // with old colors and a freshly-created variable doesn't default to transparent
  // there.
  const extraModeIds = semantic.modes.map((m) => m.modeId).filter((id) => id !== lightModeId && id !== darkModeId)

  const primVarsByName = await variablesByName(primitives.variableIds)
  const semVarsByName = await variablesByName(semantic.variableIds)
  const primitiveNames = new Set(primVarsByName.keys())
  const semanticNames = new Set(semVarsByName.keys())

  // Hoisted once — both paint and text styles are looked up by name below.
  const paintStylesByName = new Map((await figma.getLocalPaintStylesAsync()).map((s) => [s.name, s]))
  const existingTextStyles = await figma.getLocalTextStylesAsync()
  const paintStyleNames = new Set(paintStylesByName.keys())
  const textStyleNames = new Set(existingTextStyles.map((style) => style.name))
  const tokenTotal = Math.max(1, system.colorPrimitives.length + system.semanticColors.length + system.textTokens.length)
  let tokenDone = 0
  const reportToken = () => onProgress?.({ phase: 'tokens', done: ++tokenDone, total: tokenTotal })

  // --- color primitives (hidden) ---
  const colorVars = new Map<string, Variable>()
  for (const prim of system.colorPrimitives) {
    try {
      let v =
        [...primVarsByName.values()].find(
          (candidate) => isOurs(candidate) && (candidate.name === prim.name || hasCanonical(candidate, prim.name)),
        ) ?? primVarsByName.get(prim.name)
      let created = false
      if (v && !isOurs(v)) {
        if (rgbaHex(v.valuesByMode[pMode])?.toLowerCase() === prim.value.toLowerCase()) {
          colorVars.set(prim.name, v)
          result.reusedUserOwned++
          reportToken()
          continue
        }
        v = figma.variables.createVariable(uniqueManagedName(prim.name, primitiveNames), primitives, 'COLOR')
        result.variables++
        result.renamedConflicts++
        created = true
      }
      if (!v) {
        v = figma.variables.createVariable(prim.name, primitives, 'COLOR')
        primitiveNames.add(prim.name)
        result.variables++
        created = true
      }
      if (!created) {
        result.reusedManaged++
      }
      v.setValueForMode(pMode, primitiveRgba(prim.value))
      v.hiddenFromPublishing = hidePrimitives
      v.description = markDesc(prim.pages, prim.name)
      colorVars.set(prim.name, v)
    } catch (err) {
      result.errors.push(`color ${prim.name}: ${errMsg(err)}`)
    }
    reportToken()
  }

  // --- semantic color aliases + paint styles ---
  // primitive name -> its semantic variable, so layer rebinding can target the
  // published semantic token instead of the hidden primitive (first alias wins).
  const semByPrimitive = new Map<string, Variable>()
  for (const sem of system.semanticColors) {
    const target = colorVars.get(sem.alias)
    if (!target) {
      result.errors.push(`semantic ${sem.name}: unknown primitive "${sem.alias}"`)
      reportToken()
      continue
    }
    try {
      let alias =
        [...semVarsByName.values()].find(
          (candidate) => isOurs(candidate) && (candidate.name === sem.name || hasCanonical(candidate, sem.name)),
        ) ?? semVarsByName.get(sem.name)
      let created = false
      if (alias && !isOurs(alias)) {
        alias = figma.variables.createVariable(uniqueManagedName(sem.name, semanticNames), semantic, 'COLOR')
        result.variables++
        result.renamedConflicts++
        created = true
      }
      if (!alias) {
        alias = figma.variables.createVariable(sem.name, semantic, 'COLOR')
        semanticNames.add(sem.name)
        result.variables++
        created = true
      }
      if (!created) {
        result.reusedManaged++
      }
      alias.setValueForMode(lightModeId, figma.variables.createVariableAlias(target))
      if (darkModeId) {
        // Dark value: the role's darkAlias primitive (falls back to its light one).
        const darkTarget = colorVars.get(sem.darkAlias ?? sem.alias) ?? target
        alias.setValueForMode(darkModeId, figma.variables.createVariableAlias(darkTarget))
      }
      // Keep any unmanaged/leftover modes consistent with Light (never stale).
      for (const mid of extraModeIds) alias.setValueForMode(mid, figma.variables.createVariableAlias(target))
      alias.description = markDesc(undefined, sem.name)
      if (!semByPrimitive.has(sem.alias)) semByPrimitive.set(sem.alias, alias)

      // Minimize color-style creation: variables are applied directly, so a
      // paint style per token is mostly legacy clutter. Only create one when
      // the user opts in; update an existing style we created before, but never
      // a same-named style the USER made (that would detach it from its color).
      let style =
        [...paintStylesByName.values()].find(
          (candidate) => isOurs(candidate) && (candidate.name === sem.name || hasCanonical(candidate, sem.name)),
        ) ?? paintStylesByName.get(sem.name)
      if (style && !isOurs(style)) style = undefined
      if (!style && createStyles) {
        style = figma.createPaintStyle()
        style.name = paintStyleNames.has(sem.name) ? uniqueManagedName(sem.name, paintStyleNames) : sem.name
        paintStyleNames.add(style.name)
        style.description = markDesc(undefined, sem.name)
        paintStylesByName.set(sem.name, style)
        result.paintStyles++
      }
      if (style) {
        style.paints = [figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', alias)]
      }
    } catch (err) {
      result.errors.push(`semantic ${sem.name}: ${errMsg(err)}`)
    }
    reportToken()
  }

  // --- text styles (literal values only) ---
  // Resolve each token's font to a style the user actually has installed, so a
  // normalized weight ("Semibold" vs the real "Semi Bold") doesn't fail to load.
  const fontIndex = await buildFontIndex()
  const tokenStyles: { token: TextToken; styleId: string }[] = []
  for (const token of system.textTokens) {
    try {
      const fontName = resolveFont(token.fontFamily, token.fontStyle, fontIndex)
      if (!fontName) {
        result.errors.push(`text ${token.name}: font "${token.fontFamily} ${token.fontStyle}" is not available`)
        reportToken()
        continue
      }
      await figma.loadFontAsync(fontName)
      // Reuse only a text style WE created before; never repurpose a user's
      // same-named style (designers commonly already have a "body/md").
      let style = existingTextStyles.find(
        (candidate) => isOurs(candidate) && (candidate.name === token.name || hasCanonical(candidate, token.name)),
      )
      const sameNamedUserStyle = existingTextStyles.find(
        (candidate) => candidate.name === token.name && !candidate.remote && !isOurs(candidate),
      )
      if (!style && sameNamedUserStyle && textStyleMatches(sameNamedUserStyle, token, fontName)) {
        tokenStyles.push({ token, styleId: sameNamedUserStyle.id })
        result.reusedUserOwned++
        reportToken()
        continue
      }
      if (!style) {
        style = figma.createTextStyle()
        style.name = textStyleNames.has(token.name) ? uniqueManagedName(token.name, textStyleNames) : token.name
        textStyleNames.add(style.name)
        result.textStyles++
        if (style.name !== token.name) result.renamedConflicts++
      } else {
        result.reusedManaged++
      }
      style.fontName = fontName
      style.fontSize = token.fontSize
      style.lineHeight = token.lineHeight
      style.letterSpacing = token.letterSpacing
      if (token.textCase) style.textCase = token.textCase as TextCase
      if (token.textDecoration) style.textDecoration = token.textDecoration as TextDecoration
      style.description = markDesc(token.pages, token.name)

      tokenStyles.push({ token, styleId: style.id })
    } catch (err) {
      result.errors.push(`text ${token.name}: ${errMsg(err)}`)
    }
    reportToken()
  }

  const desiredPrimitives = new Set(system.colorPrimitives.map((item) => item.name))
  const desiredSemantics = new Set(system.semanticColors.map((item) => item.name))
  const desiredText = new Set(system.textTokens.map((item) => item.name))
  for (const variable of primVarsByName.values()) {
    const desired = desiredPrimitives.has(variable.name) || [...desiredPrimitives].some((name) => hasCanonical(variable, name))
    if (isOurs(variable) && !desired && !variable.description.includes('Deprecated')) {
      variable.description = `${STYLE_MARK} · Deprecated`
      result.deprecatedManaged++
    }
  }
  for (const variable of semVarsByName.values()) {
    const desired = desiredSemantics.has(variable.name) || [...desiredSemantics].some((name) => hasCanonical(variable, name))
    if (isOurs(variable) && !desired && !variable.description.includes('Deprecated')) {
      variable.description = `${STYLE_MARK} · Deprecated`
      result.deprecatedManaged++
    }
  }
  for (const style of existingTextStyles) {
    const desired = desiredText.has(style.name) || [...desiredText].some((name) => hasCanonical(style, name))
    if (isOurs(style) && !desired && !style.description.includes('Deprecated')) {
      style.description = `${STYLE_MARK} · Deprecated`
      result.deprecatedManaged++
    }
  }

  // --- rebind existing page layers to the new tokens ---
  // Rebinding walks arbitrary user nodes across (optionally) every page — the most
  // failure-prone step. Keep it from throwing past here: the collections/variables/
  // styles above are already created, so a rebind failure must be reported in
  // `result`, not discard the whole ApplyResult the UI shows on Done.
  if (options?.rebindLayers ?? true) {
    try {
      await rebindLayers(
        system,
        colorVars,
        semByPrimitive,
        tokenStyles,
        options?.mergeDeltaE ?? 2,
        !!options?.rebindAllPages,
        result,
        onProgress,
      )
    } catch (err) {
      result.errors.push(`Layer rebinding stopped early: ${errMsg(err)}. Tokens were still created.`)
    }
  }

  return result
}

function textStyleMatches(style: TextStyle, token: TextToken, fontName: FontName): boolean {
  return (
    style.fontName.family === fontName.family &&
    style.fontName.style === fontName.style &&
    style.fontSize === token.fontSize &&
    JSON.stringify(style.lineHeight) === JSON.stringify(token.lineHeight) &&
    JSON.stringify(style.letterSpacing) === JSON.stringify(token.letterSpacing) &&
    String(style.textCase) === (token.textCase ?? 'ORIGINAL') &&
    String(style.textDecoration) === (token.textDecoration ?? 'NONE')
  )
}

export interface DocumentBindingSamples {
  paints: { hex: string; alpha: number }[]
  styles: { id: string; paints: { hex: string; alpha: number }[] }[]
  text: { fontFamily: string; fontStyle: string; fontSize: number }[]
}

type FontAvailable = (family: string, style: string) => boolean

function colorBindingTargets(system: DesignSystem): { hex: string; alpha: number; target: string }[] {
  const semanticByPrimitive = new Map<string, string>()
  for (const role of system.semanticColors) {
    if (!semanticByPrimitive.has(role.alias)) semanticByPrimitive.set(role.alias, role.name)
  }
  return system.colorPrimitives.map((primitive) => ({
    hex: primitive.value,
    alpha: hexAlpha(primitive.value),
    target: semanticByPrimitive.get(primitive.name) ?? primitive.name,
  }))
}

function colorBindingTarget(
  targets: { hex: string; alpha: number; target: string }[],
  sample: { hex: string; alpha: number },
  threshold: number,
): string | null {
  const index = nearestColorIndex(targets, sample.hex, sample.alpha, threshold)
  return index === -1 ? null : targets[index].target
}

function availableTextTokens(system: DesignSystem, fontAvailable: FontAvailable): TextToken[] {
  return system.textTokens.filter((token) => fontAvailable(token.fontFamily, token.fontStyle))
}

function textBindingTarget(tokens: TextToken[], sample: { fontFamily: string; fontStyle: string; fontSize: number }): string | null {
  const sameFamily = tokens.filter((token) => token.fontFamily === sample.fontFamily)
  if (!sameFamily.length) return null
  const exact = sameFamily.find(
    (token) => token.fontStyle === sample.fontStyle && Math.round(token.fontSize) === Math.round(sample.fontSize),
  )
  if (exact) return exact.name
  const sameStyle = sameFamily.filter((token) => token.fontStyle === sample.fontStyle)
  const search = sameStyle.length ? sameStyle : sameFamily
  let best = search[0]
  let bestDistance = Math.abs(best.fontSize - sample.fontSize)
  for (const token of search.slice(1)) {
    const distance = Math.abs(token.fontSize - sample.fontSize)
    if (distance < bestDistance) {
      best = token
      bestDistance = distance
    }
  }
  return best.name
}

/**
 * Pure comparison used by the Figma read-only scan and Node fixtures. Matching
 * targets mirror Apply: first semantic alias for colors, nearest same-family
 * text token, and only font variants that can produce a text style.
 */
export function estimateDocumentBindingImpact(
  before: DesignSystem,
  after: DesignSystem,
  samples: DocumentBindingSamples,
  threshold: number,
  fontAvailable: FontAvailable = () => true,
): MergeDocumentImpact {
  const beforeColors = colorBindingTargets(before)
  const afterColors = colorBindingTargets(after)
  const beforeText = availableTextTokens(before, fontAvailable)
  const afterText = availableTextTokens(after, fontAvailable)
  const beforePaintTargets = samples.paints.map((sample) => colorBindingTarget(beforeColors, sample, threshold))
  const afterPaintTargets = samples.paints.map((sample) => colorBindingTarget(afterColors, sample, threshold))
  const beforeTextTargets = samples.text.map((sample) => textBindingTarget(beforeText, sample))
  const afterTextTargets = samples.text.map((sample) => textBindingTarget(afterText, sample))
  const styleTargets = (targets: { hex: string; alpha: number; target: string }[], style: DocumentBindingSamples['styles'][number]) =>
    style.paints.map((sample) => colorBindingTarget(targets, sample, threshold))
  const beforeStyleTargets = samples.styles.map((style) => styleTargets(beforeColors, style))
  const afterStyleTargets = samples.styles.map((style) => styleTargets(afterColors, style))
  const hasTarget = (targets: (string | null)[]) => targets.some((target) => target !== null)

  return {
    before: {
      rebindColors: beforePaintTargets.filter((target) => target !== null).length,
      rebindText: beforeTextTargets.filter((target) => target !== null).length,
      styles: beforeStyleTargets.filter(hasTarget).length,
    },
    after: {
      rebindColors: afterPaintTargets.filter((target) => target !== null).length,
      rebindText: afterTextTargets.filter((target) => target !== null).length,
      styles: afterStyleTargets.filter(hasTarget).length,
    },
    changed: {
      rebindColors: beforePaintTargets.filter((target, index) => target !== afterPaintTargets[index]).length,
      rebindText: beforeTextTargets.filter((target, index) => target !== afterTextTargets[index]).length,
      styles: beforeStyleTargets.filter((targets, index) => JSON.stringify(targets) !== JSON.stringify(afterStyleTargets[index])).length,
    },
  }
}

async function collectDocumentBindingSamples(allPages: boolean): Promise<DocumentBindingSamples> {
  const samples: DocumentBindingSamples = { paints: [], styles: [], text: [] }
  const styles = new Map<string, { id: string; paints: { hex: string; alpha: number }[] }>()
  const addPaints = (paints: readonly Paint[], styleId: string | null) => {
    if (styleId) {
      if (!styles.has(styleId)) {
        styles.set(styleId, {
          id: styleId,
          paints: paints
            .filter((paint): paint is SolidPaint => paint.type === 'SOLID' && paint.visible !== false && !paint.boundVariables?.color)
            .map((paint) => ({ hex: rgbToHex(paint.color), alpha: paint.opacity ?? 1 })),
        })
      }
      return
    }
    if (paints.some((paint) => !WRITABLE_PAINTS.has(paint.type))) return
    for (const paint of paints) {
      if (paint.type === 'SOLID' && paint.visible !== false && !paint.boundVariables?.color) {
        samples.paints.push({ hex: rgbToHex(paint.color), alpha: paint.opacity ?? 1 })
      }
    }
  }

  const pages = allPages ? figma.root.children : [figma.currentPage]
  if (allPages) await Promise.all(pages.map((page) => page.loadAsync()))
  for (const page of pages) {
    for (const node of page.findAll(() => true)) {
      try {
        if ('fills' in node && Array.isArray((node as GeometryMixin).fills)) {
          addPaints((node as GeometryMixin).fills as readonly Paint[], styleIdOf((node as GeometryMixin).fillStyleId))
        }
        if ('strokes' in node && Array.isArray((node as GeometryMixin).strokes)) {
          addPaints((node as GeometryMixin).strokes as readonly Paint[], styleIdOf((node as GeometryMixin).strokeStyleId))
        }
        if (node.type === 'TEXT') {
          for (const segment of node.getStyledTextSegments(['fontName', 'fontSize'])) {
            samples.text.push({
              fontFamily: segment.fontName.family,
              fontStyle: segment.fontName.style,
              fontSize: segment.fontSize,
            })
          }
        }
      } catch {
        // One unreadable node must not blank the estimate.
      }
    }
  }

  const localStyles = await Promise.all(
    [...styles.values()].map(async (sample) => {
      try {
        const style = await figma.getStyleByIdAsync(sample.id)
        return style?.type === 'PAINT' && !style.remote ? sample : null
      } catch {
        return null
      }
    }),
  )
  samples.styles = localStyles.filter((style): style is DocumentBindingSamples['styles'][number] => style !== null)
  return samples
}

function fontAvailability(index: Map<string, Map<string, string>>): FontAvailable {
  return (family, style) => index.get(family)?.has(normStyle(style)) ?? false
}

/** Read-only dry run for the Apply preview. */
export async function previewLayers(system: DesignSystem, options?: ApplyOptions): Promise<PreviewResult> {
  if (!(options?.rebindLayers ?? true)) return { rebindColors: 0, rebindText: 0, styles: 0 }
  const samples = await collectDocumentBindingSamples(!!options?.rebindAllPages)
  const fonts = fontAvailability(await buildFontIndex())
  const threshold = Math.max(options?.mergeDeltaE ?? 2, 1) + 0.5
  return estimateDocumentBindingImpact(system, system, samples, threshold, fonts).before
}

/** Per-suggestion before/after estimate. This path reads layers, styles, pages,
 *  and installed fonts only; all document writes remain inside applySystem. */
export async function previewMergeImpact(before: DesignSystem, after: DesignSystem, options?: ApplyOptions): Promise<MergeDocumentImpact> {
  if (!(options?.rebindLayers ?? true)) {
    const empty = { rebindColors: 0, rebindText: 0, styles: 0 }
    return { before: empty, after: { ...empty }, changed: { ...empty } }
  }
  const samples = await collectDocumentBindingSamples(!!options?.rebindAllPages)
  const fonts = fontAvailability(await buildFontIndex())
  const threshold = Math.max(options?.mergeDeltaE ?? 2, 1) + 0.5
  return estimateDocumentBindingImpact(before, after, samples, threshold, fonts)
}

// --- layer rebinding --------------------------------------------------------

interface PrimEntry {
  v: Variable // the variable to bind (semantic when available, else primitive)
  hex: string
  alpha: number // the token's opacity (0..1), so we don't bind a 60% token to a 100% fill
}

export interface BindChoice {
  index: number // index into the candidate list to bind to
  opacity: number // the opacity to write on the paint after binding
}

/** Decide how to bind a solid paint to a color token, appearance-preserving:
 *  (1) prefer the token matching BOTH hue and the layer's alpha — it carries the
 *  transparency, so the layer's opacity is neutralized to 1; (2) failing that (the
 *  layer sits at an opacity off the consolidated scale, e.g. 30.2%), fall back to
 *  the OPAQUE token of the same hue and KEEP the layer's own opacity, rounded to a
 *  whole percent so it never shows a 30.2% decimal again. This is what gives every
 *  solid a token even when its exact opacity has no token. Returns the chosen index
 *  and the opacity to write, or null when no hue is close enough. Pure. */
export function chooseBind(
  prims: readonly { hex: string; alpha: number }[],
  hex: string,
  opacity: number,
  threshold: number,
): BindChoice | null {
  const exact = nearestColorIndex(prims, hex, opacity, threshold)
  if (exact !== -1) return { index: exact, opacity: prims[exact].alpha < 1 ? 1 : opacity }
  let best = -1
  let bestD = Infinity
  for (let i = 0; i < prims.length; i++) {
    if (prims[i].alpha < 0.999) continue // opaque tokens only on the fallback
    const d = deltaE2000(hex, prims[i].hex)
    if (d <= threshold && d < bestD) {
      bestD = d
      best = i
    }
  }
  if (best === -1) return null
  return { index: best, opacity: Math.round(opacity * 100) / 100 }
}

/** Bind a paint's solid color to the nearest color variable, returning the
 *  (possibly new) paint and 1 if a color was newly bound. Gradient layers can't
 *  be rebound — figma.variables.setBoundVariableForPaint accepts SolidPaint only
 *  and ColorStop.boundVariables is read-only — so they're left as-is even though
 *  their stop colors ARE now captured as tokens (see extract.collectGradient).
 *  Colors already bound to a variable are left as-is. */
function bindPaint(paint: Paint, prims: PrimEntry[], threshold: number): { paint: Paint; count: number } {
  if (paint.type === 'SOLID' && paint.visible !== false && !paint.boundVariables?.color) {
    const choice = chooseBind(prims, rgbToHex(paint.color), paint.opacity ?? 1, threshold)
    if (choice) {
      const bound = figma.variables.setBoundVariableForPaint(paint, 'color', prims[choice.index].v)
      // Neutralize the layer opacity when a transparent token carries the alpha;
      // for the opaque fallback, write the rounded layer opacity (kills decimals).
      const fixed = bound.type === 'SOLID' && bound.opacity !== choice.opacity ? { ...bound, opacity: choice.opacity } : bound
      return { paint: fixed, count: 1 }
    }
  }
  return { paint, count: 0 }
}

// Paint types Figma accepts when writing a fills/strokes array. A node carrying
// any other type (e.g. the newer PATTERN paint) can't have its array reassigned —
// the write re-validates every entry and rejects the unknown one — so we skip it.
const WRITABLE_PAINTS = new Set<string>([
  'SOLID',
  'GRADIENT_LINEAR',
  'GRADIENT_RADIAL',
  'GRADIENT_ANGULAR',
  'GRADIENT_DIAMOND',
  'IMAGE',
  'VIDEO',
])

function rebindPaints(paints: readonly Paint[], prims: PrimEntry[], threshold: number): { paints: Paint[]; count: number } | null {
  if (paints.some((p) => !WRITABLE_PAINTS.has(p.type))) return null
  let count = 0
  const out = paints.map((p) => {
    const r = bindPaint(p, prims, threshold)
    count += r.count
    return r.paint
  })
  return count > 0 ? { paints: out, count } : null
}

/** Pick the closest text style of the SAME family (never changes a font). */
function pickTextStyle(entries: { token: TextToken; styleId: string }[], family: string, style: string, size: number): string | undefined {
  const sameFamily = entries.filter((e) => e.token.fontFamily === family)
  if (!sameFamily.length) return undefined
  const exact = sameFamily.find((e) => e.token.fontStyle === style && Math.round(e.token.fontSize) === Math.round(size))
  if (exact) return exact.styleId
  const pool = sameFamily.filter((e) => e.token.fontStyle === style)
  const search = pool.length ? pool : sameFamily
  let best = search[0]
  let bestD = Infinity
  for (const e of search) {
    const d = Math.abs(e.token.fontSize - size)
    if (d < bestD) {
      bestD = d
      best = e
    }
  }
  return best.styleId
}

async function rebindLayers(
  system: DesignSystem,
  colorVars: Map<string, Variable>,
  semByPrimitive: Map<string, Variable>,
  tokenStyles: { token: TextToken; styleId: string }[],
  mergeDeltaE: number,
  allPages: boolean,
  result: ApplyResult,
  onProgress?: (progress: ApplyProgress) => void,
): Promise<void> {
  // Bind layers to the SEMANTIC variable when the primitive has one (the
  // published, user-facing token), else the primitive. alpha is parsed from the
  // 8-digit value so an opacity token isn't matched to a fully-opaque fill.
  const prims: PrimEntry[] = system.colorPrimitives
    .map((p) => ({
      v: semByPrimitive.get(p.name) ?? colorVars.get(p.name),
      hex: p.value,
      alpha: hexAlpha(p.value),
    }))
    .filter((e): e is PrimEntry => !!e.v)
  const threshold = Math.max(mergeDeltaE, 1) + 0.5
  const hasText = tokenStyles.length > 0

  // Styles found applied to layers — we bind the STYLE to a variable (once)
  // rather than overwriting the node's fills, which would detach the style.
  const styleIds = new Set<string>()

  const pages = allPages ? figma.root.children : [figma.currentPage]
  if (allPages) await Promise.all(pages.map((p) => p.loadAsync()))
  const pageNodes = pages.map((page) => ({ page, nodes: page.findAll(() => true) }))
  const totalNodes = Math.max(
    1,
    pageNodes.reduce((sum, entry) => sum + entry.nodes.length, 0),
  )
  let doneNodes = 0
  for (const page of pages) {
    const nodes = pageNodes.find((entry) => entry.page === page)?.nodes ?? []
    await rebindPage(nodes, prims, tokenStyles, threshold, hasText, styleIds, result, () => {
      doneNodes++
      if (doneNodes % 100 === 0 || doneNodes === totalNodes) onProgress?.({ phase: 'rebind', done: doneNodes, total: totalNodes })
    })
  }
  await bindStylesToVariables(styleIds, prims, threshold, result)
}

/** A node uses a paint style when its *StyleId is a non-empty string (not the
 *  figma.mixed symbol). Such a node must keep its style — we never touch its
 *  fills, or the style detaches. */
function styleIdOf(value: string | typeof figma.mixed): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

async function rebindPage(
  nodes: SceneNode[],
  prims: PrimEntry[],
  tokenStyles: { token: TextToken; styleId: string }[],
  threshold: number,
  hasText: boolean,
  styleIds: Set<string>,
  result: ApplyResult,
  onNode?: () => void,
): Promise<void> {
  // Single page walk handles colors (fills + strokes) and text per node.
  let processed = 0
  for (const node of nodes) {
    if ('fills' in node && Array.isArray(node.fills)) {
      const sid = styleIdOf((node as GeometryMixin).fillStyleId)
      if (sid) {
        styleIds.add(sid) // keep the style; bind the style itself below
      } else {
        const r = rebindPaints(node.fills, prims, threshold)
        if (r) {
          try {
            ;(node as GeometryMixin).fills = r.paints
            result.boundColors += r.count
          } catch (err) {
            result.errors.push(`rebind fill "${node.name}": ${errMsg(err)}`)
          }
        }
      }
    }
    if ('strokes' in node && Array.isArray(node.strokes)) {
      const sid = styleIdOf((node as GeometryMixin).strokeStyleId)
      if (sid) {
        styleIds.add(sid)
      } else {
        const r = rebindPaints(node.strokes, prims, threshold)
        if (r) {
          try {
            ;(node as GeometryMixin).strokes = r.paints
            result.boundColors += r.count
          } catch (err) {
            result.errors.push(`rebind stroke "${node.name}": ${errMsg(err)}`)
          }
        }
      }
    }

    // text: per styled segment, same-family match only (never changes a font)
    if (hasText && node.type === 'TEXT') {
      try {
        const segments = node.getStyledTextSegments(['fontName', 'fontSize'])
        // Load each distinct font once (Figma warns against repeat loads in a loop).
        const fonts = new Map(segments.map((s) => [`${s.fontName.family}\u0000${s.fontName.style}`, s.fontName]))
        await Promise.all([...fonts.values()].map((f) => figma.loadFontAsync(f)))
        for (const seg of segments) {
          const styleId = pickTextStyle(tokenStyles, seg.fontName.family, seg.fontName.style, seg.fontSize)
          if (!styleId) continue
          await node.setRangeTextStyleIdAsync(seg.start, seg.end, styleId)
          result.boundText++
        }
      } catch (err) {
        result.errors.push(`rebind text "${node.name}": ${errMsg(err)}`)
      }
    }
    processed++
    onNode?.()
    if (processed % 400 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

/** Bind each solid paint of the given styles to its nearest color variable, so
 *  layers that use these styles keep them — and the style now resolves through a
 *  variable (also reusing existing styles instead of creating new ones). */
async function bindStylesToVariables(styleIds: Set<string>, prims: PrimEntry[], threshold: number, result: ApplyResult): Promise<void> {
  for (const id of styleIds) {
    try {
      const style = await figma.getStyleByIdAsync(id)
      if (!style || style.type !== 'PAINT') continue
      // Remote (library) styles are read-only — count them so the UI can explain
      // why some library-linked styles weren't updated.
      if (style.remote) {
        result.skippedRemoteStyles++
        continue
      }
      const ps = style as PaintStyle
      let count = 0
      const paints = ps.paints.map((p) => {
        const r = bindPaint(p, prims, threshold)
        count += r.count
        return r.paint
      })
      if (count > 0) {
        ps.paints = paints
        result.boundStyles++
      }
    } catch (err) {
      result.errors.push(`bind style ${id}: ${errMsg(err)}`)
    }
  }
}
