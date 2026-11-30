import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'server/prisma/migrations/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['server/**/*.ts', 'e2e/**/*.ts', '**/*.config.{js,mjs,cjs,ts}'],
    languageOptions: { globals: globals.node },
  },
  {
    // The server entrypoint and CLI operational scripts may print output before/without pino.
    files: ['server/src/server.ts', 'server/prisma/**/*.ts', 'server/scripts/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['client/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: globals.browser },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Security (SECURITY.md T7): never inject raw HTML.
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message:
            'dangerouslySetInnerHTML is forbidden. Render Markdown through the sanitised component.',
        },
        {
          selector:
            'Literal[value=/\\b(?:indigo|purple|violet|fuchsia|sky|amber|emerald|rose|slate|neutral|zinc|stone|red|blue|green|orange|pink|teal|cyan)-(?:50|100|200|300|400|500|600|700|800|900|950)\\b/]',
          message:
            'Use design-token colour utilities (primary-*, yellow-*, coral-*, dangerScale-*, successScale-*, fg, muted, surface, app) instead of raw Tailwind palette classes.',
        },
      ],
    },
  },
  {
    files: ['client/src/**/*.{ts,tsx}'],
    ignores: [
      '**/*.test.{ts,tsx}',
      'client/src/design/palette.ts',
      'client/src/features/auth/GoogleButton.tsx',
      'client/src/features/profile/avatarTypes.ts',
      'client/src/features/profile/AvatarIllustration.tsx',
      'client/src/features/profile/AvatarCreatorPanel.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message:
            'dangerouslySetInnerHTML is forbidden. Render Markdown through the sanitised component.',
        },
        {
          selector:
            'Literal[value=/\\b(?:indigo|purple|violet|fuchsia|sky|amber|emerald|rose|slate|neutral|zinc|stone|red|blue|green|orange|pink|teal|cyan)-(?:50|100|200|300|400|500|600|700|800|900|950)\\b/]',
          message: 'Use design-token colour utilities instead of raw Tailwind palette classes.',
        },
        {
          selector: 'Literal[value=/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\\b/]',
          message:
            'Do not hard-code hex colours in components; reference tokens.css or design/palette.ts.',
        },
      ],
    },
  },
  {
    ...jsxA11y.flatConfigs.recommended,
    files: ['client/**/*.{ts,tsx}'],
  },
  prettier,
);
