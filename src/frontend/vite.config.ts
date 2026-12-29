import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  base: './',
  resolve: {
    alias:
      process.env.PLUMI_TEST_HOST === '1'
        ? { i18next: fileURLToPath(new URL('./tools/windows/dictionary.ts', import.meta.url)) }
        : {},
  },
  plugins: [tailwindcss()],
  server: { host: '127.0.0.1', port: 1420, strictPort: true },
  build: {
    target: 'es2022',
    assetsInlineLimit: 4096,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'translations', test: /locales[\\/].+\.json/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
})
