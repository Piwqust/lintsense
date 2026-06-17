// Provider list + model-preference writer shared by the Settings sheet and the
// AI-generate overlay. Provider model choices are non-secret preferences kept in
// persisted settings; credentials never live here (they stay in session memory).

import { PROVIDER_CAPABILITIES, type LiveProvider } from '../core/ai'
import type { PluginSettings, Provider } from '../shared/types'

export const PROVIDERS = Object.keys(PROVIDER_CAPABILITIES) as Provider[]

export function writeProviderModel(
  settings: PluginSettings,
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void,
  provider: LiveProvider,
  value: string,
) {
  const next = { ...settings.models, [provider]: value }
  set('models', next)
}
