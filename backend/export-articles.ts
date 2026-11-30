import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { articleFields, slugSchema } from './articles';

const publicArticle = articleFields.extend({
  slug: slugSchema,
  status: z.literal('published'),
  date: z.string().optional(),
  featured: z.boolean().optional(),
  pinned: z.boolean().optional(),
  cta: z.object({ title: z.string(), text: z.string(), button: z.string() }).optional(),
});

async function main() {
  const baseUrl = process.env.ARTICLES_API_URL ?? `http://127.0.0.1:${process.env.BACKEND_PORT ?? 3100}`;
  const response = await fetch(new URL('/api/articles', baseUrl), {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Articles API returned HTTP ${response.status}`);
  const items = z.array(z.object({ status: z.string() }).passthrough()).parse(await response.json());
  const articles = z.array(publicArticle).parse(items.filter(article => article.status === 'published'));
  const directory = join(process.cwd(), 'content', 'articles');
  await mkdir(directory, { recursive: true });
  for (const { body, ...metadata } of articles) {
    await writeFile(join(directory, `${metadata.slug}.mdx`), `---\n${JSON.stringify(metadata, null, 2)}\n---\n${body.trim()}\n`, 'utf8');
    console.log(`Exported: ${metadata.slug}`);
  }
  console.log(`Saved ${articles.length} published articles for the static site.`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Article export failed.');
  process.exitCode = 1;
});
