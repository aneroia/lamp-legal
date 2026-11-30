import { Pool } from 'pg';
import sanitizeHtml from 'sanitize-html';
import { z } from 'zod';
import type { Article } from '../lib/site-content';

export const slugSchema = z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const articleFields = z.object({
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(700),
  category: z.string().trim().min(1).max(80),
  minutes: z.number().int().min(1).max(180),
  lead: z.string().max(1500).optional(),
  body: z.string().trim().min(1).max(75000),
  checklist: z.array(z.string().max(200)).max(12).optional(),
});

type Status = 'draft' | 'review' | 'published' | 'soon' | 'archived';
export type Actor = { id: string };
type ArticleData = Omit<Article, 'slug' | 'status'>;
type Row = { slug: string; status: Status; owner: string; revision: number; content: ArticleData };

export function cleanBody(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'blockquote', 'pre', 'code', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr'],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
  });
}

export class ArticleStore {
  private readonly pool: Pool;

  constructor(url: string) {
    this.pool = new Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000 });
  }

  async migrate() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS articles (
        slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        status text NOT NULL CHECK (status IN ('draft', 'review', 'published', 'soon', 'archived')),
        owner text NOT NULL,
        content jsonb NOT NULL,
        revision integer NOT NULL DEFAULT 1,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  async seed(articles: Article[]) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const { slug, status, ...content } of articles) {
        await client.query(
          'INSERT INTO articles (slug, status, owner, content) VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING',
          [slugSchema.parse(slug), status, 'import', { ...content, body: cleanBody(content.body) }],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async publicArticles(): Promise<Article[]> {
    const { rows } = await this.pool.query<Row>(
      "SELECT slug, status, content FROM articles WHERE status = 'published' ORDER BY content->>'date' DESC NULLS LAST, slug",
    );
    return rows.map(({ slug, status, content }) => ({ ...content, slug, status }));
  }

  async list() {
    const { rows } = await this.pool.query(
      `SELECT slug, status, revision, content->>'title' AS title FROM articles
       ORDER BY updated_at DESC LIMIT 100`,
    );
    return rows;
  }

  async get(slug: string) {
    const { rows } = await this.pool.query<Row>(
      'SELECT slug, status, owner, revision, content FROM articles WHERE slug = $1',
      [slug],
    );
    return rows[0] ?? null;
  }

  async create(actor: Actor, slug: string, input: z.infer<typeof articleFields>) {
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO articles (slug, status, owner, content) VALUES ($1, 'draft', $2, $3)
       ON CONFLICT (slug) DO NOTHING RETURNING slug, status, revision`,
      [slug, actor.id, { ...input, body: cleanBody(input.body) }],
    );
    return rows[0] ?? null;
  }

  async update(slug: string, revision: number, input: Partial<z.infer<typeof articleFields>>) {
    const patch = { ...input };
    if (patch.body !== undefined) patch.body = cleanBody(patch.body);
    const { rows } = await this.pool.query<Row>(
      `UPDATE articles SET content = content || $3::jsonb, revision = revision + 1, updated_at = now()
       WHERE slug = $1 AND revision = $2
       AND status IN ('draft', 'review', 'soon')
       RETURNING slug, status, revision`,
      [slug, revision, patch],
    );
    return rows[0] ?? null;
  }

  async changeStatus(slug: string, revision: number, next: 'published' | 'archived') {
    const allowed: Status[] = next === 'published' ? ['draft', 'review', 'soon'] : ['published'];
    const { rows } = await this.pool.query<Row>(
      `UPDATE articles SET status = $3, revision = revision + 1, updated_at = now(),
       content = CASE WHEN $3 = 'published'
         THEN content || jsonb_build_object('date', COALESCE(content->>'date', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')))
         ELSE content END
       WHERE slug = $1 AND revision = $2
       AND status = ANY($4::text[]) AND ($3 <> 'published' OR length(trim(content->>'body')) > 0)
       RETURNING slug, status, revision`,
      [slug, revision, next, allowed],
    );
    return rows[0] ?? null;
  }

  close() {
    return this.pool.end();
  }
}
