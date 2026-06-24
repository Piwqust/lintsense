// Stage 1 — extraction. Runs in the sandbox (has `figma` access).
// Walks the chosen scope (whole page, current selection, or the whole file),
// skipping hidden subtrees, and produces the Inventory: unique colors (with
// usage roles, sample locations, and the pages they appear on) and per-segment
// typography tokens.

import type {
  ExistingColorVariable,
  ExistingLibraryInventory,
  ExistingTextStyle,
  Inventory,
  RawColor,
  RawTextToken,
  ScanScope,
} from '../shared/types'
import { archetypeFromNames, rankTags, structuralColorRole, surfaceTags, type ColorPlacementFacts } from '../core/placement'

const MANAGED_MARK = 'LintSense'

export class ScanCancelledError extends Error {
  constructor() {
    super('Scan cancelled')
    this.name = 'ScanCancelledError'
  }
}

function channelToHex(value: number): string {
  return Math.round(value * 255)
    .toString(16)
    .padStart(2, '0')
}

// Color identity is the opaque RGB triplet; opacity is tracked separately so
// every stage (clustering, naming, validation, apply) agrees on a 6-digit hex.
function rgbToHex(color: RGB): string {
  return `#${channelToHex(color.r)}${channelToHex(color.g)}${channelToHex(color.b)}`
}

function lineHeightKey(lh: LineHeight): string {
  return lh.unit === 'AUTO' ? 'AUTO' : `${lh.unit}:${Math.round(lh.value * 100) / 100}`
}

function letterSpacingKey(ls: LetterSpacing): string {
  return `${ls.unit}:${Math.round(ls.value * 100) / 100}`
}

/** Depth-first walk that prunes hidden subtrees (a hidden parent hides all of
 *  its descendants, so we never descend into one). */
function collectVisible(node: BaseNode, out: SceneNode[], includeSelf: boolean): void {
  if ('visible' in node && (node as SceneNode).visible === false) return
  if (includeSelf && node.type !== 'PAGE' && node.type !== 'DOCUMENT') out.push(node as SceneNode)
  if ('children' in node) {
    for (const child of (node as ChildrenMixin).children) collectVisible(child, out, true)
  }
}

function selectionNodes(): SceneNode[] {
  const out: SceneNode[] = []
  for (const sel of figma.currentPage.selection) collectVisible(sel, out, true)
  return out
}

// Figma's auto-assigned layer names carry no intent — skip them so they never
// pollute the naming signal (a "Rectangle 5" tells us nothing; a "Submit" does).
const DEFAULT_NAME_RE =
  /^(rectangle|frame|group|vector|ellipse|line|polygon|star|arrow|union|subtract|intersect|exclude|boolean|component|instance|slice|mask|image|shape|layer)\s*\d*$/i
function isMeaningfulName(name: string): boolean {
  const n = (name || '').trim()
  return n.length > 1 && !DEFAULT_NAME_RE.test(n)
}

/** The most informative names around a node, so tokens can be named by PURPOSE
 *  rather than value/size. Ranked: nearest component/instance (strongest
 *  structural intent), the node's OWN name (a TEXT layer is often named for its
 *  job — "Heading", "Submit", "Caption"), then the nearest frame/section. Default
 *  Figma names are filtered out; empty when there's no meaningful signal. */
function nodeContext(node: BaseNode): string[] {
  let n: BaseNode | null = node.parent
  let component = ''
  let frame = ''
  while (n && n.type !== 'PAGE' && n.type !== 'DOCUMENT') {
    if (!component && (n.type === 'COMPONENT' || n.type === 'INSTANCE' || n.type === 'COMPONENT_SET') && isMeaningfulName(n.name))
      component = n.name
    else if (!frame && (n.type === 'FRAME' || n.type === 'SECTION') && isMeaningfulName(n.name)) frame = n.name
    n = n.parent
  }
  const own = isMeaningfulName(node.name) ? node.name : ''
  return [component, own, frame].filter(Boolean)
}

