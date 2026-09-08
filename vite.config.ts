import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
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
