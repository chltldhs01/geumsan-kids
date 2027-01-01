import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// GitHub Pages(https://<user>.github.io/geumsan-kids/) 하위 경로 배포를 기준으로 한다.
export default defineConfig({
  plugins: [react()],
  base: '/geumsan-kids/',
  build: {
    target: 'es2020',
    outDir: 'dist',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    api: { host: '127.0.0.1' },
  },
});
