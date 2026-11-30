const { availableParallelism } = require('node:os');

const workers = Number(process.env.CEDAR_TEST_WORKERS ?? Math.max(1, Math.min(8, Math.floor(availableParallelism() / 2))));
if (!Number.isInteger(workers) || workers < 1 || workers > 16) {
  throw new Error('CEDAR_TEST_WORKERS must be an integer between 1 and 16');
}

module.exports = {
  reporters: ['default', '<rootDir>/scripts/test-monitor-reporter.cjs'],
  // TypeScript includes only the global type packages a configuration names. Only the test configuration names Jest's.
  transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.test.json' }] },
  maxWorkers: workers,
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/test', '<rootDir>/itest'],
  testMatch: ['**/test/**/?(*.)+(spec|test).ts', '**/itest/**/?(*.)+(spec|test).ts', '**/?(*.)+(spec|test).ts'],
  globalSetup: '<rootDir>/test/setup.js',
  collectCoverageFrom: [
    '<rootDir>/src/**/*.ts',
    '!<rootDir>/src/**/*.spec.ts',
    // The public barrel contains only re-exports. CommonJS instrumentation
    // manufactures getter functions for those exports, so coverage measures
    // the actual implementations rather than transpiler-generated bindings.
    '!<rootDir>/src/index.ts',
  ],
  coverageThreshold: {
    global: {
      branches: 90,
      functions: 90,
      lines: 90,
      statements: 90,
    },
  },
};
