import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'lucide-icons': ['lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'https://127.0.0.1:8443',
        changeOrigin: false,
        secure: false,
      },
      '/media': {
        target: 'https://127.0.0.1:8443',
        changeOrigin: false,
        secure: false,
      },
      '/mcp': {
        target: 'https://127.0.0.1:8443',
        changeOrigin: false,
        secure: false,
      },
      '/assets': {
        target: 'https://127.0.0.1:8443',
        changeOrigin: false,
        secure: false,
      },
      '/ws': {
        target: 'https://127.0.0.1:8443',
        changeOrigin: false,
        secure: false,
        ws: true,
      },
    },
  },
});
