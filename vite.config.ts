import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {createHash} from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Escreve dist/sw.js com a lista dos ficheiros desta versão, para a aplicação abrir sem rede.
      {
        name: 'uhd-abrir-sem-rede',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          const assets = fs.readdirSync(path.join(distDir, 'assets')).filter((f) => !f.endsWith('.map') && !f.endsWith('.woff'));
          const icones = fs.readdirSync(path.join(distDir, 'icones'));
          const ficheiros = ['/', '/manifest.webmanifest', ...assets.map((f) => `/assets/${f}`), ...icones.map((f) => `/icones/${f}`)];
          const modelo = fs.readFileSync(path.resolve(__dirname, 'src/sw.js'), 'utf8');
          const hash = createHash('sha256').update(modelo).update(fs.readFileSync(path.join(distDir, 'index.html')));
          ficheiros.forEach((f) => hash.update(f));
          fs.writeFileSync(
            path.join(distDir, 'sw.js'),
            modelo.replace('__FICHEIROS__', JSON.stringify(ficheiros)).replace('__VERSAO__', hash.digest('hex').slice(0, 12)),
          );
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': 'http://localhost:3001',
      },
    },
  };
});
