import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const isHostedPreview =
    Boolean(process.env.NGINX_PORT) ||
    (Boolean(process.env.APP_URL) &&
      !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(process.env.APP_URL || ''));
  const hmrDisabled = process.env.DISABLE_HMR === 'true' || isHostedPreview;

  return {
    plugins: [
      react(),
      tailwindcss(),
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'three-addons',
                test: /[\\/]node_modules[\\/]three[\\/]examples[\\/]/,
                priority: 25,
              },
              {
                name: 'three-engine',
                test: /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.module\.js/,
                priority: 25,
              },
              {
                name: 'three-core',
                test: /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.core\.js/,
                priority: 25,
              },
              {
                name: 'qrcode-vendor',
                test: /[\\/]node_modules[\\/]qrcode[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    server: {
      allowedHosts: true as const,
      // Disable HMR WebSocket when DISABLE_HMR=true or in hosted reverse-proxy previews where HMR WS is unsupported.
      hmr: hmrDisabled ? false : undefined,
      ws: hmrDisabled ? false : undefined,
      watch: hmrDisabled ? null : {},
    },
  };
});
