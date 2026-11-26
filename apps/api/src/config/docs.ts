import type { Application } from 'express';
import swaggerUi from 'swagger-ui-express';
import { openapi } from './openapi';

export function registerDocs(app: Application) {
  // Next canonicalizes trailing slashes. Serve HTML before Swagger's static
  // middleware, whose directory redirect would otherwise send it back again.
  const html = swaggerUi.generateHTML(openapi).replaceAll('="./', '="/api/docs/');
  app.get(['/api/docs', '/api/docs/'], (_req, res) => res.type('html').send(html));
  app.use('/api/docs', swaggerUi.serveFiles(openapi));
}
