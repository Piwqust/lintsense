// V3 settings: the reduced, non-secret slice the AI-native flow needs, plus a
// migration that reads a previously-persisted (manager-era) settings object and
// keeps only the allowed fields. Provider API keys are never part of this shape
// — they live in session memory only.

import type { KeyColors, PluginSettings, ScanScope } from '../../shared/types'
import { DEFAULT_NAMING, NEUTRAL_FAMILIES, type Scale } from '../../core/naming'

/** How the AI is reached. Copy-paste is the no-key path; Cerebras is the
 *  required live provider. Other providers arrive later as optional adapters. */
export type V3Provider = 'copy-paste' | 'cerebras'

export interface V3Settings {
  lastScope: ScanScope
  provider: V3Provider
  /** Optional model override for the live provider. Empty = provider default. */
  model: string
  locale: 'en' | 'ru'
  theme: 'system' | 'light' | 'dark'
  /** Rebind matching layers to the new tokens on Apply. */
  rebindLayers: boolean
  /** Color-step scale the AI is asked to name on (Tailwind / numeric / Radix). */
  scale: Scale
  /** What to call the gray ramp (neutral / gray / slate / zinc / stone). */
  neutralFamily: string
  /** Free-text naming rules folded into the prompt (capped). */
  customRules: string
  /** Authoritative key colors that override the AI's role guesses. */
  keyColors: KeyColors
  /** Snap font sizes onto the Designer UI ramp (12/14/16/18/20/24/28/32/40/48)
   *  so the system never carries off-scale sizes like 15/17/19. */
  snapSizes: boolean
  /** Correct a color's semantic role from where it actually sits when the AI
   *  mislabels it (a text color named "background", and the reverse). */
  correctRoles: boolean
}

export const DEFAULT_V3_SETTINGS: V3Settings = {
  lastScope: 'page',
  provider: 'copy-paste',
  model: '',
  locale: 'en',
  theme: 'system',
  rebindLayers: true,
  scale: DEFAULT_NAMING.scale,
  neutralFamily: DEFAULT_NAMING.neutralFamily,
  customRules: '',
  keyColors: {},
  snapSizes: true,
  correctRoles: true,
}

const SCALES: Scale[] = ['tailwind', 'numeric', 'radix']
const isScale = (value: unknown): value is Scale => typeof value === 'string' && (SCALES as string[]).includes(value)
const isNeutralFamily = (value: unknown): value is string =>
  typeof value === 'string' && (NEUTRAL_FAMILIES as readonly string[]).includes(value)

/** Build V3 settings from a persisted (possibly manager-era) payload, discarding
 *  every field V3 doesn't use. Unknown/invalid values fall back to defaults so a
 *  stale stored object can never corrupt the new UI. */
export function migrateSettings(persisted: Partial<PluginSettings> | null | undefined): V3Settings {
  if (!persisted) return { ...DEFAULT_V3_SETTINGS, keyColors: {} }
  const provider: V3Provider = String(persisted.provider) === 'cerebras' ? 'cerebras' : 'copy-paste'
  return {
    lastScope: DEFAULT_V3_SETTINGS.lastScope,
    provider,
    model: persisted.models?.cerebras?.trim() ?? '',
    locale: persisted.locale === 'ru' ? 'ru' : 'en',
    theme: persisted.theme === 'light' || persisted.theme === 'dark' ? persisted.theme : 'system',
    rebindLayers: persisted.rebindLayers ?? DEFAULT_V3_SETTINGS.rebindLayers,
    scale: isScale(persisted.scale) ? persisted.scale : DEFAULT_V3_SETTINGS.scale,
    neutralFamily: isNeutralFamily(persisted.neutralFamily) ? persisted.neutralFamily : DEFAULT_V3_SETTINGS.neutralFamily,
    customRules: typeof persisted.customRules === 'string' ? persisted.customRules.slice(0, 1000) : '',
    keyColors: sanitizeKeyColors(persisted.keyColors),
    snapSizes: typeof persisted.snapSizes === 'boolean' ? persisted.snapSizes : DEFAULT_V3_SETTINGS.snapSizes,
    correctRoles: typeof persisted.correctRoles === 'boolean' ? persisted.correctRoles : DEFAULT_V3_SETTINGS.correctRoles,
  }
}

function sanitizeKeyColors(value: KeyColors | undefined): KeyColors {
  const out: KeyColors = {}
  if (!value || typeof value !== 'object') return out
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : undefined)
  if (hex(value.brand)) out.brand = value.brand
  if (hex(value.background)) out.background = value.background
  if (hex(value.text)) out.text = value.text
  return out
}

/** Project V3 settings back to the persisted, non-secret PluginSettings shape.
 *  The live model is stored under `cerebras` (the only live provider today), so it
 *  round-trips through migrateSettings regardless of the active provider. */
export function toPluginSettings(settings: V3Settings): PluginSettings {
  return {
    provider: settings.provider,
    models: settings.model.trim() ? { cerebras: settings.model.trim() } : {},
    locale: settings.locale,
    rebindLayers: settings.rebindLayers,
    theme: settings.theme,
    scale: settings.scale,
    neutralFamily: settings.neutralFamily,
    customRules: settings.customRules.trim() || undefined,
    keyColors: Object.keys(settings.keyColors).length ? settings.keyColors : undefined,
    snapSizes: settings.snapSizes,
    correctRoles: settings.correctRoles,
  }
}
