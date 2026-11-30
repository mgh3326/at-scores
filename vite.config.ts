import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { svelteTesting } from '@testing-library/svelte/vite';

export default defineConfig({
  plugins: [
    {
      name: 'loopback-development',
      configureServer(server) {
        if (server.config.server.host !== '127.0.0.1') {
          throw new Error('The development server must bind to 127.0.0.1');
        }
      },
    },
    sveltekit(),
    ...(process.env.VITEST ? [svelteTesting()] : []),
  ],
  server: { host: '127.0.0.1' },
  test: {
    include: ['test/**/*.test.ts'],
    maxWorkers: 2,
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
