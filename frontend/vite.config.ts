import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const embedded = mode === 'embedded';
  return {
    publicDir: mode === 'recorded' ? 'public' : false,
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8765',
          changeOrigin: false,
        },
      },
    },
    build: {
      outDir: embedded ? '../src/taskforge/web' : 'dist',
      emptyOutDir: true,
      sourcemap: !embedded && mode !== 'recorded',
      cssCodeSplit: !embedded,
      modulePreload: embedded ? false : { polyfill: true },
      rollupOptions: {
        output: embedded
          ? {
              inlineDynamicImports: true,
              entryFileNames: 'app.js',
              assetFileNames: (assetInfo) => {
                const name = assetInfo.names?.[0] ?? assetInfo.name ?? '';
                return name.endsWith('.css') ? 'app.css' : 'assets/[name]-[hash][extname]';
              },
            }
          : {
              manualChunks(id) {
                if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) {
                  return 'vendor-react';
                }
                if (id.includes('node_modules/@xyflow/')) {
                  return 'vendor-flow';
                }
                if (id.includes('node_modules/@tanstack/')) {
                  return 'vendor-tanstack';
                }
              },
            },
      },
    },
  };
});
