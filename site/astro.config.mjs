import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  build: { inlineStylesheets: 'always', assets: 'a' },
  vite: {
    build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  },
  devToolbar: { enabled: false },
});
