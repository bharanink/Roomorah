module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/src/test/setup.ts'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  transformIgnorePatterns: [
    'node_modules[\\\\/](?!(\\.pnpm[\\\\/])?((jest-)?react-native|@react-native|expo|@expo|@roomorah))',
  ],
};
