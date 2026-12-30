module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testMatch: ['**/*.spec.ts'],
  moduleNameMapper: {
    '^@bustix/seat-layout$': '<rootDir>/../../../packages/seat-layout/src/index.ts',
    '^@bustix/shared-types$': '<rootDir>/../../../packages/shared-types/src/index.ts',
    '^@bustix/shared-config$': '<rootDir>/../../../packages/shared-config/src/index.ts',
    '^@bustix/validation$': '<rootDir>/../../../packages/validation/src/index.ts',
  },
};
