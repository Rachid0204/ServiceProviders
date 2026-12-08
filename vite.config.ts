import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa';
import { createWebpAssetsVitePlugin } from './scripts/webpAssets.ts';

const rootDir = import.meta.dirname;
const DEFAULT_SITE_ORIGIN = 'https://servicepro-one.vercel.app';
const pwaManifest = JSON.parse(
  fs.readFileSync(path.resolve(rootDir, 'public/manifest.json'), 'utf8')
) as Partial<ManifestOptions>;

export default defineConfig(() => {
  const configuredSiteUrl = process.env.VITE_SITE_URL?.trim().replace(/\/+$/, '');

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        manifestFilename: 'manifest.json',
        includeAssets: [
          'favicon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: pwaManifest,
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,jpg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/src\/assets\/images\/.*\.(?:png|jpg|jpeg|svg|webp)$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'marketplace-images-cache',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallback: 'index.html',
        },
      }),
      // Allows overriding canonical / OG / JSON-LD origin cleanly via VITE_SITE_URL on Vercel
      {
        name: 'inject-site-origin-meta',
        transformIndexHtml(html: string): string {
          if (!configuredSiteUrl || configuredSiteUrl === DEFAULT_SITE_ORIGIN) {
            return html;
          }
          return html.split(DEFAULT_SITE_ORIGIN).join(configuredSiteUrl);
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
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      // Generates WebP siblings for hero images & service icons/imagery in dist/
      // during `vite build` and serves them on-the-fly in local dev.
      createWebpAssetsVitePlugin({
        rootDir,
        sourceRelativeDir: 'src/assets/images',
        distRelativeDir: 'src/assets/images',
      }),
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//,
                priority: 35,
              },
              {
                name: 'vendor-firebase-core',
                test: /node_modules\/(@firebase\/(app|util|component|logger)|firebase\/app)\//,
                priority: 33,
              },
              {
                name: 'vendor-firebase-storage',
                test: /node_modules\/(@firebase\/storage|firebase\/storage)\//,
                priority: 32,
              },
              {
                name: 'vendor-firebase-appcheck',
                test: /node_modules\/(@firebase\/app-check|firebase\/app-check)\//,
                priority: 32,
              },
              {
                name: 'vendor-firebase-transport',
                test: /node_modules\/(@firebase\/webchannel-wrapper|@grpc\/grpc-js)\//,
                priority: 31,
              },
              {
                name: 'vendor-firebase-firestore',
                test: /node_modules\/(@firebase\/firestore|firebase\/firestore)\//,
                priority: 29,
              },
              {
                name: 'vendor-firebase-auth',
                test: /node_modules\/(@firebase\/auth|firebase\/auth)\//,
                priority: 28,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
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
