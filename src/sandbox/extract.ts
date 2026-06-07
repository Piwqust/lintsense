// Stage 1 — extraction. Runs in the sandbox (has `figma` access).
// Walks the chosen scope (whole page, current selection, or the whole file),
// skipping hidden subtrees, and produces the Inventory: unique colors (with
// usage roles, sample locations, and the pages they appear on) and per-segment
// typography tokens.

import type { Inventory, RawColor, RawTextToken, ScanScope } from '../shared/types'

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

/** The most informative container name above a node, so tokens can be named by
 *  PURPOSE rather than size: the nearest component/instance (best signal), else
 *  the nearest frame/section. Empty when there's no meaningful ancestor. */
function nodeContext(node: BaseNode): string {
  let n: BaseNode | null = node.parent
  let frame = ''
  while (n && n.type !== 'PAGE' && n.type !== 'DOCUMENT') {
    if (n.type === 'COMPONENT' || n.type === 'INSTANCE' || n.type === 'COMPONENT_SET') return n.name
    if (!frame && (n.type === 'FRAME' || n.type === 'SECTION')) frame = n.name
    n = n.parent
  }
  return frame
}

export async function extractInventory(scope: ScanScope = 'page'): Promise<Inventory> {
  const colorMap = new Map<string, RawColor>()
  const typeMap = new Map<string, RawTextToken>()
  let colorSeq = 0
  let typeSeq = 0
  let activePage = figma.currentPage.name

  function pushUnique(arr: string[], value: string, cap = 3) {
    if (value && arr.length < cap && !arr.includes(value)) arr.push(value)
  }

  function addColor(hex: string, opacity: number, role: 'fill' | 'stroke' | 'text', sample: string, context: string) {
    // Identity includes the opacity bucket, so the same hue used at different
    // opacities (e.g. #060606 at 90% / 60%) becomes distinct tokens.
    const key = `${hex}|${Math.round(opacity * 100)}`
    let entry = colorMap.get(key)
    if (!entry) {
      entry = { id: `c${colorSeq++}`, hex, opacity, usage: { fill: 0, stroke: 0, text: 0 }, samples: [], contexts: [], pages: [] }
      colorMap.set(key, entry)
    }
    entry.usage[role]++
    pushUnique(entry.samples, sample)
    if (context) pushUnique(entry.contexts!, context)
    pushUnique(entry.pages!, activePage, 12)
  }

  // Only SOLID paints contribute palette colors. Gradient stops are deliberately
  // ignored: their in-between hues and near-transparent stops polluted the
  // palette and inflated usage counts — every stop counted as another `fill`,
  // which skewed brand detection (brand = the most-used chromatic). Figma also
  // has no gradient variable type, so there is nothing to bind them to anyway.
  function collectPaints(paints: readonly Paint[], role: 'fill' | 'stroke' | 'text', sample: string, context: string) {
    for (const paint of paints) {
      if (paint.visible === false) continue
      if (paint.type === 'SOLID') {
        addColor(rgbToHex(paint.color), paint.opacity ?? 1, role, sample, context)
      }
    }
  }

  // Shadow/effect colors are real palette colors too (e.g. tinted shadows).
  function collectEffects(effects: readonly Effect[], sample: string, context: string) {
    for (const ef of effects) {
      if ((ef.type === 'DROP_SHADOW' || ef.type === 'INNER_SHADOW') && ef.visible !== false) {
        addColor(rgbToHex(ef.color), ef.color.a ?? 1, 'fill', sample, context)
      }
    }
  }

  function processNodes(nodes: SceneNode[]) {
    for (const node of nodes) {
      const context = nodeContext(node)
      if (node.type !== 'TEXT' && 'fills' in node && Array.isArray(node.fills)) {
        collectPaints(node.fills, 'fill', node.name, context)
      }
      if ('strokes' in node && Array.isArray(node.strokes)) {
        collectPaints(node.strokes, 'stroke', node.name, context)
      }
      if ('effects' in node && Array.isArray(node.effects)) {
        collectEffects(node.effects, node.name, context)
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
        ])
        for (const seg of segments) {
          if (Array.isArray(seg.fills)) {
            collectPaints(seg.fills, 'text', node.name, context)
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
              pages: [],
            }
            typeMap.set(key, token)
          }
          token.usage++
          pushUnique(token.samples, node.name)
          if (context) pushUnique(token.contexts!, context)
          pushUnique(token.pages!, activePage, 12)
        }
      }
    }
  }

  // Walk the chosen scope, tagging everything with the page it came from.
  const scannedPages: string[] = []
  let nodesScanned = 0
  if (scope === 'file') {
    await figma.loadAllPagesAsync()
    for (const page of figma.root.children) {
      activePage = page.name
      const nodes: SceneNode[] = []
      collectVisible(page, nodes, false)
      processNodes(nodes)
      scannedPages.push(page.name)
      nodesScanned += nodes.length
    }
  } else {
    activePage = figma.currentPage.name
    const nodes = scope === 'selection' && figma.currentPage.selection.length > 0 ? selectionNodes() : (() => {
      const out: SceneNode[] = []
      collectVisible(figma.currentPage, out, false)
      return out
    })()
    processNodes(nodes)
    scannedPages.push(figma.currentPage.name)
    nodesScanned = nodes.length
  }

  const colors = [...colorMap.values()].sort((a, b) => totalUsage(b) - totalUsage(a))
  const type = [...typeMap.values()].sort((a, b) => b.fontSize - a.fontSize || b.usage - a.usage)

  return {
    meta: { pageName: figma.currentPage.name, nodesScanned, scope, pages: scannedPages },
    colors,
    type,
  }
}

function totalUsage(c: RawColor): number {
  return c.usage.fill + c.usage.stroke + c.usage.text
}