// Every meaningful name from a node up to (not including) the page, own name first.
// Used only to detect the element archetype (button/input/card…), which benefits
// from the WHOLE ancestor chain, while `nodeContext` stays compact for naming.
function ancestorNames(node: BaseNode): string[] {
  const names: string[] = []
  if (isMeaningfulName(node.name)) names.push(node.name)
  let n: BaseNode | null = node.parent
  let hops = 0
  while (n && n.type !== 'PAGE' && n.type !== 'DOCUMENT' && hops < 8) {
    if (isMeaningfulName(n.name)) names.push(n.name)
    n = n.parent
    hops++
  }
  return names
}

// px²: a background-sized surface, well above any button/card/control.
const BIG_AREA = 200_000

/** Structural facts about a node, gathered once and shared by all of its paints. */
interface NodePlacement {
  nodeType: string
  topLevel: boolean
  container: boolean
  bigArea: boolean
  archetype: string | undefined
  nearText: string
  /** For a TEXT node, the opaque hex of the nearest ancestor surface behind it
   *  ('' when none) — the decisive context for naming on-* text roles. */
  surface: string
}

function nodeArea(node: BaseNode): number {
  const w = 'width' in node ? (node as { width: number }).width : 0
  const h = 'height' in node ? (node as { height: number }).height : 0
  return Number.isFinite(w) && Number.isFinite(h) ? w * h : 0
}

// A representative text label on or next to a node: the first non-empty TEXT in a
// shallow, bounded search of the node's descendants, else a TEXT sibling. This is
// the "nearby layer" signal — a fill whose frame contains "Submit" is an action
// surface. Bounded (fixed node budget) and best-effort; any failure yields ''.
function nearbyLabel(node: BaseNode): string {
  try {
    const clip = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 24)
    const textOf = (n: BaseNode): string =>
      n.type === 'TEXT' && typeof (n as TextNode).characters === 'string' ? clip((n as TextNode).characters) : ''
    if ('children' in node) {
      const queue: BaseNode[] = [...(node as ChildrenMixin).children]
      let budget = 16
      while (queue.length && budget-- > 0) {
        const n = queue.shift()!
        const text = textOf(n)
        if (text) return text
        if ('children' in n) for (const child of (n as ChildrenMixin).children) queue.push(child)
      }
    }
    const parent = node.parent
    if (parent && 'children' in parent) {
      // Bound the sibling fan-out too (a parent can have thousands of children).
      const siblings = (parent as ChildrenMixin).children
      for (let i = 0, seen = 0; i < siblings.length && seen < 32; i++) {
        const sib = siblings[i]
        if (sib === node) continue
        seen++
        const text = textOf(sib)
        if (text) return text
      }
    }
  } catch {
    /* best-effort: nearby text is a hint, never required */
  }
  return ''
}

// The opaque hex of the nearest ancestor surface behind a node: the first visible
// SOLID fill found walking up toward (not including) the page. This is the surface a
// text sits on, the decisive signal for naming on-* text roles. Bounded and
// best-effort; '' when nothing fills the background.
function nearestSurfaceHex(node: BaseNode): string {
  let n: BaseNode | null = node.parent
  let hops = 0
  while (n && n.type !== 'PAGE' && n.type !== 'DOCUMENT' && hops < 10) {
    if ('fills' in n && Array.isArray((n as GeometryMixin).fills)) {
      for (const paint of (n as GeometryMixin).fills as readonly Paint[]) {
        if (paint.type === 'SOLID' && paint.visible !== false) return rgbToHex(paint.color)
      }
    }
    n = n.parent
    hops++
  }
  return ''
}

function placementOf(node: BaseNode): NodePlacement {
  return {
    nodeType: node.type,
    topLevel: node.parent?.type === 'PAGE',
    container: 'children' in node && (node as ChildrenMixin).children.length > 0,
    bigArea: nodeArea(node) >= BIG_AREA,
    archetype: archetypeFromNames(ancestorNames(node)),
    nearText: nearbyLabel(node),
    // Only text needs its surrounding surface; skip the walk for everything else.
    surface: node.type === 'TEXT' ? nearestSurfaceHex(node) : '',
  }
}

