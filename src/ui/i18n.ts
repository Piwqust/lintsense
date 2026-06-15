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
  sourceStyles: { en: 'Source styles', ru: 'Исходные стили' },
  proposedStyles: { en: 'Proposed system', ru: 'Предлагаемая система' },
  stylesRemoved: { en: '{n} fewer styles', ru: 'на {n} стилей меньше' },
  typeCleanupHint: {
    en: 'Compatible 1–2 px variants are grouped. Font family, weight, case, and decoration stay protected.',
    ru: 'Совместимые варианты с разницей 1–2 px сгруппированы. Семейство, начертание, регистр и декорации защищены.',
  },
  rawTypography: { en: 'Inspect source typography', ru: 'Посмотреть исходную типографику' },
  byPage: { en: 'By page', ru: 'По страницам' },
  pageRow: { en: '{c} colors · {t} text', ru: 'цветов {c} · текста {t}' },
  colors: { en: 'Colors', ru: 'Цвета' },
  keyColors: { en: 'Key colors', ru: 'Ключевые цвета' },
  role_brand: { en: 'Brand', ru: 'Бренд' },
  role_background: { en: 'Background', ru: 'Фон' },
  role_text: { en: 'Text', ru: 'Текст' },
  keyColorsHint: {
    en: 'Suggested from your palette — tap a swatch to change {role}, or tap it again to clear.',
    ru: 'Предложено по палитре — нажмите образец, чтобы изменить «{role}», или ещё раз, чтобы снять.',
  },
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
  useRelay: { en: 'Hosted relay', ru: 'Релей для облачных провайдеров' },
  relayHint: {
    en: 'Hosted providers always use {url}. Start it from this repository with `node relay/index.js`.',
    ru: 'Облачные провайдеры всегда используют {url}. Запустите релей из репозитория командой `node relay/index.js`.',
  },
  // live-API controls (Anthropic + local/OpenAI-compatible)
  generate: { en: 'Generate', ru: 'Сгенерировать' },
  generating: { en: 'Generating…', ru: 'Генерация…' },
  apiKey: { en: 'API key', ru: 'API-ключ' },
  apiKeyPlaceholder: { en: 'sk-ant-…', ru: 'sk-ant-…' },
  apiKeyHint: {
    en: 'Kept only for this plugin session. Sent only when you generate with this provider.',
    ru: 'Ключ хранится только до закрытия плагина и отправляется выбранному провайдеру при генерации.',
  },
  model: { en: 'Model', ru: 'Модель' },
  baseUrl: { en: 'Server URL', ru: 'URL сервера' },
  baseUrlHint: {
    en: 'Choose one of the two Local origins allowed by the plugin manifest. Enable CORS in that server.',
    ru: 'Выберите один из двух локальных адресов, разрешённых в манифесте плагина. Включите CORS на сервере.',
  },
  localServerOllama: { en: 'Ollama — http://localhost:11434', ru: 'Ollama — http://localhost:11434' },
  localServerLmStudio: { en: 'LM Studio — http://localhost:1234', ru: 'LM Studio — http://localhost:1234' },
  localServerUnsupported: { en: 'Unsupported saved Local URL', ru: 'Сохранённый локальный URL не поддерживается' },
  localModelPlaceholder: { en: 'e.g. llama3.1 or qwen2.5-coder', ru: 'напр. llama3.1 или qwen2.5-coder' },
  apiKeyOptional: { en: 'API key (optional)', ru: 'API-ключ (необязательно)' },
  apiKeyOptionalPlaceholder: { en: 'Usually blank for local servers', ru: 'Обычно не нужен для локальных серверов' },
  prompt: { en: 'Prompt', ru: 'Промпт' },
  promptHint: {
    en: 'Copy into any AI chat, then paste the JSON reply below.',
    ru: 'Скопируйте в любой ИИ-чат и вставьте JSON-ответ ниже.',
  },
  copyPrompt: { en: 'Copy prompt', ru: 'Копировать промпт' },
  copied: { en: 'Copied', ru: 'Скопировано' },
  viewPrompt: { en: 'View prompt', ru: 'Показать промпт' },
  hidePrompt: { en: 'Hide prompt', ru: 'Скрыть промпт' },
  response: { en: 'Response', ru: 'Ответ' },
  pasteHere: { en: "Paste the AI's JSON response here…", ru: 'Вставьте JSON-ответ ИИ…' },
  validateOk: { en: 'Valid system — ready to use', ru: 'Система корректна — можно использовать' },
  validateErr: { en: '{n} issue(s) to fix', ru: 'нужно исправить: {n}' },
  useSystem: { en: 'Use system', ru: 'Применить' },

  // 4. refine
  mergeSuggestions: { en: 'Merge suggestions', ru: 'Предложения по слиянию' },
  optimizationTitle: { en: 'System optimization', ru: 'Оптимизация системы' },
  optimizationSummary: {
    en: '{raw} source styles → {result} system styles',
    ru: '{raw} исходных стилей → {result} системных',
  },
  tierRecommended: { en: 'Recommended', ru: 'Рекомендуемые' },
  tierOptional: { en: 'Optional', ru: 'Опциональные' },
  mergeApply: { en: 'Apply', ru: 'Применить' },
  mergeUndo: { en: 'Undo', ru: 'Отменить' },
  mergeShowImpact: { en: 'Show impact', ru: 'Показать изменения' },
  mergeHideImpact: { en: 'Hide impact', ru: 'Скрыть изменения' },
  mergeImpactCounts: {
    en: 'Removes {removed} token(s) and moves {moved} source ID(s).',
    ru: 'Удалит токенов: {removed}; перенесёт исходных ID: {moved}.',
  },
  mergeImpactLinks: {
    en: 'Repoints {aliases} alias value(s) and removes {axes} unused axis key(s).',
    ru: 'Переназначит алиасов: {aliases}; удалит неиспользуемых ключей осей: {axes}.',
  },
  mergeDocumentImpactLoading: {
    en: 'Checking document bindings before and after this merge...',
    ru: 'Сравниваем привязки в документе до и после слияния…',
  },
  mergeDocumentImpactUnavailable: {
    en: 'Document impact is unavailable until the merge conflicts are resolved.',
    ru: 'Оценка привязок появится после устранения конфликтов слияния',
  },
  mergeDocumentImpactBefore: {
    en: 'Before: {colors} color binding(s), {text} text binding(s), {styles} paint style(s).',
    ru: 'До слияния: привязок цвета — {colors}, текста — {text}, стилей заливки — {styles}',
  },
  mergeDocumentImpactAfter: {
    en: 'After: {colors} color binding(s), {text} text binding(s), {styles} paint style(s).',
    ru: 'После слияния: привязок цвета — {colors}, текста — {text}, стилей заливки — {styles}',
  },
  mergeDocumentImpactChanged: {
    en: 'Changed targets: {colors} color binding(s), {text} text binding(s), {styles} paint style(s).',
    ru: 'Изменятся цели: у привязок цвета — {colors}, текста — {text}, стилей заливки — {styles}',
  },
  mergeDocumentBoundary: {
    en: 'Refine changes the draft only. Figma layers stay unchanged until Apply to file.',
    ru: 'На шаге «Правка» меняется только черновик. Слои Figma изменятся после применения к файлу.',
  },
  mergeRefineBoundary: {
    en: 'No document writes in Refine',
    ru: 'Без записи в документ',
  },
  mergeSealed: {
    en: 'Merge controls are sealed because Figma Apply has started',
    ru: 'Слияния заблокированы: началось применение к Figma',
  },
  mergeConflict: {
    en: 'Blocked: {code}',
    ru: 'Слияние недоступно: {code}',
  },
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
  modeEditHint: {
    en: 'Dark is auto-derived — switch modes to repoint or swap any role per theme.',
    ru: 'Тёмная выводится автоматически — переключайте режимы, чтобы переназначить или поменять роли в каждой теме.',
  },
  modesTwo: { en: '2 modes · Light · Dark', ru: '2 режима · Светлая · Тёмная' },
  statModes: { en: 'Modes', ru: 'Режимы' },
  willCreate: { en: 'Will create', ru: 'Будет создано' },
  createCounts: { en: '≈ {v} primitives · {s} semantic · {x} text', ru: '≈ примитивов {v} · семантики {s} · текста {x}' },
  willRebind: { en: 'Will rebind', ru: 'Перепривяжет' },
  rebindCounts: { en: '≈ {c} colors · {t} text · {s} styles', ru: '≈ цветов {c} · текста {t} · стилей {s}' },
  apply: { en: 'Apply to file', ru: 'Применить' },
  applying: { en: 'Applying…', ru: 'Применение…' },
  fixIssues: { en: 'Fix {n} naming issue(s) first', ru: 'Сначала исправьте имена: {n}' },
  healthTitle: { en: 'Health', ru: 'Состояние системы' },
  healthRefineHint: {
    en: 'Read-only checks for the current draft. No document writes.',
    ru: 'Проверка текущего черновика. Документ не изменяется',
  },
  healthDoneHint: {
    en: 'Read-only summary of the system sent to Apply.',
    ru: 'Сводка системы, отправленной на применение',
  },
  healthColorCoverage: { en: 'Color coverage', ru: 'Покрытие цветов' },
  healthTypeCoverage: { en: 'Type coverage', ru: 'Покрытие типографики' },
  healthNaming: { en: 'Naming consistency', ru: 'Единообразие имён' },
  healthContrastFailures: { en: 'AA text-role failures', ru: 'Недостаточный контраст текстовых ролей' },
  healthContrastNote: {
    en: 'Uses the current 4.5:1 text-role check. This is not accessibility certification.',
    ru: 'Счётчик использует порог 4,5:1 для текстовых ролей и не подтверждает доступность интерфейса',
  },
  healthRatioValue: {
    en: '{covered}/{total} · {pct}%',
    ru: '{covered}/{total} · {pct}%',
  },
  healthRatioUnavailable: {
    en: '{covered}/{total} · Not available',
    ru: '{covered}/{total} · Нет данных',
  },
  healthDrift: { en: 'Structural drift', ru: 'Структурные отклонения' },
  healthUnaliased: { en: 'Unaliased color primitives', ru: 'Примитивы без семантической роли' },
  healthOrphanRoles: { en: 'Orphan semantic roles', ru: 'Семантические роли без примитива' },
  healthUnusedFamilies: { en: 'Unused font families', ru: 'Неиспользуемые семейства шрифтов' },
  healthUnusedWeights: { en: 'Unused font weights', ru: 'Неиспользуемые начертания' },
  healthUnusedSizes: { en: 'Unused font sizes', ru: 'Неиспользуемые размеры шрифта' },
  healthUnusedLineHeights: { en: 'Unused line heights', ru: 'Неиспользуемые межстрочные интервалы' },
  healthUnusedLetterSpacings: { en: 'Unused letter spacings', ru: 'Неиспользуемые межбуквенные интервалы' },
  healthAliasChains: { en: 'Unsupported alias chains', ru: 'Неподдерживаемые цепочки алиасов' },
  healthFindings: { en: 'Findings', ru: 'Замечания' },
  healthErrors: { en: 'Errors · {n}', ru: 'Ошибки · {n}' },
  healthWarnings: { en: 'Warnings · {n}', ru: 'Предупреждения · {n}' },
  healthInfo: { en: 'Info · {n}', ru: 'Информация · {n}' },
  healthGroupEmpty: { en: 'No findings in this group', ru: 'В этой группе замечаний нет' },

  // local versions
  versionsTitle: { en: 'Versions', ru: 'Версии' },
  versionsHint: {
    en: 'Snapshots stay in this Figma installation. Saving is always explicit.',
    ru: 'Снимки хранятся локально в Figma и создаются только по команде.',
  },
  versionSave: { en: 'Save snapshot', ru: 'Сохранить снимок' },
  versionSaving: { en: 'Saving...', ru: 'Сохраняем...' },
  versionLoading: { en: 'Loading saved versions...', ru: 'Загружаем сохранённые версии...' },
  versionEmpty: {
    en: 'No snapshots yet. Save the applied system to start the change log.',
    ru: 'Снимков пока нет. Сохраните применённую систему, чтобы начать историю изменений.',
  },
  versionSelected: { en: 'Selected', ru: 'Выбрано' },
  versionDelete: { en: 'Delete snapshot', ru: 'Удалить снимок' },
  versionRetry: { en: 'Try again', ru: 'Повторить попытку' },
  versionLoadError: {
    en: 'Could not load local snapshots. Reopen the plugin or try again.',
    ru: 'Не удалось загрузить локальные снимки. Повторите попытку или перезапустите плагин.',
  },
  versionSaveError: {
    en: 'Could not save the snapshot. The visible history was not changed. Try again.',
    ru: 'Не удалось сохранить снимок. Видимая история не изменилась. Повторите попытку.',
  },
  versionDeleteError: {
    en: 'Could not delete the snapshot. It remains in the visible history. Try again.',
    ru: 'Не удалось удалить снимок. Он остался в видимой истории. Повторите попытку.',
  },
  versionCorruptWarning: {
    en: 'Stored snapshot data is corrupt. It was left untouched; you can still save a new snapshot.',
    ru: 'Хранилище снимков повреждено. Данные не перезаписаны; новый снимок всё ещё можно сохранить.',
  },
  versionSkippedWarning: {
    en: 'Skipped invalid or unsupported snapshot entries: {n}. Valid versions remain available.',
    ru: 'Пропущено некорректных или неподдерживаемых снимков: {n}. Корректные версии доступны.',
  },
  versionChanges: { en: 'Changes from previous', ru: 'Изменения с прошлой версии' },
  versionNoPrevious: { en: 'No previous snapshot.', ru: 'Предыдущего снимка нет.' },
  versionNoChanges: {
    en: 'No token changes from the previous snapshot.',
    ru: 'Изменений токенов с прошлого снимка нет.',
  },
  versionAdded: { en: 'Added · {n}', ru: 'Добавлено · {n}' },
  versionRemoved: { en: 'Removed · {n}', ru: 'Удалено · {n}' },
  versionRenamed: { en: 'Renamed · {n}', ru: 'Переименовано · {n}' },
  versionValueChanged: { en: 'Values changed · {n}', ru: 'Изменено значений · {n}' },
  versionAliasChanged: { en: 'Aliases changed · {n}', ru: 'Изменено алиасов · {n}' },
  versionDomainColorPrimitive: { en: 'Color primitive', ru: 'Цветовой примитив' },
  versionDomainSemanticColor: { en: 'Semantic color', ru: 'Семантический цвет' },
  versionDomainFontFamily: { en: 'Font family', ru: 'Семейство шрифта' },
  versionDomainFontWeight: { en: 'Font weight', ru: 'Начертание' },
  versionDomainFontSize: { en: 'Font size', ru: 'Размер шрифта' },
  versionDomainLineHeight: { en: 'Line height', ru: 'Межстрочный интервал' },
  versionDomainLetterSpacing: { en: 'Letter spacing', ru: 'Межбуквенный интервал' },
  versionDomainTextToken: { en: 'Text token', ru: 'Текстовый токен' },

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
  verifyMismatch: {
    en: '{n} variable value(s) differ from intended (write bug?)',
    ru: 'значений переменных расходятся: {n} (ошибка записи?)',
  },
  verifyUnbound: {
    en: '{n} unbound color(s) still match a token (missed rebind?)',
    ru: 'несвязанных цветов совпадают с токеном: {n} (пропущена перепривязка?)',
  },
  statRebound: { en: 'Layers rebound (color · text)', ru: 'Перепривязано (цвет · текст)' },
  revealVariables: { en: 'Find collections in Variables panel', ru: 'Открыть коллекции в панели переменных' },
  undoNote: { en: '⌘Z / Ctrl+Z undoes everything this created.', ru: '⌘Z / Ctrl+Z отменяет все изменения.' },
  runAgain: { en: 'Run again', ru: 'Запустить снова' },

  // settings sheet
  secGeneration: { en: 'Generation', ru: 'Генерация' },
  secNaming: { en: 'Naming scale', ru: 'Шкала имён' },
  scaleLabel: { en: 'Color scale', ru: 'Шкала цветов' },
  neutralFamilyLabel: { en: 'Neutral family', ru: 'Семейство нейтральных' },
  scaleHint: {
    en: 'How color steps are named everywhere. Pick alternatives per token in Refine.',
    ru: 'Как именуются шаги цветов везде. Альтернативы для каждого токена — на шаге «Правка».',
  },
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
  emptyBodySelection: {
    en: 'The selected layers have no colors or text. Try scanning the whole page instead.',
    ru: 'В выбранных слоях нет цветов и текста. Просканируйте всю страницу.',
  },
  emptyBodyPage: {
    en: 'This page has no colors or text. Try selecting layers or scanning the whole file.',
    ru: 'На этой странице нет цветов и текста. Выделите слои или просканируйте весь файл.',
  },
  emptyBodyFile: { en: 'This file has no colors or text on any page.', ru: 'В этом файле нет цветов и текста ни на одной странице.' },
  namingRulesHint: {
    en: 'Extra instructions sent to the AI prompt (the Instant draft ignores them).',
    ru: 'Доп. инструкции для ИИ-промпта (мгновенный черновик их игнорирует).',
  },
  aiPasteHelp: {
    en: 'Trouble? Paste the FULL JSON — some chats truncate long replies. If it says “Invalid JSON”, re-copy the reply or use a larger-context model. Use “View prompt” to compare the shape.',
    ru: 'Не выходит? Вставьте JSON целиком — некоторые чаты обрезают длинные ответы. Если ошибка «Invalid JSON» — скопируйте ответ заново или возьмите модель с бо́льшим контекстом. Сверьтесь через «Показать промпт».',
  },
  swapArmed: {
    en: 'Ready to swap — tap another role to swap with “{name}”',
    ru: 'Готово к обмену — нажмите другую роль, чтобы поменять с «{name}»',
  },
  contrastTitle: {
    en: 'Contrast {ratio}:1 — WCAG AA body text needs 4.5:1',
    ru: 'Контрастность {ratio}:1 — для текста по WCAG AA нужно 4.5:1',
  },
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
