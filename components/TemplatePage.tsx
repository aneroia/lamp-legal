import {assetPaths,blogMarkup,getPage,homeParts,withServiceMenu,escapeHtml} from '@/lib/site-content';
import {getPublicArticles} from '@/lib/public-articles';
import SiteBehavior from './SiteBehavior';
import {parseFragment,serialize} from 'parse5';
export default async function TemplatePage({name='index',html,allArticles=false}:{name?:string;html?:string;allArticles?:boolean}){
 const articles = await getPublicArticles();
 const page=getPage(name),blog=blogMarkup(articles,allArticles);
 const body = (html ?? page.body)
   .replace('<div class="blog-filter" id="blogFilter" role="group" aria-label="Темы статей"></div>', () =>
     `<div class="blog-filter" id="blogFilter" role="group" aria-label="Темы статей">${blog.filter}</div>`)
   .replace(/(<div\b[^>]*\bid="blogFeatured"[^>]*>)\s*<\/div>/, (_, open: string) => `${open}${blog.feature}</div>`)
   .replace('<div class="posts" id="blogPosts"></div>', () => `<div class="posts" id="blogPosts">${blog.cards}</div>`);
 const plain=(value:string)=>value.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
 const faq=[...body.matchAll(/<details class="svc"><summary>[\s\S]*?<span class="svc-title">([\s\S]*?)<\/span>[\s\S]*?<div class="svc-body">([\s\S]*?)<\/div><\/details>/g)].map(m=>({'@type':'Question',name:plain(m[1]),acceptedAnswer:{'@type':'Answer',text:plain(m[2])}}));
 const schema=[{'@context':'https://schema.org','@type':'Organization',name:'Лэмп Лигал',url:'https://aneroia.github.io/lamp-legal/',email:'legal@lamp-legal.ru',telephone:'+79165323978'},...(name!=='index'?[{'@context':'https://schema.org','@type':'Service',name:page.title,description:page.description,provider:{'@type':'Organization',name:'Лэмп Лигал'}}]:[]),...(faq.length?[{'@context':'https://schema.org','@type':'FAQPage',mainEntity:faq}]:[])];
 const pinned = articles.find(article => article.status === 'published' && article.pinned);
 const bodyWithPromo = pinned
   ? body.replace('<a href="#" id="promoLink"></a>', () =>
       `<a href="/blog/${pinned.slug}/" target="_blank" rel="noopener noreferrer" id="promoLink" data-slug="${pinned.slug}">${escapeHtml(pinned.title)} →</a>`)
   : body;
 const sharedHeaderBody = name === 'index'
   ? bodyWithPromo
   : bodyWithPromo.replace(/<header\b[\s\S]*?<\/header>/, () => homeParts().header);
 const normalizedBody=serialize(parseFragment(assetPaths(withServiceMenu(sharedHeaderBody, name))));
 return <><style dangerouslySetInnerHTML={{__html:page.css}}/><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(schema).replace(/</g,'\\u003c')}}/><div dangerouslySetInnerHTML={{__html:normalizedBody}}/><SiteBehavior/></>;
}
