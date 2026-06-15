// Stage 7 - DTCG-compatible token export. Colors keep the two-tier alias model;
// typography is exported as literal composite styles because LintSense does not
// publish typography axes as Figma Variables.

import type { DesignSystem, LineHeight } from '../shared/types'

type TokenNode = { [key: string]: unknown }

function setPath(root: TokenNode, path: string[], leaf: TokenNode): void {
  let node: TokenNode = root
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i]
    const next = node[key]
    // An ancestor segment is already a leaf token (has $value) — we can't nest a
    // child under it without corrupting it. Emit this token under a flat,
    // slash-bearing key so nothing is lost (DTCG can't model a token that is also
    // a group). Same fallback below when the target key already holds a group.
    if (next !== undefined && (typeof next !== 'object' || next === null || '$value' in next)) {
      root[path.join('/')] = leaf
      return
    }
    if (next === undefined) node[key] = {}
    node = node[key] as TokenNode
  }
  const last = path[path.length - 1]
  const existing = node[last]
  if (existing && typeof existing === 'object' && !('$value' in (existing as TokenNode))) {
    root[path.join('/')] = leaf
    return
  }
  node[last] = leaf
}

function lineHeightToString(lh: LineHeight): string {
  if (lh.unit === 'AUTO') return 'normal'
  return lh.unit === 'PIXELS' ? `${lh.value}px` : `${lh.value}%`
}

export function toDTCG(system: DesignSystem): string {
  const colorGroup: TokenNode = {}
  const primitive: TokenNode = { color: colorGroup }
  const semantic: TokenNode = {}

  for (const c of system.colorPrimitives) {
    setPath(colorGroup, c.name.split('/'), { $type: 'color', $value: c.value })
  }
  for (const sem of system.semanticColors) {
    setPath(semantic, sem.name.split('/'), { $type: 'color', $value: `{primitive.color.${sem.alias.split('/').join('.')}}` })
  }
  for (const t of system.textTokens) {
    setPath(semantic, t.name.split('/'), {
      $type: 'typography',
      $value: {
        fontFamily: t.fontFamily,
        fontWeight: t.fontStyle,
        fontSize: `${t.fontSize}px`,
        lineHeight: lineHeightToString(t.lineHeight),
        letterSpacing: t.letterSpacing.unit === 'PERCENT' ? `${t.letterSpacing.value}%` : `${t.letterSpacing.value}px`,
      },
    })
  }

  return JSON.stringify({ primitive, semantic }, null, 2)
}
