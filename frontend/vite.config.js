import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backendTarget = process.env.API_PROXY_TARGET || `http://127.0.0.1:${process.env.PORT || 5000}`;

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: Number(process.env.FRONTEND_PORT || 5173),
    strictPort: true,
    proxy: {
      '/api': {
        target: backendTarget,
        changeOrigin: true
      },
      '/uploads': {
        target: backendTarget,
        changeOrigin: true
      },
      '/socket.io': {
        target: backendTarget,
        ws: true
      }
    }
  }
});
