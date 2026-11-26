import express from 'express';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { registerDocs } from '../src/config/docs';

describe('documentation behind the console proxy', () => {
  const app = express();
  registerDocs(app);
  for (const path of ['/api/docs', '/api/docs/']) {
    it(`serves ${path} without a directory redirect`, async () => {
      const response = await request(app).get(path);
      expect(response.status).toBe(200);
      expect(response.headers.location).toBeUndefined();
      expect(response.text).toContain('src="/api/docs/swagger-ui-bundle.js"');
      expect(response.text).toContain('href="/api/docs/swagger-ui.css"');
      expect(response.text).not.toContain('src="./');
    });
  }
  for (const asset of ['swagger-ui.css', 'swagger-ui-bundle.js', 'swagger-ui-init.js']) {
    it(`serves ${asset} at its absolute URL`, async () => {
      const response = await request(app).get(`/api/docs/${asset}`);
      expect(response.status).toBe(200);
      expect(response.text.length).toBeGreaterThan(100);
      if (asset === 'swagger-ui-init.js') expect(response.text).toContain('Orderdesk API');
    });
  }
});
