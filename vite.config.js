import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        salle: resolve(__dirname, 'salle.html'),
        fiche: resolve(__dirname, 'fiche.html'),
        frise: resolve(__dirname, 'frise.html'),
        copilote: resolve(__dirname, 'copilote.html'),
      },
    },
  },
})