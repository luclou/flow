import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // A "casca" da app em cache no browser: abre sem esperar pelo Pi e
      // sem rede. Só a casca — HTML, JS, CSS, ícones. Os dados vêm sempre do
      // servidor, para nunca se mostrar como verdade uma tarefa já mudada.
      //
      // `prompt` e não `autoUpdate`: uma versão nova não recarrega a página
      // sozinha (podia apanhar alguém a meio de escrever); aparece um aviso
      // "Nova versão — Recarregar" (ver UpdatePrompt).
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        manifest: false, // o public/manifest.webmanifest de sempre
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
          navigateFallback: '/index.html',
          // A API nunca vem da cache; o /2et é outra app, com o seu próprio
          // service worker; o /cal/ é o calendário para subscrever, que tem de
          // vir do servidor e não da casca.
          navigateFallbackDenylist: [/^\/api\//, /^\/2et/, /^\/cal\//],
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      // Separado do server.cjs, que fica em dist/: esta pasta é toda pública.
      outDir: 'dist/client',
      rollupOptions: {
        output: {
          // As bibliotecas num ficheiro à parte do código da Flow: mudam muito
          // menos, por isso um deploy da Flow não obriga o telemóvel a
          // descarregar outra vez o React e companhia.
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            ui: ['@radix-ui/react-dialog', '@radix-ui/react-dropdown-menu', '@radix-ui/react-popover', '@hello-pangea/dnd', 'motion'],
            datas: ['date-fns'],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify — file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
