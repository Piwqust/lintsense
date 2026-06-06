// Stage 1 — extraction. Runs in the sandbox (has `figma` access).
// Walks the current page and produces the Inventory: unique colors (with usage
// roles + sample locations) and per-segment typography tokens.

import type { Inventory, RawColor, RawTextToken } from '../shared/types'

function channelToHex(value: number): string {
  return Math.round(value * 255)
    .toString(16)
    .padStart(2, '0')
}

function rgbaToHex(color: RGB, opacity: number): string {
  return `#${channelToHex(color.r)}${channelToHex(color.g)}${channelToHex(color.b)}${channelToHex(opacity)}`
}

function lineHeightKey(lh: LineHeight): string {
  return lh.unit === 'AUTO' ? 'AUTO' : `${lh.unit}:${Math.round(lh.value * 100) / 100}`
}

function letterSpacingKey(ls: LetterSpacing): string {
  return `${ls.unit}:${Math.round(ls.value * 100) / 100}`
}

export function extractInventory(): Inventory {
  const page = figma.currentPage
  const nodes = page.findAll(() => true)

  const colorMap = new Map<string, RawColor>()
  const typeMap = new Map<string, RawTextToken>()
  let colorSeq = 0
  let typeSeq = 0

  function addColor(hex: string, opacity: number, role: 'fill' | 'stroke' | 'text', sample: string) {
    let entry = colorMap.get(hex)
    if (!entry) {
      entry = { id: `c${colorSeq++}`, hex, opacity, usage: { fill: 0, stroke: 0, text: 0 }, samples: [] }
      colorMap.set(hex, entry)
    }
    entry.usage[role]++
    if (sample && entry.samples.length < 3 && !entry.samples.includes(sample)) {
      entry.samples.push(sample)
    }
  }

  function collectSolids(paints: readonly Paint[], role: 'fill' | 'stroke' | 'text', sample: string) {
    for (const paint of paints) {
      if (paint.type === 'SOLID' && paint.visible !== false) {
        const op = paint.opacity ?? 1
        addColor(rgbaToHex(paint.color, op), op, role, sample)
      }
    }
  }

  for (const node of nodes) {
    if (node.type !== 'TEXT' && 'fills' in node && Array.isArray(node.fills)) {
      collectSolids(node.fills, 'fill', node.name)
    }
    if ('strokes' in node && Array.isArray(node.strokes)) {
      collectSolids(node.strokes, 'stroke', node.name)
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
          collectSolids(seg.fills, 'text', node.name)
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
          }
          typeMap.set(key, token)
        }
        token.usage++
        if (token.samples.length < 3 && !token.samples.includes(node.name)) {
          token.samples.push(node.name)
        }
      }
    }
  }

  const colors = [...colorMap.values()].sort(
    (a, b) => totalUsage(b) - totalUsage(a),
  )
  const type = [...typeMap.values()].sort((a, b) => b.fontSize - a.fontSize || b.usage - a.usage)

  return {
    meta: { pageName: page.name, nodesScanned: nodes.length, scope: 'page' },
    colors,
    type,
  }
}

function totalUsage(c: RawColor): number {
  return c.usage.fill + c.usage.stroke + c.usage.text
}
