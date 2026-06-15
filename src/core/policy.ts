import type { DesignSystem, PolicyException, PolicyFinding, PolicyReport, PolicyRuleCode, TokenPolicy } from '../shared/types'

export const DEFAULT_SEMANTIC_PREFIXES = [
  'background',
  'surface',
  'text',
  'border',
  'brand',
  'feedback',
  'icon',
  'action',
  'focus',
  'accent',
  'decorative',
  'palette',
  'overlay',
] as const

export const DEFAULT_TOKEN_POLICY: TokenPolicy = {
  version: 1,
  maxColorPrimitives: 32,
  maxSemanticRoles: 36,
  maxTextStyles: 18,
  maxColorStepsPerFamily: 12,
  enforceSemanticVocabulary: true,
  semanticPrefixes: [...DEFAULT_SEMANTIC_PREFIXES],
  exceptions: [],
}

function normalizedPolicy(policy: TokenPolicy): TokenPolicy {
  const prefixes = [...new Set(policy.semanticPrefixes.map((item) => item.trim().toLowerCase()).filter(Boolean))].sort()
  const exceptions = policy.exceptions
    .filter((item) => item.reason.trim().length > 0)
    .map((item) => ({ ...item, reason: item.reason.trim() }))
    .sort((a, b) => a.id.localeCompare(b.id))
  return {
    version: 1,
    maxColorPrimitives: Math.max(1, Math.round(policy.maxColorPrimitives)),
    maxSemanticRoles: Math.max(1, Math.round(policy.maxSemanticRoles)),
    maxTextStyles: Math.max(1, Math.round(policy.maxTextStyles)),
    maxColorStepsPerFamily: Math.max(1, Math.round(policy.maxColorStepsPerFamily)),
    enforceSemanticVocabulary: policy.enforceSemanticVocabulary,
    semanticPrefixes: prefixes,
    exceptions,
  }
}

function hashString(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function fingerprintTokenPolicy(policy: TokenPolicy): string {
  return `policy-v1-${hashString(JSON.stringify(normalizedPolicy(policy)))}`
}

export function policyExceptionId(rule: PolicyRuleCode, target: string): string {
  return `${rule}:${target}`
}

export function addPolicyException(policy: TokenPolicy, rule: PolicyRuleCode, target: string, reason: string): TokenPolicy {
  const trimmedReason = reason.trim()
  if (!trimmedReason) return policy
  const id = policyExceptionId(rule, target)
  const exception: PolicyException = { id, rule, target, reason: trimmedReason }
  return {
    ...policy,
    exceptions: [...policy.exceptions.filter((item) => item.id !== id), exception],
  }
}

export function removePolicyException(policy: TokenPolicy, id: string): TokenPolicy {
  return { ...policy, exceptions: policy.exceptions.filter((item) => item.id !== id) }
}

function familyOf(name: string): string {
  return name.split('/')[0]?.trim().toLowerCase() || 'ungrouped'
}

function exceptionFor(policy: TokenPolicy, rule: PolicyRuleCode, target: string): PolicyException | undefined {
  return policy.exceptions.find((item) => item.rule === rule && item.target === target)
}

function finding(policy: TokenPolicy, rule: PolicyRuleCode, target: string, message: string): PolicyFinding {
  const exception = exceptionFor(policy, rule, target)
  return {
    id: policyExceptionId(rule, target),
    rule,
    target,
    level: exception ? 'info' : 'warn',
    message,
    excepted: !!exception,
    ...(exception ? { exceptionReason: exception.reason } : {}),
  }
}

export function evaluateTokenPolicy(system: DesignSystem, inputPolicy: TokenPolicy = DEFAULT_TOKEN_POLICY): PolicyReport {
  const policy = normalizedPolicy(inputPolicy)
  const findings: PolicyFinding[] = []
  const colorCount = system.colorPrimitives.length
  const semanticCount = system.semanticColors.length
  const textCount = system.textTokens.length

  if (colorCount > policy.maxColorPrimitives) {
    findings.push(
      finding(
        policy,
        'color-budget',
        'color-primitives',
        `${colorCount} color primitives exceed the policy limit of ${policy.maxColorPrimitives}.`,
      ),
    )
  }
  if (semanticCount > policy.maxSemanticRoles) {
    findings.push(
      finding(
        policy,
        'semantic-budget',
        'semantic-roles',
        `${semanticCount} semantic roles exceed the policy limit of ${policy.maxSemanticRoles}.`,
      ),
    )
  }
  if (textCount > policy.maxTextStyles) {
    findings.push(
      finding(policy, 'text-style-budget', 'text-styles', `${textCount} text styles exceed the policy limit of ${policy.maxTextStyles}.`),
    )
  }

  const families = new Map<string, number>()
  for (const primitive of system.colorPrimitives) {
    const family = familyOf(primitive.name)
    families.set(family, (families.get(family) ?? 0) + 1)
  }
  const sortedFamilies = [...families.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  for (const [family, count] of sortedFamilies) {
    if (count <= policy.maxColorStepsPerFamily) continue
    findings.push(
      finding(
        policy,
        'color-family-budget',
        family,
        `Color family "${family}" has ${count} steps; the policy limit is ${policy.maxColorStepsPerFamily}.`,
      ),
    )
  }

  let unsupportedSemanticRoles = 0
  if (policy.enforceSemanticVocabulary) {
    const allowed = new Set(policy.semanticPrefixes)
    for (const role of system.semanticColors) {
      const prefix = familyOf(role.name)
      if (allowed.has(prefix)) continue
      unsupportedSemanticRoles++
      findings.push(finding(policy, 'semantic-vocabulary', role.name, `Semantic role "${role.name}" uses unsupported prefix "${prefix}".`))
    }
  }

  const largest = sortedFamilies[0]
  return {
    policyVersion: 1,
    fingerprint: fingerprintTokenPolicy(policy),
    metrics: {
      colorPrimitives: { count: colorCount, limit: policy.maxColorPrimitives },
      semanticRoles: { count: semanticCount, limit: policy.maxSemanticRoles },
      textStyles: { count: textCount, limit: policy.maxTextStyles },
      largestColorFamily: {
        family: largest?.[0] ?? null,
        count: largest?.[1] ?? 0,
        limit: policy.maxColorStepsPerFamily,
      },
      unsupportedSemanticRoles,
      activeExceptions: findings.filter((item) => item.excepted).length,
    },
    findings,
  }
}
