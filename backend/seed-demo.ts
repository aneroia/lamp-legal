import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';

const examples = [
  { slug: 'demo-startups', category: 'Стартапы', title: 'Пример статьи о стартапах', topic: 'стартапах' },
  { slug: 'demo-product-rights', category: 'Права на продукт', title: 'Пример статьи о правах на продукт', topic: 'правах на продукт' },
  { slug: 'demo-contracts', category: 'Договоры', title: 'Пример статьи о договорах', topic: 'договорах' },
  { slug: 'demo-personal-data', category: 'Персональные данные', title: 'Пример статьи о персональных данных', topic: 'персональных данных' },
  { slug: 'demo-support', category: 'Господдержка', title: 'Пример статьи о господдержке', topic: 'господдержке' },
  { slug: 'demo-disputes', category: 'Споры', title: 'Пример статьи о спорах', topic: 'спорах' },
];

async function main() {
  const token = process.env.MCP_ADMIN_TOKEN;
  if (!token) throw new Error('MCP_ADMIN_TOKEN is required.');
  const client = new Client({ name: 'lamp-legal-demo-content', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(
    new URL(`http://127.0.0.1:${process.env.BACKEND_PORT ?? 3100}/mcp`),
    { requestInit: { headers: { Authorization: `Bearer ${token}` } } },
  ));

  async function call(name: string, args: Record<string, unknown>) {
    const response = z.object({
      isError: z.boolean().optional(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
    }).parse(await client.callTool({ name, arguments: args }));
    const text = response.content.find(item => item.type === 'text');
    if (!text?.text) throw new Error(`No result from ${name}`);
    if (response.isError) throw new Error(text.text);
    return JSON.parse(text.text) as unknown;
  }

  try {
    const existing = z.array(z.object({ slug: z.string() })).parse(await call('list_articles', {}));
    for (const example of examples) {
      if (existing.some(article => article.slug === example.slug)) {
        console.log(`Already exists: ${example.slug}`);
        continue;
      }
      const draft = z.object({ revision: z.number() }).parse(await call('create_article_draft', {
        slug: example.slug,
        title: example.title,
        category: example.category,
        summary: `Демонстрационный материал о ${example.topic} для проверки блога и фильтров.`,
        lead: 'Это примерная статья, добавленная для демонстрации работы сайта.',
        minutes: 2,
        body: `<h2>Статья о ${example.topic}</h2>
          <p>Пример текста для статьи о ${example.topic}. Здесь будет находиться основной материал.</p>
          <h2>Пример содержания</h2>
          <p>Этот текст позволяет посмотреть оформление заголовков, абзацев и списков на странице статьи.</p>
          <ul><li>Первый примерный пункт.</li><li>Второй примерный пункт.</li><li>Третий примерный пункт.</li></ul>
          <p>Материал демонстрационный и предназначен для просмотра сайта заказчиком.</p>`,
      }));
      await call('publish_article', { slug: example.slug, revision: draft.revision });
      console.log(`Published: ${example.slug}`);
    }
  } finally {
    await client.close();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Demo import failed.');
  process.exitCode = 1;
});
