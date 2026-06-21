// Baseline parser checks for the V3 trust boundary (src/v3/ai/parse.ts). The
// parser is the only path from an untrusted model reply to a DesignSystem, so it
// gets both a valid case and the load-bearing rejections. M2/M3 extend these as
// the prompt schema and merge metadata firm up.

import { parseSystem } from '../src/v3/ai/parse'

export function runV3ParseChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  const valid =
    '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf","fromIds":["c0"]}],"semanticColors":[{"name":"brand/primary","alias":"blue/500"}],"fontFamilies":[{"key":"inter","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","fromIds":["t1"],"familyKey":"inter","weightKey":"regular","sizeKey":"md"}]}'
  const ok = parseSystem(valid)
  check('v3 parse: accepts a complete valid reply', ok.ok)
  check(
    'v3 parse: resolves text literals from axes',
    ok.ok && ok.system.textTokens[0].fontFamily === 'Inter' && ok.system.textTokens[0].fontSize === 16,
  )
  check('v3 parse: rejects non-JSON text', !parseSystem('not json at all').ok)
  check(
    'v3 parse: rejects alias to an undefined primitive',
    !parseSystem(
      '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf"}],"semanticColors":[{"name":"x","alias":"red/500"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}',
    ).ok,
  )
  check(
    'v3 parse: rejects an invalid token name',
    !parseSystem(
      '{"colorPrimitives":[{"name":"My Color","value":"#2d6cdf"}],"semanticColors":[],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}',
    ).ok,
  )
}
