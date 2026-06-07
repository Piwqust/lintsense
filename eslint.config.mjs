// Flat ESLint config (ESLint 9). Type-aware-lite: uses typescript-eslint's
// recommended rules plus the react-hooks rules of hooks / exhaustive-deps.
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // TypeScript already resolves globals (figma, __html__, DOM) and members.
      'no-undef': 'off',
      // The codebase intentionally uses non-null assertions on Map/array lookups
      // it has just guarded, and a few `any`s at Figma API boundaries.
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // Tests and the build script are Node scripts with looser expectations.
    files: ['test/**/*.ts', 'build.mjs'],
    rules: { '@typescript-eslint/no-unused-vars': 'off' },
  },
)
