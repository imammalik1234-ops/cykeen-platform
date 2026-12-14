import type { Plugin } from 'vite';

export function designPreview(enabled: boolean): Plugin {
  return {
    name: 'cykeen-development-component-preview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const path = request.url?.split('?')[0];
        if (path !== '/__design' && path !== '/__design/') return next();
        response.setHeader('Cache-Control', 'no-store');
        if (!enabled) {
          response.writeHead(404, { 'Content-Type': 'text/plain' });
          response.end('Not found');
          return;
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.writeHead(405, { Allow: 'GET, HEAD' });
          response.end();
          return;
        }
        try {
          const html = await server.transformIndexHtml(
            '/__design',
            `<!doctype html>
            <html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="robots" content="noindex,nofollow"><title>CYKEEN design foundations</title></head>
            <body><div id="root"></div><script type="module" src="/src/dev/design-system-main.tsx"></script></body></html>`,
          );
          response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          response.end(request.method === 'HEAD' ? undefined : html);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
