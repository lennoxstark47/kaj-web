// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['deploy/', 'dist/', 'test-results/', 'playwright-report/', 'src/api/schema.d.ts'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  hooks.configs.flat['recommended-latest'],
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
      // Colours come from tokens, and no component checks which mode is on.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute Literal[value=/#[0-9a-fA-F]{3,8}\\b|\\bdark:|\\b(rgb|hsl)a?\\(/]',
          message: 'Use a colour token from styles.css. Tokens change with the mode by themselves.',
        },
      ],
    },
  },
  {
    files: ['*.js', 'public/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
