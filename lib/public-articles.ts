import { connection } from 'next/server';
import { getArticles, type Article } from './site-content';

export async function getPublicArticles(): Promise<Article[]> {
  const url = process.env.ARTICLES_API_URL;
  if (process.env.DEPLOY_TARGET === 'github-pages' || !url) {
    return getArticles().filter(article => article.status === 'published');
  }

  await connection();
  const response = await fetch(new URL('/api/articles', url), {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Articles API returned HTTP ${response.status}`);
  const articles: Article[] = await response.json();
  return articles.filter(article => article.status === 'published');
}
