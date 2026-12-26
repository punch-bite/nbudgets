import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const pkgPath = path.resolve(__dirname, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  const builtAt = new Date().toISOString();
  const buildId =
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) ||
    process.env.VERCEL_DEPLOYMENT_ID?.slice(0, 12) ||
    builtAt.replace(/[-:TZ.]/g, '').slice(0, 12);
  const appBuildInfo = {
    name: 'N Budget',
    version: pkg.version || '2.0.0',
    versionCode: Number(process.env.ANDROID_VERSION_CODE || 2) || 2,
    apiVersion: 'v1',
    supportedApiVersions: ['v1'],
    buildId,
    builtAt,
    channel: process.env.VERCEL ? 'vercel' : 'local',
  };

  return {
    define: {
      __APP_BUILD_INFO__: JSON.stringify(appBuildInfo),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'screenshots/android-mobile.png',
          'screenshots/android-tablet.png',
        ],
        manifest: {
          id: '/',
          name: 'N Budget',
          short_name: 'N Budget',
          description:
            'Noir Budget : suivez vos dépenses, portefeuilles (Espèces, Banque, Mobile Money), projets à jalons, agences Google Drive, rappels et factures A4 PDF. Stockage privé sur votre appareil avec verrouillage PIN et biométrie.',
          lang: 'fr',
          dir: 'ltr',
          categories: ['finance', 'productivity', 'business'],
          theme_color: '#111113',
          background_color: '#111113',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: '/',
          scope: '/',
          launch_handler: {
            client_mode: 'focus-existing',
          },
          prefer_related_applications: false,
          related_applications: [
            {
              platform: 'play',
              url: 'https://play.google.com/store/apps/details?id=com.nbudget.app',
              id: 'com.nbudget.app',
            },
          ],
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          screenshots: [
            {
              src: 'screenshots/android-mobile.png',
              sizes: '540x960',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'Tableau de bord mobile, portefeuilles, projets à jalons et agences',
            },
            {
              src: 'screenshots/android-tablet.png',
              sizes: '1280x720',
              type: 'image/png',
              form_factor: 'wide',
              label: 'Vue grand écran avec suivi des projets, rappels et factures A4 PDF',
            },
          ],
          shortcuts: [
            {
              name: 'Nouvelle opération',
              short_name: 'Ajouter',
              description: 'Enregistrer rapidement une dépense ou un revenu',
              url: '/?tab=ajouter',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Portefeuilles & budgets',
              short_name: 'Finances',
              description: 'Consulter vos soldes Espèces, Banque et Mobile Money',
              url: '/?tab=finances',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Projets à jalons',
              short_name: 'Projets',
              description: 'Suivre l’avancement et les jalons de vos projets',
              url: '/?tab=projets',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Agences d’équipe',
              short_name: 'Agences',
              description: 'Ouvrir vos dossiers partagés sur Google Drive',
              url: '/?tab=agences',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/version\.json$/,
            /^\/__\//,
            /^\/confidentialite(\.html)?$/,
            /^\/mentions-legales(\.html)?$/,
          ],
          runtimeCaching: [
            {
              urlPattern: /\/version\.json(\?.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-stylesheets',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: process.env.DISABLE_HMR !== 'true',
          type: 'module',
        },
      }),
      {
        name: 'app-version-manifest',
        configureServer(server) {
          server.middlewares.use('/version.json', (_req, res) => {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.end(JSON.stringify(appBuildInfo, null, 2));
          });
        },
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify(appBuildInfo, null, 2),
          });
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
