// Surface C — compact AI merge curation. A tightly-scoped reviewer that decides,
// per consolidation *suggestion*, whether to apply it. Like core/aiReview.ts it
// is pure (no Figma, no DOM), sends only compact evidence (never the full
// document), and NEVER trusts the model blind: every reply passes a strict
// deterministic validator that rejects invented ids, duplicates, out-of-range
// confidence, and malformed reason codes. Decisions map onto the existing
// reversible merge overlay (a desired set of suggestion ids), so the AI only
// ever pre-selects checkboxes the human can still override before Apply.
//
// Evidence per suggestion: the survivor/source names, the engine's own
// rationale + tier, combined real usage, up to a few context samples, and
// whether the base-level dry-run is structurally applicable. Blocked
// suggestions are excluded — the model only decides things that *can* fold.

import { dryRunMerge } from './merge'
import type { AiMergeCacheEntry, DesignSystem, Inventory, MergeKind, MergeSuggestion } from '../shared/types'

export interface AiMergeItem {
  id: string
  fingerprint: string
  kind: MergeKind
  from: string[]
  into: string
  rationale: string
  tier: 'recommended' | 'optional'
  defaultSelected: boolean
  usage: number
  contexts: string[]
}

export interface AiMergeDecision {
  id: string
  apply: boolean
  confidence: number
  reasonCode: string
}

export interface AiMergePlan {
  systemFingerprint: string
  /** Every structurally applicable suggestion, AI-decidable. */
  allItems: AiMergeItem[]
  /** Applicable items without a valid cached decision — what the prompt sends. */
  pendingItems: AiMergeItem[]
  /** Reused decisions for unchanged items (item fingerprint hit). */
  cachedDecisions: AiMergeDecision[]
  /** Suggestion ids that cannot fold at base level (shown, never AI-decided). */
  blockedIds: string[]
}

export type AiMergeParseResult = { ok: true; decisions: AiMergeDecision[] } | { ok: false; errors: string[] }

