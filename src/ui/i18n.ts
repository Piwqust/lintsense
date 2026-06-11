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
  keyColorsHint: { en: 'Suggested from your palette — tap a swatch to change {role}, or tap it again to clear.', ru: 'Предложено по палитре — нажмите образец, чтобы изменить «{role}», или ещё раз, чтобы снять.' },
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
  prov_gemini: { en: 'Gemini', ru: 'Gemini' },
  prov_groq: { en: 'Groq', ru: 'Groq' },
  prov_grok: { en: 'xAI Grok', ru: 'xAI Grok' },
  prov_deepseek: { en: 'DeepSeek', ru: 'DeepSeek' },
  prov_openrouter: { en: 'OpenRouter', ru: 'OpenRouter' },
  prov_local: { en: 'Local', ru: 'Локально' },
  'provd_copy-paste': { en: 'Any AI chat — no key', ru: 'Любой ИИ-чат — без ключа' },
  provd_anthropic: { en: 'Claude API · your key', ru: 'Claude API · ваш ключ' },
  provd_openai: { en: 'GPT-4o · your key', ru: 'GPT-4o · ваш ключ' },
  provd_cerebras: { en: 'Fast Llama · your key', ru: 'Быстрый Llama · ваш ключ' },
  provd_gemini: { en: 'Google Gemini · your key', ru: 'Google Gemini · ваш ключ' },
  provd_groq: { en: 'Llama via Groq · your key', ru: 'Llama через Groq · ваш ключ' },
  provd_grok: { en: 'xAI Grok · your key', ru: 'xAI Grok · ваш ключ' },
  provd_deepseek: { en: 'DeepSeek · your key', ru: 'DeepSeek · ваш ключ' },
  provd_openrouter: { en: 'Any model · your key', ru: 'Любая модель · ваш ключ' },
  provd_local: { en: 'Ollama / LM Studio', ru: 'Ollama / LM Studio' },
  // relay
  useRelay: { en: 'CORS relay', ru: 'CORS-релей' },
  useRelayLabel: { en: 'Route through local relay', ru: 'Проксировать через локальный релей' },
  relayUrl: { en: 'Relay URL', ru: 'URL релея' },
  relayHint: { en: 'Run `npx lintsense-relay` (ships in this repo) so hosted providers work from the iframe.', ru: 'Запустите `npx lintsense-relay` — иначе хостед-провайдеры заблокированы CORS в iframe Figma.' },
  // live-API controls (Anthropic + local/OpenAI-compatible)
  generate: { en: 'Generate', ru: 'Сгенерировать' },
  generating: { en: 'Generating…', ru: 'Генерация…' },
  apiKey: { en: 'API key', ru: 'API-ключ' },
  apiKeyPlaceholder: { en: 'sk-ant-…', ru: 'sk-ant-…' },
  apiKeyHint: { en: 'Stored locally on this device. Sent only to Anthropic when you generate.', ru: 'Хранится локально на устройстве. Отправляется только в Anthropic при генерации.' },
  model: { en: 'Model', ru: 'Модель' },
  baseUrl: { en: 'Server URL', ru: 'URL сервера' },
  baseUrlHint: { en: 'Your local OpenAI-compatible server. Enable CORS first — e.g. start Ollama with OLLAMA_ORIGINS="*".', ru: 'Ваш локальный OpenAI-совместимый сервер. Сначала включите CORS — напр. запустите Ollama с OLLAMA_ORIGINS="*".' },
  localModelPlaceholder: { en: 'e.g. llama3.1 or qwen2.5-coder', ru: 'напр. llama3.1 или qwen2.5-coder' },
  apiKeyOptional: { en: 'API key (optional)', ru: 'API-ключ (необязательно)' },
  apiKeyOptionalPlaceholder: { en: 'Usually blank for local servers', ru: 'Обычно не нужен для локальных серверов' },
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
  soonTitle: { en: 'Not directly callable', ru: 'Нельзя вызвать напрямую' },
  soonBody: {
    en: "Hosted OpenAI / Cerebras block calls from a plugin (CORS). Point the Local provider at any CORS-enabled OpenAI-compatible endpoint, use Anthropic with your key, or use Copy-paste.",
    ru: 'Хостинговые OpenAI / Cerebras блокируют вызовы из плагина (CORS). Укажите в провайдере «Локально» любой OpenAI-совместимый эндпоинт с CORS, используйте Anthropic со своим ключом или Копипаст.',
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
  // theme modes
  themeLabel: { en: 'Theme', ru: 'Тема' },
  themeSingle: { en: 'Single', ru: 'Одна' },
  themeLightDark: { en: 'Light + Dark', ru: 'Светлая + Тёмная' },
  modeLight: { en: 'Light', ru: 'Светлая' },
  modeDark: { en: 'Dark', ru: 'Тёмная' },
  modeEditHint: { en: 'Dark is auto-derived — switch modes to repoint or swap any role per theme.', ru: 'Тёмная выводится автоматически — переключайте режимы, чтобы переназначить или поменять роли в каждой теме.' },
  modesTwo: { en: '2 modes · Light · Dark', ru: '2 режима · Светлая · Тёмная' },
  statModes: { en: 'Modes', ru: 'Режимы' },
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
  devReport: { en: 'Developer report', ru: 'Отчёт разработчика' },
  reportHint: {
    en: 'A self-audit plus a full JSON dump of inputs, the generated system, the applied result, and a re-read of the document. Copy it to a developer to double-check the work.',
    ru: 'Самопроверка плюс полный JSON: входные данные, сгенерированная система, результат применения и перечитанный документ. Скопируйте разработчику для проверки.',
  },
  copyReport: { en: 'Copy developer report', ru: 'Скопировать отчёт' },
  auditClean: { en: 'Audit found no issues, and the re-read matches.', ru: 'Аудит не выявил проблем, перечитанные данные совпадают.' },
  auditSummary: { en: '{e} error(s) · {w} warning(s)', ru: 'ошибок: {e} · предупреждений: {w}' },
  verifyMismatch: { en: '{n} variable value(s) differ from intended (write bug?)', ru: 'значений переменных расходятся: {n} (ошибка записи?)' },
  verifyUnbound: { en: '{n} unbound color(s) still match a token (missed rebind?)', ru: 'несвязанных цветов совпадают с токеном: {n} (пропущена перепривязка?)' },
  statRebound: { en: 'Layers rebound (color · text)', ru: 'Перепривязано (цвет · текст)' },
  revealVariables: { en: 'Find collections in Variables panel', ru: 'Открыть коллекции в панели переменных' },
  undoNote: { en: '⌘Z / Ctrl+Z undoes everything this created.', ru: '⌘Z / Ctrl+Z отменяет все изменения.' },
  runAgain: { en: 'Run again', ru: 'Запустить снова' },

  // settings sheet
  secGeneration: { en: 'Generation', ru: 'Генерация' },
  secNaming: { en: 'Naming scale', ru: 'Шкала имён' },
  scaleLabel: { en: 'Color scale', ru: 'Шкала цветов' },
  neutralFamilyLabel: { en: 'Neutral family', ru: 'Семейство нейтральных' },
  scaleHint: { en: 'How color steps are named everywhere. Pick alternatives per token in Refine.', ru: 'Как именуются шаги цветов везде. Альтернативы для каждого токена — на шаге «Правка».' },
  secNamingRules: { en: 'Naming rules', ru: 'Правила именования' },
  secPreferences: { en: 'Preferences', ru: 'Предпочтения' },
  advanced: { en: 'Advanced', ru: 'Дополнительно' },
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

  // --- review-pass additions ---
  scanProgress: { en: 'Scanning… {done}/{total}', ru: 'Сканирование… {done}/{total}' },
  emptyBodySelection: { en: 'The selected layers have no colors or text. Try scanning the whole page instead.', ru: 'В выбранных слоях нет цветов и текста. Просканируйте всю страницу.' },
  emptyBodyPage: { en: 'This page has no colors or text. Try selecting layers or scanning the whole file.', ru: 'На этой странице нет цветов и текста. Выделите слои или просканируйте весь файл.' },
  emptyBodyFile: { en: 'This file has no colors or text on any page.', ru: 'В этом файле нет цветов и текста ни на одной странице.' },
  namingRulesHint: { en: 'Extra instructions sent to the AI prompt (the Instant draft ignores them).', ru: 'Доп. инструкции для ИИ-промпта (мгновенный черновик их игнорирует).' },
  aiPasteHelp: { en: 'Trouble? Paste the FULL JSON — some chats truncate long replies. If it says “Invalid JSON”, re-copy the reply or use a larger-context model. Use “View prompt” to compare the shape.', ru: 'Не выходит? Вставьте JSON целиком — некоторые чаты обрезают длинные ответы. Если ошибка «Invalid JSON» — скопируйте ответ заново или возьмите модель с бо́льшим контекстом. Сверьтесь через «Показать промпт».' },
  swapArmed: { en: 'Ready to swap — tap another role to swap with “{name}”', ru: 'Готово к обмену — нажмите другую роль, чтобы поменять с «{name}»' },
  contrastTitle: { en: 'Contrast {ratio}:1 — WCAG AA body text needs 4.5:1', ru: 'Контрастность {ratio}:1 — для текста по WCAG AA нужно 4.5:1' },
  statSkippedRemote: { en: 'Library styles skipped (read-only)', ru: 'Пропущено библиотечных стилей (только чтение)' },
  doneSkipped: { en: '{n} item(s) were skipped — see details below', ru: 'пропущено элементов: {n} — подробности ниже' },
  skippedDetails: { en: 'What was skipped ({n})', ru: 'Что пропущено ({n})' },
  backToRefine: { en: 'Back to edit', ru: 'Вернуться к правке' },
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
