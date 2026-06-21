// V3 settings persistence + prompt threading. Settings flow: the sandbox sanitizes
// the stored object (sanitizePersistedSettings), the UI migrates it into V3Settings
// (migrateSettings), edits project back through toPluginSettings, and the naming
// knobs reach the model via buildSystemPrompt. These checks pin that round-trip and
// the validation boundary that keeps a stale/hostile stored object from leaking in.

import { DEFAULT_V3_SETTINGS, migrateSettings, toPluginSettings } from '../src/v3/state/settings'
import { sanitizePersistedSettings } from '../src/shared/types'
import { buildSystemPrompt } from '../src/v3/ai/prompt'
import type { Inventory } from '../src/shared/types'

const inv: Inventory = {
  meta: { pageName: 'Demo', nodesScanned: 1, scope: 'page' },
  colors: [{ id: 'c0', hex: '#2d6cdf', opacity: 1, usage: { fill: 5, stroke: 0, text: 0 }, samples: [] }],
  type: [],
}

export function runV3SettingsChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  // Nothing stored -> documented defaults.
  const d = migrateSettings(null)
  check('v3 settings: defaults to tailwind / neutral', d.scale === 'tailwind' && d.neutralFamily === DEFAULT_V3_SETTINGS.neutralFamily)
  check('v3 settings: defaults to empty rules + key colors', d.customRules === '' && Object.keys(d.keyColors).length === 0)
  check('v3 settings: cleanup toggles default on', d.snapSizes === true && d.correctRoles === true)

  // A full, valid stored object round-trips through sanitize + migrate.
  const clean = sanitizePersistedSettings({
    provider: 'cerebras',
    models: { cerebras: 'gpt-5.5' },
    locale: 'en',
    rebindLayers: false,
    theme: 'dark',
    scale: 'radix',
    neutralFamily: 'slate',
    customRules: 'Keep names short.',
    keyColors: { brand: '#2D6CDF', background: '#FFFFFF', text: '#111111' },
    snapSizes: false,
    correctRoles: false,
  })!
  const m = migrateSettings(clean)
  check('v3 settings: migrates the live model', m.provider === 'cerebras' && m.model === 'gpt-5.5')
  check('v3 settings: migrates scale + neutral family', m.scale === 'radix' && m.neutralFamily === 'slate')
  check('v3 settings: migrates theme + rebind', m.theme === 'dark' && m.rebindLayers === false)
  check('v3 settings: migrates valid key colors', m.keyColors.brand === '#2D6CDF' && m.keyColors.text === '#111111')
  check('v3 settings: migrates the cleanup toggles', m.snapSizes === false && m.correctRoles === false)

  // Invalid values are rejected at the sanitize boundary (never reach the UI).
  const dirty = sanitizePersistedSettings({
    provider: 'x',
    scale: 'bogus',
    neutralFamily: 'purple',
    keyColors: { brand: 'red' },
    theme: 'neon',
  })
  check('v3 settings: rejects a bad scale', !(dirty && 'scale' in dirty))
  check('v3 settings: rejects a bad neutral family', !(dirty && 'neutralFamily' in dirty))
  check('v3 settings: rejects a non-hex key color', !(dirty && dirty.keyColors))
  check('v3 settings: rejects a bad theme', !(dirty && 'theme' in dirty))

  // Projecting back is lossless for valid data, with the model under `cerebras`.
  const back = toPluginSettings(m)
  check('v3 settings: projects the model under cerebras', back.models.cerebras === 'gpt-5.5')
  check('v3 settings: projects scale/neutral/theme', back.scale === 'radix' && back.neutralFamily === 'slate' && back.theme === 'dark')
  check('v3 settings: projects key colors', !!back.keyColors && back.keyColors.brand === '#2D6CDF')
  check('v3 settings: projects the cleanup toggles', back.snapSizes === false && back.correctRoles === false)

  // The knobs actually reach the model: scale vocabulary, neutral family, the free
  // text rule, and the authoritative key-color line all appear in the prompt.
  const prompt = buildSystemPrompt(inv, [], {
    naming: { scale: 'radix', neutralFamily: 'slate' },
    customRules: 'Use plain English.',
    keyColors: { brand: '#2d6cdf' },
  })
  check('v3 settings: prompt honors the radix scale', /Radix steps/.test(prompt))
  check('v3 settings: prompt honors the neutral family', /slate/.test(prompt))
  check('v3 settings: prompt includes the custom rule', /Use plain English\./.test(prompt))
  check('v3 settings: prompt includes the key color', /#2d6cdf/.test(prompt) && /KEY COLORS/.test(prompt))

  // The default (no-knob) prompt stays Tailwind, so existing behavior is unchanged.
  check('v3 settings: a knob-free prompt stays Tailwind', /Tailwind steps/.test(buildSystemPrompt(inv, [])))
}
