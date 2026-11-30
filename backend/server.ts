import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { getArticles } from '../lib/site-content';
import { ArticleStore, articleFields, slugSchema, type Actor } from './articles';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} before starting the backend.`);
  return value;
}

const store = new ArticleStore(required('DATABASE_URL'));
const adminToken = Buffer.from(required('MCP_ADMIN_TOKEN'));
const administrator: Actor = { id: 'local-admin' };
if (adminToken.length < 32) {
  throw new Error('MCP_ADMIN_TOKEN must be at least 32 characters long.');
}

function authenticate(header: string | undefined): Actor | undefined {
  if (!header?.startsWith('Bearer ')) return;
  const token = Buffer.from(header.slice(7));
  if (token.length === adminToken.length && timingSafeEqual(token, adminToken)) return administrator;
}

const revision = z.number().int().min(1);
function result(data: unknown, failure?: string) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data ?? { error: failure }, null, 2) }],
    ...(data == null ? { isError: true } : {}),
  };
}

function createMcp(actor: Actor) {
  const mcp = new McpServer({ name: 'lamp-legal-blog', version: '1.0.0' });
  mcp.registerTool('list_articles', {
    description: 'List articles you can manage, with status and current revision.',
    annotations: { readOnlyHint: true },
  }, async () => result(await store.list()));
  mcp.registerTool('get_article', {
    description: 'Read an article including its content and revision.',
    inputSchema: { slug: slugSchema },
    annotations: { readOnlyHint: true },
  }, async ({ slug }) => result(await store.get(slug), 'Article not found.'));
  mcp.registerTool('create_article_draft', {
    description: 'Create an unpublished draft. The body accepts basic HTML.',
    inputSchema: { slug: slugSchema, ...articleFields.shape },
  }, async ({ slug, ...fields }) => result(await store.create(actor, slug, fields), 'An article with this slug already exists.'));
  mcp.registerTool('update_article_draft', {
    description: 'Update a draft or coming-soon article. Fetch the current revision first. Existing articles under review can also be edited.',
    inputSchema: { slug: slugSchema, revision, changes: articleFields.partial().strict() },
  }, async ({ slug, revision, changes }) => result(await store.update(slug, revision, changes), 'The revision or status does not allow this edit.'));
    mcp.registerTool('publish_article', {
      description: 'Make the selected revision public after the editor approves the content.',
      inputSchema: { slug: slugSchema, revision },
    }, async ({ slug, revision }) => result(await store.changeStatus(slug, revision, 'published'), 'Check revision, status and article body before publishing.'));
    mcp.registerTool('archive_article', {
      description: 'Remove a published article from the public site while keeping it in the database.',
      inputSchema: { slug: slugSchema, revision },
    }, async ({ slug, revision }) => result(await store.changeStatus(slug, revision, 'archived'), 'The article must be published and match the current revision.'));
  return mcp;
}

async function main() {
  await store.migrate();
  await store.seed(getArticles());

  const port = Number(process.env.BACKEND_PORT ?? 3100);
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const server = createServer(async (req, res) => {
    try {
      if (!allowedHosts.has(req.headers.host ?? '') ||
          (req.headers.origin && !['http://localhost:3000', 'http://127.0.0.1:3000', ...[...allowedHosts].map(host => `http://${host}`)].includes(req.headers.origin))) {
        res.writeHead(403).end();
        return;
      }
      const path = req.url?.split('?')[0];
      if (req.method === 'GET' && path === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ status: 'ok' }));
        return;
      }
      if (req.method === 'GET' && path === '/api/articles') {
        const articles = await store.publicArticles();
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(articles));
        return;
      }
      if (path !== '/mcp') {
        res.writeHead(404).end();
        return;
      }
      const actor = authenticate(req.headers.authorization);
      if (!actor) {
        res.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end();
        return;
      }
      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST' }).end();
        return;
      }
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      const mcp = createMcp(actor);
      res.once('close', () => { void mcp.close(); });
      await mcp.connect(transport);
      await transport.handleRequest(req, res);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });

  server.listen(port, '127.0.0.1', () => console.log(`Lamp Legal backend: http://127.0.0.1:${port}`));
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => server.close(() => { void store.close(); }));
  }
}

main().catch(async error => {
  console.error(error instanceof Error ? error.message : 'Backend startup failed.');
  await store.close();
  process.exitCode = 1;
});