const PROGRESS_EVERY = 400

export async function extractInventory(
  scope: ScanScope = 'page',
  onProgress?: (done: number, total: number) => void,
  shouldCancel: () => boolean = () => false,
): Promise<Inventory> {
  const colorMap = new Map<string, RawColor>()
  const typeMap = new Map<string, RawTextToken>()
  let colorSeq = 0
  let typeSeq = 0
  let activePage = figma.currentPage.name
  let processed = 0
  let total = 0
  const usedVariableIds = new Map<string, number>()
  const usedTextStyleIds = new Map<string, number>()
  let boundColorPaints = 0
  let unboundColorPaints = 0
  let boundTextSegments = 0
  let unboundTextSegments = 0
  const unboundColorSamples: string[] = []
  const unboundTextSamples: string[] = []

  const recordIdUsage = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) ?? 0) + 1)

  function pushUnique(arr: string[], value: string, cap = 3) {
    if (value && arr.length < cap && !arr.includes(value)) arr.push(value)
  }

  function addColor(
    hex: string,
    opacity: number,
    role: 'fill' | 'stroke' | 'text' | 'gradient',
    sample: string,
    contexts: string[],
    placement: NodePlacement,
  ) {
    // Identity includes the opacity bucket (rounded to whole percent — fine for
    // design, where sub-1% opacity differences are imperceptible), so the same
    // hue used at different opacities (e.g. #060606 at 90% / 60%) is distinct.
    const key = `${hex}|${Math.round(opacity * 100)}`
    let entry = colorMap.get(key)
    if (!entry) {
      entry = {
        id: `c${colorSeq++}`,
        hex,
        opacity,
        usage: { fill: 0, stroke: 0, text: 0, gradient: 0 },
        samples: [],
        contexts: [],
        roles: [],
        nearText: [],
        onSurface: [],
        pages: [],
      }
      colorMap.set(key, entry)
    }
    entry.usage[role] = (entry.usage[role] ?? 0) + 1
    pushUnique(entry.samples, sample)
    for (const c of contexts) pushUnique(entry.contexts!, c)
    // Structural placement: record this paint's job (ranked across all usages at
    // the end) and a representative nearby label (skipped for text paints, where the
    // text itself is the content, not "nearby" context).
    const facts: ColorPlacementFacts = {
      paintRole: role,
      nodeType: placement.nodeType,
      topLevel: placement.topLevel,
      container: placement.container,
      bigArea: placement.bigArea,
    }
    entry.roles!.push(structuralColorRole(facts))
    if (role !== 'text' && placement.nearText) pushUnique(entry.nearText!, placement.nearText, 2)
    // A text paint's surface is its naming context: record the tone/brand of what it
    // sits on so a white text used on many dark surfaces ranks as on:dark.
    if (role === 'text' && placement.surface) for (const tag of surfaceTags(placement.surface)) entry.onSurface!.push(tag)
    pushUnique(entry.pages!, activePage, 12)
  }

  // SOLID paints contribute palette colors at their fill/stroke/text usage.
  // GRADIENT paints contribute each stop's color too (so a gradient-heavy design
  // doesn't leave most of its colors unprocessed) — but via collectGradient, which
  // books them under the `gradient` usage bucket. That bucket is excluded from
  // brand/role scoring, so capturing stops can't re-introduce the old bug where
  // every stop counted as a `fill` and skewed brand detection.
  // `mult` is the node's own layer opacity (node.opacity), folded into every paint
  // alpha so a shape made transparent via the layer-opacity slider is tokenized at
  // its true alpha instead of as opaque.
  function collectPaints(
    paints: readonly Paint[],
    role: 'fill' | 'stroke' | 'text',
    sample: string,
    contexts: string[],
    mult: number,
    placement: NodePlacement,
  ) {
    for (const paint of paints) {
      if (paint.visible === false) continue
      if (paint.type === 'SOLID') {
        const variableId = paint.boundVariables?.color?.id
        if (variableId) {
          boundColorPaints++
          recordIdUsage(usedVariableIds, variableId)
        } else {
          unboundColorPaints++
          pushUnique(unboundColorSamples, sample, 8)
        }
        addColor(rgbToHex(paint.color), (paint.opacity ?? 1) * mult, role, sample, contexts, placement)
      } else if (
        paint.type === 'GRADIENT_LINEAR' ||
        paint.type === 'GRADIENT_RADIAL' ||
        paint.type === 'GRADIENT_ANGULAR' ||
        paint.type === 'GRADIENT_DIAMOND'
      ) {
        collectGradient(paint, sample, contexts, mult, placement)
      }
    }
  }

  // A gradient's stop colors are real colors worth tokenizing, but a gradient
  // can't be bound to a variable (Figma's setBoundVariableForPaint is solid-only
  // and ColorStop.boundVariables is read-only), so we capture them under the
  // `gradient` usage bucket: they become named primitives + palette tokens, yet —
  // having zero fill/stroke/text usage — never win a usage-scored role.
  function collectGradient(paint: GradientPaint, sample: string, contexts: string[], mult: number, placement: NodePlacement) {
    const paintOpacity = (paint.opacity ?? 1) * mult
    for (const stop of paint.gradientStops) {
      const alpha = (stop.color.a ?? 1) * paintOpacity
      if (alpha < 0.05) continue // a near-invisible stop isn't a useful token
      addColor(rgbToHex(stop.color), alpha, 'gradient', sample, contexts, placement)
    }
  }

  // Shadow/effect colors are real palette colors too (e.g. tinted shadows).
  function collectEffects(effects: readonly Effect[], sample: string, contexts: string[], mult: number, placement: NodePlacement) {
    for (const ef of effects) {
      if ((ef.type === 'DROP_SHADOW' || ef.type === 'INNER_SHADOW') && ef.visible !== false) {
        addColor(rgbToHex(ef.color), (ef.color.a ?? 1) * mult, 'fill', sample, contexts, placement)
      }
    }
  }

  async function processNodes(nodes: SceneNode[]) {
    for (const node of nodes) {
      if (shouldCancel()) throw new ScanCancelledError()
      // A single malformed/deleted node (or a getStyledTextSegments throw) must
      // not abort the whole scan — skip it and keep going.
      try {
        const contexts = nodeContext(node)
        // Structural placement (element archetype, geometry, nearby text), computed
        // once and shared by every paint and text segment on this node.
        const placement = placementOf(node)
        // The node's own layer opacity multiplies all of its paints (a 30%-opacity
        // shape with an opaque fill reads as 30% on canvas). Fold it in so the token
        // captures the real alpha. Only the node's OWN opacity — a parent frame's
        // opacity is a composition effect, not part of a child color's identity.
        const nodeAlpha = 'opacity' in node ? ((node as SceneNode & { opacity?: number }).opacity ?? 1) : 1
        // TEXT colors come from per-segment fills below, not node-level fills.
        if (node.type !== 'TEXT' && 'fills' in node && Array.isArray(node.fills)) {
          collectPaints(node.fills, 'fill', node.name, contexts, nodeAlpha, placement)
        }
        if ('strokes' in node && Array.isArray(node.strokes)) {
          collectPaints(node.strokes, 'stroke', node.name, contexts, nodeAlpha, placement)
        }
        if ('effects' in node && Array.isArray(node.effects)) {
          collectEffects(node.effects, node.name, contexts, nodeAlpha, placement)
        }

        if (node.type === 'TEXT') {
          const segments = node.getStyledTextSegments([
            'fontName',
            'fontSize',
            'lineHeight',
            'letterSpacing',
            'textCase',
            'textDecoration',
            'fills',
            'textStyleId',
          ])
          for (const seg of segments) {
            if (typeof seg.textStyleId === 'string' && seg.textStyleId) {
              boundTextSegments++
              recordIdUsage(usedTextStyleIds, seg.textStyleId)
            } else {
              unboundTextSegments++
              pushUnique(unboundTextSamples, node.name, 8)
            }
            if (Array.isArray(seg.fills)) {
              collectPaints(seg.fills, 'text', node.name, contexts, nodeAlpha, placement)
            }

            const roundedSize = Math.round(seg.fontSize * 100) / 100
            const key = [
              seg.fontName.family,
              seg.fontName.style,
              roundedSize,
              lineHeightKey(seg.lineHeight),
              letterSpacingKey(seg.letterSpacing),
              seg.textCase,
              seg.textDecoration,
            ].join('|')

            let token = typeMap.get(key)
            if (!token) {
              token = {
                id: `t${typeSeq++}`,
                fontFamily: seg.fontName.family,
                fontStyle: seg.fontName.style,
                fontSize: roundedSize,
                lineHeight: seg.lineHeight,
                letterSpacing: seg.letterSpacing,
                textCase: String(seg.textCase),
                textDecoration: String(seg.textDecoration),
                usage: 0,
                samples: [],
                contexts: [],
                roles: [],
                pages: [],
              }
              typeMap.set(key, token)
            }
            token.usage++
            pushUnique(token.samples, node.name)
            for (const c of contexts) pushUnique(token.contexts!, c)
            // Element archetype this text sits inside (button → label, input → body…),
            // ranked across all occurrences at the end.
            if (placement.archetype) token.roles!.push(placement.archetype)
            pushUnique(token.pages!, activePage, 12)
          }
        }
      } catch {
        /* skip this node; continue scanning the rest */
      }

      // Yield periodically on large scans so the sandbox stays responsive and the
      // UI can show progress (a synchronous walk would block until the very end).
      processed++
      if (onProgress && processed % PROGRESS_EVERY === 0) {
        onProgress(processed, total)
        await new Promise((r) => setTimeout(r, 0))
        if (shouldCancel()) throw new ScanCancelledError()
      }
    }
  }

  // Walk the chosen scope, tagging everything with the page it came from. Node
  // lists are gathered first so `total` is known up front for accurate progress.
  const scannedPages: string[] = []
  let nodesScanned = 0
  if (scope === 'file') {
    await figma.loadAllPagesAsync()
    const perPage = figma.root.children.map((page) => {
      const nodes: SceneNode[] = []
      collectVisible(page, nodes, false)
      return { page, nodes }
    })
    total = perPage.reduce((s, x) => s + x.nodes.length, 0)
    for (const { page, nodes } of perPage) {
      activePage = page.name
      await processNodes(nodes)
      scannedPages.push(page.name)
      nodesScanned += nodes.length
    }
  } else {
    activePage = figma.currentPage.name
    const nodes =
      scope === 'selection' && figma.currentPage.selection.length > 0
        ? selectionNodes()
        : (() => {
            const out: SceneNode[] = []
            collectVisible(figma.currentPage, out, false)
            return out
          })()
    total = nodes.length
    await processNodes(nodes)
    scannedPages.push(figma.currentPage.name)
    nodesScanned = nodes.length
  }
  onProgress?.(total, total)

  const colors = [...colorMap.values()].sort((a, b) => totalUsage(b) - totalUsage(a))
  const type = [...typeMap.values()].sort((a, b) => b.fontSize - a.fontSize || b.usage - a.usage)

  // Fold the raw per-usage placement hits into the couple of dominant tags worth
  // sending to the model, and drop empty arrays back to undefined (optional shape).
  for (const color of colors) {
    const ranked = rankTags(color.roles ?? [], 2)
    color.roles = ranked.length ? ranked : undefined
    // nearText needs no ranking — it is already deduped and capped at 2 at push
    // time; just collapse the empty case back to undefined (optional shape).
    if (color.nearText && color.nearText.length === 0) color.nearText = undefined
    // Surface tags rank the same way roles do: the dominant tone/brand of the
    // surfaces a text sits on, folded to the couple worth sending to the model.
    const surfaces = rankTags(color.onSurface ?? [], 2)
    color.onSurface = surfaces.length ? surfaces : undefined
  }
  for (const token of type) {
    const ranked = rankTags(token.roles ?? [], 2)
    token.roles = ranked.length ? ranked : undefined
  }

  // Tell the UI why a scan came back empty, so it can tailor the empty state.
  const reason =
    colors.length === 0 && type.length === 0
      ? scope === 'selection'
        ? ('empty_selection' as const)
        : scope === 'file'
          ? ('empty_file' as const)
          : ('empty_page' as const)
      : undefined
  const library = await inspectExistingLibrary(usedVariableIds, usedTextStyleIds)

  return {
    meta: {
      pageName: figma.currentPage.name,
      nodesScanned,
      scope,
      pages: scannedPages,
      reason,
      bindings: {
        boundColorPaints,
        unboundColorPaints,
        boundTextSegments,
        unboundTextSegments,
        unboundColorSamples,
        unboundTextSamples,
      },
    },
    colors,
    type,
    library,
  }
}

