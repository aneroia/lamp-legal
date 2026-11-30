import {notFound} from 'next/navigation';
import TemplatePage from '@/components/TemplatePage';
import {escapeHtml, getArticles, homeParts} from '@/lib/site-content';
import {getPublicArticles} from '@/lib/public-articles';

type ArticlePageProps = { params: Promise<{slug:string}> };

export function generateStaticParams() {
  return getArticles().filter(article => article.status === 'published').map(({slug}) => ({slug}));
}

async function findArticle(params: ArticlePageProps['params']) {
  const {slug} = await params;
  return (await getPublicArticles()).find(article => article.slug === slug && article.status === 'published');
}

export async function generateMetadata({params}: ArticlePageProps) {
  const article = await findArticle(params);
  if (!article) notFound();
  return {
    title: `${article.title} — Лэмп Лигал`,
    description: article.summary,
    openGraph: {
      title: article.title,
      description: article.summary,
      type: 'article',
      images: ['https://aneroia.github.io/lamp-legal/images/guide-cover.jpg'],
    },
  };
}

export default async function ArticlePage({params}: ArticlePageProps) {
  const article = await findArticle(params);
  if (!article) notFound();
  const {header,footer} = homeParts();
  const cta = article.cta;
  return <TemplatePage html={`${header}
    <main>
      <div class="container">
        <nav class="crumbs" aria-label="Хлебные крошки">
          <a href="/">Главная</a><span class="crumb-separator" aria-hidden="true"></span>
          <a href="/blog/">Блог</a><span class="crumb-separator" aria-hidden="true"></span>
          <span aria-current="page">${escapeHtml(article.title)}</span>
        </nav>
      </div>
      <article class="article-page">
      <p class="eyebrow">${escapeHtml(article.category)}</p>
      <h1>${escapeHtml(article.title)}</h1>
      <p>${article.minutes} мин чтения · ${escapeHtml(article.date ?? '')}</p>
      <p class="lead">${escapeHtml(article.lead ?? article.summary)}</p>
      ${article.body}
      ${cta ? `<aside class="r-cta"><h2>${escapeHtml(cta.title)}</h2><p>${escapeHtml(cta.text)}</p><a class="btn btn-primary" href="/#contact">${escapeHtml(cta.button)}</a></aside>` : ''}
      <div class="article-share">
        <label for="articleShareLink">Ссылка на статью</label>
        <input id="articleShareLink" type="text" readonly aria-label="Ссылка на статью">
        <button class="btn btn-primary" type="button" data-copy-article>Скопировать ссылку</button>
        <span role="status" aria-live="polite" data-copy-status></span>
      </div>
      </article>
    </main>
    ${footer}`} />;
}
