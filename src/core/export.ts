// Stage 7 — DTCG-compatible token export. Mirrors the two-collection model:
// a "primitive" group (raw color + font axes) and a "semantic" group (color
// aliases + typography composites that reference the primitives).

import type { DesignSystem, LineHeight } from '../shared/types'

type TokenNode = { [key: string]: unknown }

function setPath(root: TokenNode, path: string[], leaf: TokenNode): void {
  let node: TokenNode = root
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i]
    if (typeof node[key] !== 'object' || node[key] === null) node[key] = {}
    node = node[key] as TokenNode
  }
  node[path[path.length - 1]] = leaf
}

function lineHeightToString(lh: LineHeight): string {
  if (lh.unit === 'AUTO') return 'normal'
  return lh.unit === 'PIXELS' ? `${lh.value}px` : `${lh.value}%`
}

export function toDTCG(system: DesignSystem): string {
  const colorGroup: TokenNode = {}
  const familyGroup: TokenNode = {}
  const weightGroup: TokenNode = {}
  const sizeGroup: TokenNode = {}
  const primitive: TokenNode = { color: colorGroup, font: { family: familyGroup, weight: weightGroup, size: sizeGroup } }
  const semantic: TokenNode = {}

  for (const c of system.colorPrimitives) {
    setPath(colorGroup, c.name.split('/'), { $type: 'color', $value: c.value })
  }
  for (const f of system.fontFamilies) {
    familyGroup[f.key] = { $type: 'fontFamily', $value: f.value }
  }
  for (const w of system.fontWeights) {
    weightGroup[w.key] = { $type: 'fontWeight', $value: w.value }
  }
  for (const s of system.fontSizes) {
    sizeGroup[s.key] = { $type: 'dimension', $value: `${s.value}px` }
  }

  for (const sem of system.semanticColors) {
    setPath(semantic, sem.name.split('/'), { $type: 'color', $value: `{primitive.color.${sem.alias.split('/').join('.')}}` })
  }
  for (const t of system.textTokens) {
    setPath(semantic, t.name.split('/'), {
      $type: 'typography',
      $value: {
        fontFamily: `{primitive.font.family.${t.familyKey}}`,
        fontWeight: `{primitive.font.weight.${t.weightKey}}`,
        fontSize: `{primitive.font.size.${t.sizeKey}}`,
        lineHeight: lineHeightToString(t.lineHeight),
        letterSpacing: t.letterSpacing.unit === 'PERCENT' ? `${t.letterSpacing.value}%` : `${t.letterSpacing.value}px`,
      },
    })
  }

  return JSON.stringify({ primitive, semantic }, null, 2)
}