function totalUsage(c: RawColor): number {
  return c.usage.fill + c.usage.stroke + c.usage.text
}

function managed(item: { description?: string }): boolean {
  return (item.description ?? '').includes(MANAGED_MARK)
}

function canonicalName(item: { description?: string }): string | undefined {
  return (item.description ?? '').match(/(?:^| · )Canonical: ([^·]+?)(?: · |$)/)?.[1]?.trim()
}

function valueText(value: VariableValue): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value && typeof value === 'object' && 'type' in value && value.type === 'VARIABLE_ALIAS') return `alias:${value.id}`
  if (value && typeof value === 'object' && 'r' in value && 'g' in value && 'b' in value) {
    const color = value as RGBA
    const base = rgbToHex(color)
    return 'a' in color && color.a < 0.999 ? `${base}${channelToHex(color.a)}` : base
  }
  return ''
}

async function inspectExistingLibrary(
  usedVariableIds: Map<string, number>,
  usedTextStyleIds: Map<string, number>,
): Promise<ExistingLibraryInventory> {
  const colorVariables: ExistingColorVariable[] = []
  const collections = await figma.variables.getLocalVariableCollectionsAsync()
  for (const collection of collections) {
    const modes = new Map(collection.modes.map((mode) => [mode.modeId, mode.name]))
    for (const id of collection.variableIds) {
      const variable = await figma.variables.getVariableByIdAsync(id)
      if (!variable || variable.resolvedType !== 'COLOR') continue
      const modeValues: Record<string, string> = {}
      for (const [modeId, value] of Object.entries(variable.valuesByMode)) {
        modeValues[modes.get(modeId) ?? modeId] = valueText(value)
        if (value && typeof value === 'object' && 'type' in value && value.type === 'VARIABLE_ALIAS') {
          usedVariableIds.set(value.id, (usedVariableIds.get(value.id) ?? 0) + 1)
        }
      }
      colorVariables.push({
        id: variable.id,
        name: variable.name,
        ...(canonicalName(variable) ? { canonicalName: canonicalName(variable) } : {}),
        collection: collection.name,
        managed: managed(variable),
        hidden: variable.hiddenFromPublishing === true,
        modeValues,
        used: usedVariableIds.get(variable.id) ?? 0,
      })
    }
  }

  const textStyles: ExistingTextStyle[] = (await figma.getLocalTextStylesAsync()).map((style) => ({
    id: style.id,
    name: style.name,
    ...(canonicalName(style) ? { canonicalName: canonicalName(style) } : {}),
    managed: managed(style),
    remote: style.remote,
    fontFamily: style.fontName.family,
    fontStyle: style.fontName.style,
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    textCase: String(style.textCase),
    textDecoration: String(style.textDecoration),
    used: usedTextStyleIds.get(style.id) ?? 0,
  }))

  return {
    colorVariables: colorVariables.sort((a, b) => a.collection.localeCompare(b.collection) || a.name.localeCompare(b.name)),
    textStyles: textStyles.sort((a, b) => a.name.localeCompare(b.name)),
  }
}
