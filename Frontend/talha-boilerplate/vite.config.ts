import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5052,
    allowedHosts: [
      '0.0.0.0',
      'localhost',
      '127.0.0.1',
      '192.168.100.185',
      'status.lab.mli',
      'www.status.lab.mli',
      '.lab.mli',
    ],
    fs: {
      strict: true,
      allow: [
        path.resolve(__dirname, 'node_modules'),
        path.resolve(__dirname, '.'),
      ],
    },
    proxy: {
      '/app': {
        target: 'https://status.lab.mli',
        changeOrigin: true,
        secure: false,
      },
      '/ws': {
        target: 'wss://status.lab.mli/socket.io/',
        ws: true,
        changeOrigin: true,
      },
      '/api': {
        target: 'https://status.lab.mli/api/v1',
        changeOrigin: true,
        secure: false,
        ws: true,
        configure: (proxy, _options) => {
          proxy.on('proxyReq', (proxyReq, req, _res) => {
            console.log('🔄 Proxying:', req.method, req.url)
          })
          proxy.on('proxyRes', (proxyRes, req, _res) => {
            console.log('📦 Proxy response:', proxyRes.statusCode, req.url)
          })
        },
      },
      '/socket.io': {
        target: 'ws://192.168.100.185:5050',
        ws: true,
        changeOrigin: true,
        secure: false,
      },
    },
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      '@mui/material',
      '@mui/icons-material',
    ],
  },
  build: {
    sourcemap: true,
    minify: false,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-mui': ['@mui/material', '@mui/icons-material', '@emotion/react', '@emotion/styled'],
          'vendor-charts': ['echarts', 'echarts-for-react'],
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-utils': ['axios', 'zod', 'zustand', 'react-hook-form'],
        },
      },
    },
  },
})