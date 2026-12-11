import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export function createBaseConfig(extraGlobals = {}) {
  return tseslint.config(
    {
      ignores: ['dist/**', 'build/**', 'coverage/**', '.expo/**', 'node_modules/**'],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      languageOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        globals: {
          ...globals.node,
          ...extraGlobals,
        },
      },
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
        ],
        'no-console': ['warn', { allow: ['warn', 'error'] }],
      },
    },
  );
}

export default createBaseConfig;
