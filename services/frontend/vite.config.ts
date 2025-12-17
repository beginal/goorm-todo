import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) return 'react-vendor';
          if (id.includes('react-router')) return 'router';
          if (id.includes('@tanstack/react-query')) return 'react-query';
          if (id.includes('react-markdown') || id.includes('remark-') || id.includes('rehype-') || id.includes('micromark'))
            return 'markdown';
          if (id.includes('flatpickr') || id.includes('date-fns')) return 'dates';
          if (id.includes('axios')) return 'http';
          if (id.includes('phosphor-react')) return 'icons';
          return 'vendor';
        },
      },
    },
  },
  server: {
    host: true, // for docker
    port: 3000,
    watch: {
       usePolling: true,
    },
    proxy: {
      '/api': {
        target: 'http://app:8000', // Backend service name in docker-compose
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://app:8000',
        changeOrigin: true,
      }
    }
  }
})
