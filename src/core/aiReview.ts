import { semanticRoleCandidates } from './naming'
import type { AiReviewCacheEntry, DesignSystem, Inventory, SemanticColor, TokenPolicy } from '../shared/types'

export interface AiReviewItem {
  id: string
  fingerprint: string
  currentRole: string
  value: string
  usage: number
  contexts: string[]
  allowedRoles: string[]
}

export interface AiReviewDecision {
  id: string
  action: 'keep' | 'assign'
  target?: string
  confidence: number
  reasonCode: string
}

export interface AiReviewPlan {
  policyFingerprint: string
  allItems: AiReviewItem[]
  pendingItems: AiReviewItem[]
  cachedDecisions: AiReviewDecision[]
}

export type AiReviewParseResult = { ok: true; decisions: AiReviewDecision[] } | { ok: false; errors: string[] }

const GENERIC_PREFIXES = new Set(['palette', 'decorative', 'accent'])

function hashString(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function rolePrefix(role: string): string {
  return role.split('/')[0]?.toLowerCase() ?? ''
}

function contextsFor(role: SemanticColor, system: DesignSystem, inventory: Inventory): string[] {
  const primitive = system.colorPrimitives.find((item) => item.name === role.alias)
  const sourceIds = new Set(primitive?.fromIds ?? [])
  const contexts = inventory.colors.filter((item) => sourceIds.has(item.id)).flatMap((item) => item.contexts ?? [])
  return [...new Set(contexts)].sort().slice(0, 2)
}

function usageFor(role: SemanticColor, system: DesignSystem, inventory: Inventory): number {
  const primitive = system.colorPrimitives.find((item) => item.name === role.alias)
  const sourceIds = new Set(primitive?.fromIds ?? [])
  return inventory.colors
    .filter((item) => sourceIds.has(item.id))
    .reduce((sum, item) => sum + item.usage.fill + item.usage.stroke + item.usage.text, 0)
}

function itemForRole(role: SemanticColor, system: DesignSystem, inventory: Inventory, policy: TokenPolicy): AiReviewItem | null {
  const prefix = rolePrefix(role.name)
  const supported = policy.semanticPrefixes.includes(prefix)
  if (supported && !GENERIC_PREFIXES.has(prefix)) return null
  const contexts = contextsFor(role, system, inventory)
  const allowedRoles = semanticRoleCandidates(role.name, contexts)
    .filter((candidate) => policy.semanticPrefixes.includes(rolePrefix(candidate)))
    .filter((candidate) => candidate !== role.name)
    .slice(0, 5)
  if (allowedRoles.length === 0) return null
  const value = system.colorPrimitives.find((item) => item.name === role.alias)?.value ?? ''
  const usage = usageFor(role, system, inventory)
  const evidence = { currentRole: role.name, value, usage, contexts, allowedRoles }
  return {
    id: `semantic:${role.name}`,
    fingerprint: `ai-item-v1-${hashString(JSON.stringify(evidence))}`,
    currentRole: role.name,
    value,
    usage,
    contexts,
    allowedRoles,
  }
}

function fingerprintAiReviewPolicy(policy: TokenPolicy): string {
  const semanticPrefixes = [...new Set(policy.semanticPrefixes.map((item) => item.trim().toLowerCase()).filter(Boolean))].sort()
  return `ai-policy-v1-${hashString(JSON.stringify({ enforceSemanticVocabulary: policy.enforceSemanticVocabulary, semanticPrefixes }))}`
}

function cachedDecision(item: AiReviewItem, policyFingerprint: string, cache: readonly AiReviewCacheEntry[]): AiReviewDecision | null {
  const entry = cache.find(
    (candidate) =>
      candidate.itemId === item.id && candidate.itemFingerprint === item.fingerprint && candidate.policyFingerprint === policyFingerprint,
  )
  if (!entry) return null
  if (entry.action === 'assign' && (!entry.target || !item.allowedRoles.includes(entry.target))) return null
  return {
    id: item.id,
    action: entry.action,
    ...(entry.target ? { target: entry.target } : {}),
    confidence: entry.confidence,
    reasonCode: entry.reasonCode,
  }
}

export function buildAiReviewPlan(
  system: DesignSystem,
  inventory: Inventory,
  policy: TokenPolicy,
  cache: readonly AiReviewCacheEntry[] = [],
  maxItems = 24,
): AiReviewPlan {
  const policyFingerprint = fingerprintAiReviewPolicy(policy)
  const allItems = system.semanticColors
    .map((role) => itemForRole(role, system, inventory, policy))
    .filter((item): item is AiReviewItem => item !== null)
    .sort((a, b) => b.usage - a.usage || a.id.localeCompare(b.id))
    .slice(0, Math.max(1, maxItems))
  const cachedDecisions: AiReviewDecision[] = []
  const pendingItems: AiReviewItem[] = []
  for (const item of allItems) {
    const decision = cachedDecision(item, policyFingerprint, cache)
    if (decision) cachedDecisions.push(decision)
    else pendingItems.push(item)
  }
  return { policyFingerprint, allItems, pendingItems, cachedDecisions }
}

export function buildAiReviewPrompt(plan: AiReviewPlan): string {
  return `You classify ambiguous design-system semantic color roles. Return ONLY minified JSON. Choose only from allowedRoles, or keep the current role. Do not invent names. Schema: {"decisions":[{"id":"semantic:role","action":"keep"|"assign","target":"allowed/role only when assign","confidence":0..1,"reasonCode":"lowercase-kebab-code"}]}. Input: ${JSON.stringify(
    {
      policyFingerprint: plan.policyFingerprint,
      items: plan.pendingItems.map(({ id, currentRole, value, usage, contexts, allowedRoles }) => ({
        id,
        currentRole,
        value,
        usage,
        contexts,
        allowedRoles,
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

export function parseAiReviewResponse(text: string, plan: AiReviewPlan): AiReviewParseResult {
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
  const decisions: AiReviewDecision[] = []
  const errors: string[] = []
  for (const [index, raw] of (parsed as { decisions: unknown[] }).decisions.entries()) {
    if (typeof raw !== 'object' || raw === null) {
      errors.push(`decisions[${index}] must be an object.`)
      continue
    }
    const decision = raw as Record<string, unknown>
    const id = typeof decision.id === 'string' ? decision.id : ''
    const item = items.get(id)
    if (!item || seen.has(id)) {
      errors.push(`decisions[${index}] references an unknown or duplicate id.`)
      continue
    }
    seen.add(id)
    const action = decision.action
    const confidence = decision.confidence
    const reasonCode = decision.reasonCode
    if (action !== 'keep' && action !== 'assign') {
      errors.push(`decisions[${index}].action is invalid.`)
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
    const target = typeof decision.target === 'string' ? decision.target : undefined
    if (action === 'assign' && (!target || !item.allowedRoles.includes(target))) {
      errors.push(`decisions[${index}].target is not allowed.`)
      continue
    }
    decisions.push({ id, action, ...(target ? { target } : {}), confidence, reasonCode })
  }
  return errors.length ? { ok: false, errors } : { ok: true, decisions }
}

export function cacheAiReviewDecisions(
  cache: readonly AiReviewCacheEntry[],
  plan: AiReviewPlan,
  decisions: readonly AiReviewDecision[],
): AiReviewCacheEntry[] {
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
        policyFingerprint: plan.policyFingerprint,
        action: decision.action,
        ...(decision.target ? { target: decision.target } : {}),
        confidence: decision.confidence,
        reasonCode: decision.reasonCode,
      } satisfies AiReviewCacheEntry,
    ]
  })
  return [...retained, ...next].slice(-250)
}
