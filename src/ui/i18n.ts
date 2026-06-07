// EN/RU localization for the UI. makeT(locale) returns a translator that also
// supports {placeholder} interpolation for strings that embed counts.

export type Locale = 'en' | 'ru'

const dict = {
  // chrome
  settings: { en: 'Settings', ru: 'Настройки' },
  rescan: { en: 'Start over', ru: 'Заново' },
  back: { en: 'Back', ru: 'Назад' },

  // step rail
  stepScan: { en: 'Scan', ru: 'Скан' },
  stepReview: { en: 'Review', ru: 'Обзор' },
  stepGenerate: { en: 'Generate', ru: 'Генерация' },
  stepRefine: { en: 'Refine', ru: 'Правка' },

  // 1. scan / landing
  landingTitle: { en: 'Build a design system from this page', ru: 'Дизайн-система из этой страницы' },
  landingBody: {
    en: 'Scan your colors and typography, cluster near-duplicates, and generate Figma variables and styles with AI.',
    ru: 'Сканируйте цвета и шрифты, объединяйте дубликаты и создавайте переменные и стили Figma с ИИ.',
  },
  scopePage: { en: 'Page', ru: 'Страница' },
  scopeSelection: { en: 'Selection', ru: 'Выделение' },
  scopeFile: { en: 'File', ru: 'Файл' },
  wholePageHint: { en: 'Scans every visible layer on the page', ru: 'Сканирует все видимые слои страницы' },
  fileHint: { en: 'Scans every page in the file', ru: 'Сканирует все страницы файла' },
  selectionEmpty: { en: 'Selection is empty — pick some layers', ru: 'Ничего не выделено — выберите слои' },
  selectionCount: { en: '{n} layer(s) selected', ru: 'выделено слоёв: {n}' },
  lastRun: { en: 'Last scan: {c} colors · {t} text', ru: 'Последний скан: цветов {c} · текста {t}' },
  scan: { en: 'Scan page', ru: 'Сканировать' },
  scanning: { en: 'Scanning…', ru: 'Сканирование…' },

  // empty state
  emptyTitle: { en: 'Nothing to systematize', ru: 'Нечего систематизировать' },
  emptyBody: {
    en: 'No colors or text were found in this scope. Try selecting some layers or scanning the whole page.',
    ru: 'В этой области не найдено цветов и текста. Выделите слои или просканируйте всю страницу.',
  },

  // 2. review
  reviewCounts: { en: '{colors} colors · {type} text styles', ru: 'цветов: {colors} · текстовых стилей: {type}' },
  willProduce: { en: 'Will produce', ru: 'Будет создано' },
  estimate: { en: '≈ {p} primitives · {s} semantic · {t} text', ru: '≈ примитивов {p} · семантики {s} · текста {t}' },
  byPage: { en: 'By page', ru: 'По страницам' },
  pageRow: { en: '{c} colors · {t} text', ru: 'цветов {c} · текста {t}' },
  colors: { en: 'Colors', ru: 'Цвета' },
  keyColors: { en: 'Key colors', ru: 'Ключевые цвета' },
  role_brand: { en: 'Brand', ru: 'Бренд' },
  role_background: { en: 'Background', ru: 'Фон' },
  role_text: { en: 'Text', ru: 'Текст' },
  keyColorsHint: { en: 'Tap a swatch below to set {role} (optional). Tap it again to clear.', ru: 'Нажмите образец ниже, чтобы задать «{role}» (необязательно). Нажмите ещё раз, чтобы снять.' },
  typography: { en: 'Typography', ru: 'Типографика' },
  merges: { en: 'Suggested merges', ru: 'Предлагаемые слияния' },
  acceptAll: { en: 'All', ru: 'Все' },
  acceptNone: { en: 'None', ru: 'Никакие' },
  noMerges: { en: 'No near-duplicate tokens found.', ru: 'Дубликатов не найдено.' },
  instantDraft: { en: 'Instant draft', ru: 'Черновик' },
  generateAI: { en: 'Generate with AI', ru: 'Сгенерировать с ИИ' },

  // 3. generate (AI)
  provider: { en: 'AI provider', ru: 'AI-провайдер' },
  live: { en: 'Live', ru: 'Активно' },
  soon: { en: 'Soon', ru: 'Скоро' },
  'prov_copy-paste': { en: 'Copy-paste', ru: 'Копипаст' },
  prov_anthropic: { en: 'Anthropic', ru: 'Anthropic' },
  prov_openai: { en: 'OpenAI', ru: 'OpenAI' },
  prov_cerebras: { en: 'Cerebras', ru: 'Cerebras' },
  prov_local: { en: 'Local', ru: 'Локально' },
  'provd_copy-paste': { en: 'Any AI chat — no key', ru: 'Любой ИИ-чат — без ключа' },
  provd_anthropic: { en: 'Claude API', ru: 'Claude API' },
  provd_openai: { en: 'GPT API', ru: 'GPT API' },
  provd_cerebras: { en: 'Fast inference', ru: 'Быстрый инференс' },
  provd_local: { en: 'Ollama / LM Studio', ru: 'Ollama / LM Studio' },
  prompt: { en: 'Prompt', ru: 'Промпт' },
  promptHint: { en: 'Copy into any AI chat, then paste the JSON reply below.', ru: 'Скопируйте в любой ИИ-чат и вставьте JSON-ответ ниже.' },
  copyPrompt: { en: 'Copy prompt', ru: 'Копировать промпт' },
  copied: { en: 'Copied', ru: 'Скопировано' },
  viewPrompt: { en: 'View prompt', ru: 'Показать промпт' },
  hidePrompt: { en: 'Hide prompt', ru: 'Скрыть промпт' },
  response: { en: 'Response', ru: 'Ответ' },
  pasteHere: { en: "Paste the AI's JSON response here…", ru: 'Вставьте JSON-ответ ИИ…' },
  validateOk: { en: 'Valid system — ready to use', ru: 'Система корректна — можно использовать' },
  validateErr: { en: '{n} issue(s) to fix', ru: 'нужно исправить: {n}' },
  useSystem: { en: 'Use system', ru: 'Применить' },
  soonTitle: { en: 'Coming soon', ru: 'Скоро' },
  soonBody: {
    en: 'Direct API generation is on the way. For now, use Copy-paste — it runs with any AI chat, no key needed.',
    ru: 'Прямая генерация через API скоро появится. Пока используйте Копипаст — он работает с любым ИИ-чатом без ключа.',
  },

  // 4. refine
  mergeSuggestions: { en: 'Merge suggestions', ru: 'Предложения по слиянию' },
  tierRecommended: { en: 'Recommended', ru: 'Рекомендуемые' },
  tierOptional: { en: 'Optional', ru: 'Опциональные' },
  swapRole: { en: 'Swap this color with another role', ru: 'Поменять цвет с другой ролью' },
  collPrimitives: { en: 'Primitives', ru: 'Примитивы' },
  collSemantic: { en: 'Semantic', ru: 'Семантика' },
  collSemanticSub: { en: '{c} color · {t} text', ru: 'цвет {c} · текст {t}' },
  hidden: { en: 'hidden collection', ru: 'скрытая коллекция' },
  visible: { en: 'visible collection', ru: 'видимая коллекция' },
  semantic: { en: 'Semantic', ru: 'Семантика' },
  primitives: { en: 'Colors', ru: 'Цвета' },
  type: { en: 'Type', ru: 'Шрифты' },
  noSemantic: { en: 'Semantic tokens are turned off in Settings.', ru: 'Семантические токены отключены в настройках.' },
  primitivesHint: { en: 'Raw color values, named on the Tailwind scale.', ru: 'Сырые значения цветов по шкале Tailwind.' },
  exportDtcg: { en: 'Export DTCG', ru: 'Экспорт DTCG' },
  applyTitle: { en: 'Apply', ru: 'Применение' },
  willCreate: { en: 'Will create', ru: 'Будет создано' },
  createCounts: { en: '≈ {v} primitives · {s} semantic · {x} text', ru: '≈ примитивов {v} · семантики {s} · текста {x}' },
  willRebind: { en: 'Will rebind', ru: 'Перепривяжет' },
  rebindCounts: { en: '≈ {c} colors · {t} text · {s} styles', ru: '≈ цветов {c} · текста {t} · стилей {s}' },
  apply: { en: 'Apply to file', ru: 'Применить' },
  applying: { en: 'Applying…', ru: 'Применение…' },
  fixIssues: { en: 'Fix {n} naming issue(s) first', ru: 'Сначала исправьте имена: {n}' },

  // 5. done
  doneTitle: { en: 'Design system applied', ru: 'Дизайн-система применена' },
  statCollections: { en: 'Collections', ru: 'Коллекции' },
  statVariables: { en: 'Variables', ru: 'Переменные' },
  statColorStyles: { en: 'Color styles', ru: 'Цветовые стили' },
  statTextStyles: { en: 'Text styles', ru: 'Текстовые стили' },
  statStylesLinked: { en: 'Styles linked to variables', ru: 'Стилей связано с переменными' },
  statRebound: { en: 'Layers rebound (color · text)', ru: 'Перепривязано (цвет · текст)' },
  revealVariables: { en: 'Find collections in Variables panel', ru: 'Открыть коллекции в панели переменных' },
  undoNote: { en: '⌘Z / Ctrl+Z undoes everything this created.', ru: '⌘Z / Ctrl+Z отменяет все изменения.' },
  errorLog: { en: 'Error log ({n})', ru: 'Журнал ошибок ({n})' },
  runAgain: { en: 'Run again', ru: 'Запустить снова' },

  // settings sheet
  secGeneration: { en: 'Generation', ru: 'Генерация' },
  secNamingRules: { en: 'Naming rules', ru: 'Правила именования' },
  secPreferences: { en: 'Preferences', ru: 'Предпочтения' },
  advanced: { en: 'Advanced', ru: 'Дополнительно' },
  colorScale: { en: 'Color scale', ru: 'Цветовая шкала' },
  mergeDeltaELabel: { en: 'Merge ΔE', ru: 'Слияние ΔE' },
  semanticTokens: { en: 'Semantic tokens', ru: 'Семантические токены' },
  hidePrimitivesLabel: { en: 'Hide primitives', ru: 'Скрыть примитивы' },
  applyToLayers: { en: 'Apply to layers', ru: 'Применить к слоям' },
  applyToLayersHint: {
    en: 'Rebinds near-matching layer colors and text to the new tokens. A loose ΔE can shift some colors slightly. Layers using a color style keep the style — the style itself is bound to a variable.',
    ru: 'Перепривязывает близкие цвета и текст слоёв к новым токенам. Большой ΔE может слегка сместить цвета. Слои со стилем сохраняют стиль — сам стиль привязывается к переменной.',
  },
  createStyles: { en: 'Create color styles', ru: 'Создавать цветовые стили' },
  createStylesHint: {
    en: 'Off by default — variables are applied directly, so a paint style per token is usually redundant. Existing styles are still bound to variables.',
    ru: 'Выключено по умолчанию — переменные применяются напрямую, поэтому стиль на каждый токен обычно лишний. Существующие стили всё равно привязываются к переменным.',
  },
  namingRulesPlaceholder: { en: 'e.g. prefix brand colors with “brand-”…', ru: 'напр. добавлять префикс «brand-» к фирменным цветам…' },
  language: { en: 'Language', ru: 'Язык' },
  devMode: { en: 'Developer mode', ru: 'Режим разработчика' },
  reset: { en: 'Reset', ru: 'Сбросить' },
  copySettings: { en: 'Copy settings JSON', ru: 'Скопировать настройки (JSON)' },
  scaleTailwind: { en: 'Tailwind 50–950', ru: 'Tailwind 50–950' },
  scaleRadix: { en: 'Radix 1–12 (soon)', ru: 'Radix 1–12 (скоро)' },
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
