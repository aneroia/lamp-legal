import fs from 'node:fs';
import path from 'node:path';
import { publicPath } from './paths';
export type Article = {slug:string;title:string;summary:string;category:string;minutes:number;date?:string;status:string;featured?:boolean;pinned?:boolean;lead?:string;checklist?:string[];body:string;cta?:{title:string;text:string;button:string}};
export function parseArticle(source:string, file:string):Article {
  const normalized=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const match=normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/);
  if(!match)throw new Error(`Неверный формат статьи ${file}: ожидаются метаданные между строками ---`);
  let metadata;
  try {metadata=JSON.parse(match[1]);}
  catch {throw new Error(`Неверный JSON в метаданных статьи ${file}`);}
  return {...metadata,body:match[2]};
}
export function getArticles():Article[]{
  return fs.readdirSync('content/articles').filter(file=>file.endsWith('.mdx'))
    .map(file=>parseArticle(fs.readFileSync(path.join('content/articles',file),'utf8'),file))
    .sort((a,b)=>Number(!!b.featured)-Number(!!a.featured)||a.title.localeCompare(b.title,'ru'));
}
export function getPage(name:string){return JSON.parse(fs.readFileSync(path.join('content/pages',name+'.json'),'utf8')) as {title:string;description:string;body:string;css:string};}
export function assetPaths(html:string){return html.replace(/(src|href)="\/(?!\/)([^"]*)"/g,(_,a,v)=>`${a}="${publicPath('/'+v)}"`);}
export const escapeHtml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
export function blogMarkup(articles: Article[], all=false){
 const esc = escapeHtml;
 const featured=articles.find(a=>a.featured&&a.status==='published');
 const filter=['Все',...new Set(articles.map(a=>a.category))].map((c,i)=>`<button type="button" aria-pressed="${i===0}" data-category="${esc(c)}">${esc(c)}</button>`).join('');
 const otherArticles = articles.filter(a=>a!==featured);
 const cards=(all ? otherArticles : otherArticles.slice(0,6)).map(a=>`<${a.status==='published'?'a':'div'} class="post ${a.status==='published'?'':'soon'}" data-topic="${esc(a.category)}" ${a.status==='published'?`href="/blog/${a.slug}/" target="_blank" rel="noopener noreferrer"`:''}><span class="cat">${esc(a.category)}</span><h3>${esc(a.title)}</h3><p>${esc(a.summary)}</p><div class="meta">${a.minutes} мин чтения</div><span class="go">${a.status==='published'?'Читать →':'Материал готовится'}</span></${a.status==='published'?'a':'div'}>`).join('');
 const feature=featured?`<a class="featured" href="/blog/${featured.slug}/" target="_blank" rel="noopener noreferrer"><div class="featured-copy"><span class="badge">Рекомендуем</span><h3>${esc(featured.title)}</h3><p>${esc(featured.summary)}</p><div class="meta">${featured.minutes} мин чтения</div><span class="btn btn-primary">Читать статью →</span></div><div class="featured-cover">${(featured.checklist||[]).slice(0,5).map(c=>`<span class="check">${esc(c)}</span>`).join('')}</div></a>`:'';
 return {filter,cards,feature};
}
export function homeParts(){const p=getPage('index');return {header:p.body.match(/<header[\s\S]*?<\/header>/)![0].replace(/href="#/g,'href="/#'),footer:p.body.match(/<footer[\s\S]*?<\/footer>/)![0].replace(/href="#/g,'href="/#')};}

const serviceLinks = [
  { page: 'proverka-sajta', label: 'Юридическая проверка сайта' },
  { page: 'personalnye-dannye', label: 'Персональные данные' },
  { page: 'dokumenty-dlya-sajta', label: 'Документы для сайта' },
];

export function withServiceMenu(html: string, currentPage: string): string {
  const links = serviceLinks.map(({ page, label }) => {
    const current = page === currentPage ? ' aria-current="page"' : '';
    return `<a href="/${page}/"${current}>${label}</a>`;
  }).join('');

  return html.replace(
    /<a href="(\/?#services)">Услуги<\/a>/,
    (_, servicesHref: string) => `<div class="services-menu">
      <div class="services-menu-trigger">
        <a href="${servicesHref}">Услуги</a>
        <button class="services-menu-toggle" type="button" aria-label="Список услуг" aria-controls="servicePageLinks" aria-expanded="false"></button>
      </div>
      <div class="services-menu-links" id="servicePageLinks" hidden>
        ${links}
      </div>
    </div>`,
  );
}
