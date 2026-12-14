import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8443',
        changeOrigin: true,
      },
      '/media': {
        target: 'http://127.0.0.1:8443',
        changeOrigin: true,
      },
      '/mcp': {
        target: 'http://127.0.0.1:8443',
        changeOrigin: true,
      },
      '/assets': {
        target: 'http://127.0.0.1:8443',
        changeOrigin: true,
      },
    },
  },
});