function hashString(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

/** Combined real usage + a few context samples for the inventory ids a set of
 *  tokens was distilled from. Domain selects colors vs. type evidence. */
function evidenceFor(ids: ReadonlySet<string>, inventory: Inventory, domain: 'color' | 'type'): { usage: number; contexts: string[] } {
  if (domain === 'type') {
    const tokens = inventory.type.filter((item) => ids.has(item.id))
    const usage = tokens.reduce((sum, item) => sum + item.usage, 0)
    const contexts = tokens.flatMap((item) => item.contexts ?? [])
    return { usage, contexts: [...new Set(contexts)].sort().slice(0, 3) }
  }
  const colors = inventory.colors.filter((item) => ids.has(item.id))
  const usage = colors.reduce((sum, item) => sum + item.usage.fill + item.usage.stroke + item.usage.text, 0)
  const contexts = colors.flatMap((item) => item.contexts ?? [])
  return { usage, contexts: [...new Set(contexts)].sort().slice(0, 3) }
}

/** The inventory ids that feed every token (survivor + sources) a suggestion
 *  touches, resolved per kind. Roles resolve through their primitive alias. */
function sourceIdsFor(suggestion: MergeSuggestion, system: DesignSystem): { ids: Set<string>; domain: 'color' | 'type' } {
  const names = new Set([suggestion.into, ...suggestion.from])
  const ids = new Set<string>()
  if (suggestion.kind === 'size') {
    for (const token of system.textTokens) if (names.has(token.name)) for (const id of token.fromIds) ids.add(id)
    return { ids, domain: 'type' }
  }
  if (suggestion.kind === 'color') {
    for (const primitive of system.colorPrimitives) if (names.has(primitive.name)) for (const id of primitive.fromIds) ids.add(id)
    return { ids, domain: 'color' }
  }
  // role: gather the ids behind each involved role's primitive alias.
  const aliases = new Set(system.semanticColors.filter((role) => names.has(role.name)).map((role) => role.alias))
  for (const primitive of system.colorPrimitives) if (aliases.has(primitive.name)) for (const id of primitive.fromIds) ids.add(id)
  return { ids, domain: 'color' }
}

function itemFor(suggestion: MergeSuggestion, system: DesignSystem, inventory: Inventory): AiMergeItem {
  const { ids, domain } = sourceIdsFor(suggestion, system)
  const { usage, contexts } = evidenceFor(ids, inventory, domain)
  const from = [...new Set(suggestion.from.filter((name) => name !== suggestion.into))].sort()
  const evidence = { kind: suggestion.kind, from, into: suggestion.into, tier: suggestion.tier, usage, contexts }
  return {
    id: suggestion.id,
    fingerprint: `ai-merge-item-v1-${hashString(JSON.stringify(evidence))}`,
    kind: suggestion.kind,
    from,
    into: suggestion.into,
    rationale: suggestion.rationale,
    tier: suggestion.tier,
    defaultSelected: suggestion.defaultSelected === true,
    usage,
    contexts,
  }
}

function cachedDecision(item: AiMergeItem, cache: readonly AiMergeCacheEntry[]): AiMergeDecision | null {
  const entry = cache.find((candidate) => candidate.itemId === item.id && candidate.itemFingerprint === item.fingerprint)
  if (!entry) return null
  return { id: item.id, apply: entry.apply, confidence: entry.confidence, reasonCode: entry.reasonCode }
}

export function buildAiMergePlan(
  system: DesignSystem,
  inventory: Inventory,
  cache: readonly AiMergeCacheEntry[] = [],
  maxItems = 40,
): AiMergePlan {
  const suggestions = system.suggestedMerges ?? []
  const allItems: AiMergeItem[] = []
  const blockedIds: string[] = []
  for (const suggestion of suggestions) {
    if (dryRunMerge(system, suggestion).canApply) allItems.push(itemFor(suggestion, system, inventory))
    else blockedIds.push(suggestion.id)
  }
  allItems.sort((a, b) => b.usage - a.usage || a.id.localeCompare(b.id))
  const capped = allItems.slice(0, Math.max(1, maxItems))
  const cachedDecisions: AiMergeDecision[] = []
  const pendingItems: AiMergeItem[] = []
  for (const item of capped) {
    const decision = cachedDecision(item, cache)
    if (decision) cachedDecisions.push(decision)
    else pendingItems.push(item)
  }
  return {
    systemFingerprint: hashString(JSON.stringify(capped.map((item) => item.fingerprint))),
    allItems: capped,
    pendingItems,
    cachedDecisions,
    blockedIds,
  }
}

export function buildAiMergePrompt(plan: AiMergePlan): string {
  return `You curate a design system's token-consolidation suggestions. For EACH suggestion decide apply=true (fold the "from" tokens into "into") or apply=false (keep them distinct). Favor reuse and a smaller system, but keep apply=false when the tokens carry genuinely distinct usage or contexts. Return ONLY minified JSON. Decide every id exactly once; do not invent ids. Schema: {"decisions":[{"id":"s0","apply":true,"confidence":0..1,"reasonCode":"lowercase-kebab-code"}]}. Input: ${JSON.stringify(
    {
      items: plan.pendingItems.map(({ id, kind, from, into, rationale, tier, usage, contexts }) => ({
        id,
        kind,
        from,
        into,
        rationale,
        tier,
        usage,
        contexts,
      })),
    },
  )}`
}

function extractJson(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  return start === -1 || end < start ? null : body.slice(start, end + 1)
}

export function parseAiMergeResponse(text: string, plan: AiMergePlan): AiMergeParseResult {
  const json = extractJson(text)
  if (!json) return { ok: false, errors: ['No JSON object found.'] }
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, errors: ['Invalid JSON.'] }
  }
  if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { decisions?: unknown }).decisions)) {
    return { ok: false, errors: ['Missing decisions array.'] }
  }
  const items = new Map(plan.pendingItems.map((item) => [item.id, item]))
  const seen = new Set<string>()
  const decisions: AiMergeDecision[] = []
  const errors: string[] = []
  for (const [index, raw] of (parsed as { decisions: unknown[] }).decisions.entries()) {
    if (typeof raw !== 'object' || raw === null) {
      errors.push(`decisions[${index}] must be an object.`)
      continue
    }
    const decision = raw as Record<string, unknown>
    const id = typeof decision.id === 'string' ? decision.id : ''
    if (!items.has(id) || seen.has(id)) {
      errors.push(`decisions[${index}] references an unknown or duplicate id.`)
      continue
    }
    seen.add(id)
    const apply = decision.apply
    const confidence = decision.confidence
    const reasonCode = decision.reasonCode
    if (typeof apply !== 'boolean') {
      errors.push(`decisions[${index}].apply must be a boolean.`)
      continue
    }
    if (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      errors.push(`decisions[${index}].confidence must be between 0 and 1.`)
      continue
    }
    if (typeof reasonCode !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(reasonCode)) {
      errors.push(`decisions[${index}].reasonCode must be lowercase kebab-case.`)
      continue
    }
    decisions.push({ id, apply, confidence, reasonCode })
  }
  return errors.length ? { ok: false, errors } : { ok: true, decisions }
}

/** Fold AI decisions onto a desired merge-selection set: apply=true selects the
 *  suggestion, apply=false clears it. Items the model did not decide keep their
 *  current membership, so this composes cleanly with the default seed. */
export function applyAiMergeDecisions(current: ReadonlySet<string>, decisions: readonly AiMergeDecision[]): Set<string> {
  const next = new Set(current)
  for (const decision of decisions) {
    if (decision.apply) next.add(decision.id)
    else next.delete(decision.id)
  }
  return next
}

export function cacheAiMergeDecisions(
  cache: readonly AiMergeCacheEntry[],
  plan: AiMergePlan,
  decisions: readonly AiMergeDecision[],
): AiMergeCacheEntry[] {
  const items = new Map(plan.pendingItems.map((item) => [item.id, item]))
  const replaced = new Set(decisions.map((decision) => decision.id))
  const retained = cache.filter((entry) => !replaced.has(entry.itemId))
  const next = decisions.flatMap((decision) => {
    const item = items.get(decision.id)
    if (!item) return []
    return [
      {
        itemId: item.id,
        itemFingerprint: item.fingerprint,
        apply: decision.apply,
        confidence: decision.confidence,
        reasonCode: decision.reasonCode,
      } satisfies AiMergeCacheEntry,
    ]
  })
  return [...retained, ...next].slice(-250)
}
