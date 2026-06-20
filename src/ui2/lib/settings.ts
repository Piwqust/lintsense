// Shared settings defaults + redaction for the 2.5 UI. Credentials are never
// part of persisted settings, so redaction only deep-copies the non-secret
// structure. Lifted unchanged from the retired UI (logic, not visual).

import { DEFAULT_TOKEN_POLICY } from '../../core/policy'
import type { PluginSettings } from '../../shared/types'

export const DEFAULTS: PluginSettings = {
  scale: 'tailwind',
  neutralFamily: 'neutral',
  mergeDeltaE: 2,
  semantic: true,
  hidePrimitives: true,
  rebindLayers: true,
  createStyles: false,
  themeMode: 'single',
  customRules: '',
  provider: 'copy-paste',
  models: {},
  baseUrl: 'http://localhost:11434',
  temp: '0.5',
  devMode: false,
  locale: 'en',
  lastColors: 0,
  lastType: 0,
  policy: DEFAULT_TOKEN_POLICY,
  deviationResolutions: [],
  aiReviewCache: [],
  aiMergeCache: [],
}

/** Settings safe to put on the clipboard — never includes any API key. */
export function redactSettings(settings: PluginSettings): PluginSettings {
  return {
    ...settings,
    models: { ...settings.models },
    policy: {
      ...settings.policy,
      semanticPrefixes: [...settings.policy.semanticPrefixes],
      exceptions: settings.policy.exceptions.map((item) => ({ ...item })),
    },
    deviationResolutions: settings.deviationResolutions.map((item) => ({ ...item })),
    aiReviewCache: settings.aiReviewCache.map((item) => ({ ...item })),
    aiMergeCache: settings.aiMergeCache.map((item) => ({ ...item })),
  }
}
