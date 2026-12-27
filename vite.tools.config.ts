import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// Separate static entry. Never copy the original app's public directory.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'tools-entry',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html
            .replace('lang="en"', 'lang="zh-CN"')
            .replace('青松教师', '拾光工具箱')
            .replace('/src/main.tsx', '/src/public-tools/main.tsx'),
      },
      enforce: 'pre',
      load(id) {
        if (id.endsWith('/src/index.css'))
          return readFileSync(id, 'utf8').replace(
            /^@import url\('https:\/\/fonts\.googleapis\.com\/[^']+'\);/m,
            '',
          );
      },
    },
  ],
  publicDir: false,
  define: { 'import.meta.env.VITE_VISITOR_DEMO': JSON.stringify('false') },
  resolve: {
    alias: [
      { find: /^.*\/demo\/entry$/, replacement: path.resolve('src/public-tools/noDemo.ts') },
      {
        find: /^.*\/(features\/admin\/AdminConsole|demo\/VisitorSession)$/,
        replacement: path.resolve('src/public-tools/Disabled.tsx'),
      },
      { find: '@', replacement: path.resolve('.') },
    ],
  },
  build: { outDir: 'dist-tools' },
});
