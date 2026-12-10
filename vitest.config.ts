import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify('0.0.0-test'),
    __BUILD_NUMBER__: JSON.stringify('0'),
    __COMMIT__: JSON.stringify('test'),
    __DEMO__: 'false',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
