import { createBaseConfig } from '@roomorah/eslint-config/base';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  ...createBaseConfig(globals.browser),
  {
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
];
