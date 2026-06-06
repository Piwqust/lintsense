// EN/RU localization for the UI. makeT(locale) returns a translator that also
// supports {placeholder} interpolation for strings that embed counts.

export type Locale = 'en' | 'ru'

const dict = {
  // pipeline
  scan: { en: 'Scan page', ru: 'Сканировать' },
  scanning: { en: 'Scanning…', ru: 'Сканирование…' },
  rescan: { en: 'Rescan', ru: 'Пересканировать' },
  extracted: { en: 'Extracted', ru: 'Извлечено' },
  merges: { en: 'Merges', ru: 'Слияния' },
  colors: { en: 'Colors', ru: 'Цвета' },
  typography: { en: 'Typography', ru: 'Типографика' },
  generateAI: { en: 'Generate with AI', ru: 'Сгенерировать с ИИ' },
  quick: { en: 'Quick generate', ru: 'Быстрая генерация' },
  back: { en: 'Back', ru: 'Назад' },
  apply: { en: 'Apply to file', ru: 'Применить' },
  applying: { en: 'Applying…', ru: 'Применение…' },
  copyPrompt: { en: 'Copy prompt', ru: 'Копировать промпт' },
  parse: { en: 'Parse response', ru: 'Разобрать ответ' },
  copyDtcg: { en: 'Copy DTCG', ru: 'Копировать DTCG' },
  done: { en: 'Done', ru: 'Готово' },
  semantic: { en: 'Semantic', ru: 'Семантика' },
  primitives: { en: 'Primitives', ru: 'Примитивы' },
  type: { en: 'Type', ru: 'Шрифты' },
  settings: { en: 'Settings', ru: 'Настройки' },

  // step rail
  stepScan: { en: 'Scan', ru: 'Скан' },
  stepReview: { en: 'Review', ru: 'Обзор' },
  stepGenerate: { en: 'Generate', ru: 'Генерация' },
  stepApply: { en: 'Apply', ru: 'Применить' },

  // landing
  landingTitle: { en: 'Build a design system from this page', ru: 'Дизайн-система из этой страницы' },
  landingBody: {
    en: 'LintSense scans your colors and typography, clusters near-duplicates, and generates Figma variables and styles.',
    ru: 'LintSense сканирует цвета и шрифты, объединяет дубликаты и создаёт переменные и стили Figma.',
  },
  scopePage: { en: 'Whole page', ru: 'Вся страница' },
  scopeSelection: { en: 'Selection', ru: 'Выделение' },

  // empty state
  emptyTitle: { en: 'Nothing to systematize', ru: 'Нечего систематизировать' },
  emptyBody: {
    en: 'No colors or text were found in this scope. Try selecting some layers or scanning the whole page.',
    ru: 'В этой области не найдено цветов и текста. Выделите слои или просканируйте всю страницу.',
  },

  // counts / summaries
  textCount: { en: 'text', ru: 'текст' },
  extractSummary: {
    en: '{page} · {colors} colors · {type} text · {merges} merges',
    ru: '{page} · цветов: {colors} · текста: {type} · слияний: {merges}',
  },
  systemSummary: {
    en: '{prim} primitives · {sem} semantic · {text} text',
    ru: 'примитивов: {prim} · семантика: {sem} · текст: {text}',
  },
  doneSummary: {
    en: 'Created {v} variables, {p} color styles, {t} text styles.',
    ru: 'Создано: переменных — {v}, цветовых стилей — {p}, текстовых стилей — {t}.',
  },
  doneRebound: {
    en: 'Rebound {c} layer colors and {t} text ranges.',
    ru: 'Перепривязано: цветов слоёв — {c}, текстовых диапазонов — {t}.',
  },
  noMerges: { en: 'No near-duplicate tokens found.', ru: 'Дубликатов не найдено.' },
  pasteHere: { en: "Paste the AI's JSON response here…", ru: 'Вставьте JSON-ответ ИИ…' },

  // AI step
  prompt: { en: 'Prompt', ru: 'Промпт' },
  promptHint: { en: 'Copy into any AI chat, then paste the JSON reply below.', ru: 'Скопируйте в любой ИИ-чат, затем вставьте JSON-ответ ниже.' },
  response: { en: 'Response', ru: 'Ответ' },

  // settings sheet
  secGeneration: { en: 'Generation', ru: 'Генерация' },
  secAiProvider: { en: 'AI provider', ru: 'AI-провайдер' },
  secNamingRules: { en: 'Naming rules', ru: 'Правила именования' },
  secPreferences: { en: 'Preferences', ru: 'Предпочтения' },
  colorScale: { en: 'Color scale', ru: 'Цветовая шкала' },
  mergeDeltaELabel: { en: 'Merge ΔE', ru: 'Слияние ΔE' },
  semanticTokens: { en: 'Semantic tokens', ru: 'Семантические токены' },
  hidePrimitivesLabel: { en: 'Hide primitives', ru: 'Скрыть примитивы' },
  applyToLayers: { en: 'Apply to layers', ru: 'Применить к слоям' },
  applyToLayersHint: {
    en: 'Rebinds near-matching layer colors and text to the new tokens. A loose ΔE can shift some colors slightly.',
    ru: 'Перепривязывает близкие цвета и текст слоёв к новым токенам. Большой ΔE может слегка сместить цвета.',
  },
  providerLabel: { en: 'Provider', ru: 'Провайдер' },
  apiKeyLabel: { en: 'API key', ru: 'API-ключ' },
  modelLabel: { en: 'Model', ru: 'Модель' },
  temperatureLabel: { en: 'Temperature', ru: 'Температура' },
  providerHint: {
    en: 'Copy-paste runs now — no key needed. Other providers are saved for an upcoming release.',
    ru: 'Копипаст работает сейчас — ключ не нужен. Остальные провайдеры сохраняются для будущего релиза.',
  },
  namingRulesPlaceholder: { en: 'e.g. prefix brand colors with “brand-”…', ru: 'напр. добавлять префикс «brand-» к фирменным цветам…' },
  language: { en: 'Language', ru: 'Язык' },
  devMode: { en: 'Developer mode', ru: 'Режим разработчика' },
  reset: { en: 'Reset', ru: 'Сбросить' },
  copySettings: { en: 'Copy settings JSON', ru: 'Скопировать настройки (JSON)' },
  scaleTailwind: { en: 'Tailwind 50–950', ru: 'Tailwind 50–950' },
  scaleRadix: { en: 'Radix 1–12 (soon)', ru: 'Radix 1–12 (скоро)' },
  provCopyPaste: { en: 'Copy-paste', ru: 'Копипаст' },
  provLocal: { en: 'Local (Ollama)', ru: 'Локально (Ollama)' },
} as const

export type StringKey = keyof typeof dict

export type Translator = (key: StringKey, params?: Record<string, string | number>) => string

export function makeT(locale: Locale): Translator {
  return (key, params) => {
    let s: string = dict[key][locale]
    if (params) {
      for (const k of Object.keys(params)) s = s.replace(`{${k}}`, String(params[k]))
    }
    return s
  }
}
