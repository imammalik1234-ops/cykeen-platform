import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.CYKEEN_BACKEND_URL || env.CYRAVA_BACKEND_URL || 'http://127.0.0.1:8000';
  const backendOrigin = env.CYKEEN_BACKEND_ORIGIN || env.CYRAVA_BACKEND_ORIGIN || target;
  const port = Number(env.CYKEEN_DEV_PORT || env.CYRAVA_DEV_PORT || 5173);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Invalid CYKEEN_DEV_PORT');
  const devOrigin = `http://127.0.0.1:${port}`;
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'cykeen-proxy-origin-boundary',
        configureServer(server) {
          // Validate before translating Origin. Never enable this on a public gateway.
          server.middlewares.use((req, res, next) => {
            if (
              req.url?.startsWith('/api/') &&
              !['GET', 'HEAD', 'OPTIONS'].includes(req.method || 'GET') &&
              (req.headers.origin !== devOrigin || req.headers['sec-fetch-site'] === 'cross-site')
            ) {
              res.writeHead(403, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ detail: 'Untrusted or missing development Origin' }));
              return;
            }
            next();
          });
        },
      },
    ],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          configure(proxy) {
            proxy.on('proxyReq', (proxyReq, req) => {
              if (req.headers.origin === devOrigin) proxyReq.setHeader('Origin', backendOrigin);
            });
          },
        },
      },
    },
  };
});
