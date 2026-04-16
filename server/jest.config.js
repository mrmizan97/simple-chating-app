export default {
  testEnvironment: 'node',
  transform: {},
  testMatch: ['**/tests/**/*.test.js'],
  testTimeout: 30000,
  // Run sequentially — each file shares state from helpers
  maxWorkers: 1,
};
