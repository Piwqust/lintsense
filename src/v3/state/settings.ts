// V3 settings: the reduced, non-secret slice the AI-native flow needs, plus a
// migration that reads a previously-persisted (manager-era) settings object and
// keeps only the allowed fields. Provider API keys are never part of this shape
// — they live in session memory only.

import type { PluginSettings, ScanScope } from '../../shared/types'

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
}

export const DEFAULT_V3_SETTINGS: V3Settings = {
  lastScope: 'page',
  provider: 'copy-paste',
  model: '',
  locale: 'en',
  theme: 'system',
  rebindLayers: true,
}

/** Build V3 settings from a persisted (possibly manager-era) payload, discarding
 *  every field V3 doesn't use. Unknown/invalid values fall back to defaults so a
 *  stale stored object can never corrupt the new UI. */
export function migrateSettings(persisted: Partial<PluginSettings> | null | undefined): V3Settings {
  if (!persisted) return { ...DEFAULT_V3_SETTINGS }
  const provider: V3Provider = String(persisted.provider) === 'cerebras' ? 'cerebras' : 'copy-paste'
  return {
    lastScope: DEFAULT_V3_SETTINGS.lastScope,
    provider,
    model: persisted.models?.cerebras?.trim() ?? '',
    locale: persisted.locale === 'ru' ? 'ru' : 'en',
    theme: DEFAULT_V3_SETTINGS.theme,
    rebindLayers: persisted.rebindLayers ?? DEFAULT_V3_SETTINGS.rebindLayers,
  }
}
