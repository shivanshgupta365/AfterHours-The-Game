import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const appRoutes = new Set([
  '/login', '/auth/callback', '/guide', '/lobby', '/game', '/store',
  '/admin', '/privacy', '/terms', '/refund', '/moderation', '/play',
]);

function routeHtml(pathname: string) {
  if (pathname === '/' || pathname === '/poster') return '/upstream/marketing/poster.html';
  if (pathname === '/landing') return '/upstream/marketing/index.html';
  if (
    appRoutes.has(pathname) ||
    pathname.startsWith('/claim/') ||
    pathname.startsWith('/operator/')
  ) return '/app.html';
  return undefined;
}

const multiPageRoutes = {
  name: 'afterhours-multi-page-routes',
  configureServer(server: { middlewares: { use: (handler: (request: { url?: string }, response: unknown, next: () => void) => void) => void } }) {
    server.middlewares.use((request, _response, next) => {
      const original = request.url ?? '/';
      const parsed = new URL(original, 'http://afterhours.local');
      const target = routeHtml(parsed.pathname);
      if (target) request.url = `${target}${parsed.search}`;
      next();
    });
  },
  configurePreviewServer(server: { middlewares: { use: (handler: (request: { url?: string }, response: unknown, next: () => void) => void) => void } }) {
    server.middlewares.use((request, _response, next) => {
      const original = request.url ?? '/';
      const parsed = new URL(original, 'http://afterhours.local');
      const target = routeHtml(parsed.pathname);
      if (target) request.url = `${target}${parsed.search}`;
      next();
    });
  },
};

export default defineConfig({
  plugins: [multiPageRoutes, react()],
  build: {
    rollupOptions: {
      input: {
        app: resolve(import.meta.dirname, 'app.html'),
        landing: resolve(import.meta.dirname, 'upstream/marketing/index.html'),
        poster: resolve(import.meta.dirname, 'upstream/marketing/poster.html'),
      },
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          spacetime: ['spacetimedb'],
          supabase: ['@supabase/supabase-js'],
          qr: ['qrcode'],
          city3d: ['three', '@react-three/fiber', '@react-three/drei'],
        },
      },
    },
  },
});
